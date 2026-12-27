import {
  AdditiveBlending, BufferGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  Group, Mesh, Points, ShaderMaterial, Vector3, Vector4,
} from 'three'

const up=new Vector3(0,1,0)
const hot={transparent:true,blending:AdditiveBlending,depthWrite:false}

// Choose an exposed tip on the camera side of this break. Positions in
// the returned path are in the same local frame as the actual copper.
export function strike(contacts,angle,direction,random=Math.random) {
  const sin=Math.sin(angle), cos=Math.cos(angle)
  const tips=contacts.filter(({point:p,axis})=>{
    const z=(p.z-axis.z)*cos-(p.x-axis.x)*sin, x=(p.x-axis.x)*cos+(p.z-axis.z)*sin
    return z>.46 && x*direction>-.16 && Math.abs(p.y)<4.25
  })
  const pool=tips.length ? tips : contacts
  const source=pool[Math.floor(random()*pool.length)]
  const root=source.point
  const span=3.2+random()*3.6
  // Guide the leader away from the jacket before fanning outward.
  const travel=new Vector3(direction, (random()-.5)*.18-Math.sign(root.y)*.068, .10+random()*.28).applyAxisAngle(up,-angle)
  const side=new Vector3().crossVectors(travel,up).normalize()
  const end=root.clone().addScaledVector(travel,span)
  const lines=[]
  function track(a,b,levels) {
    const path=[a]
    function divide(from,to,n) {
      if (n===0) {path.push(to);return}
      const r=from.distanceTo(to)
      const p=from.clone().lerp(to,.38+.24*random())
        .addScaledVector(up,(random()-.5)*r*.45)
        .addScaledVector(side,(random()-.5)*r*.35)
        .addScaledVector(travel,(random()-.5)*r*.08)
      divide(from,p,n-1)
      divide(p,to,n-1)
    }
    divide(a,b,levels)
    return path
  }
  const main=track(root,end,8)
  // Bias the distant end inward so the crown stays within frame.
  for (let j=1;j<main.length;j++) {
    const p=main[j]
    const excess=Math.max(0,Math.abs(p.y)-3.04)
    p.y-=Math.sign(p.y)*excess*.74
  }
  lines.push({path:main,width:1})
  for(let j=0;j<9;j++) {
    const start=main[9+j*24+Math.floor(random()*18)]
    const tip=start.clone().addScaledVector(travel,.35+1.62*random())
      .addScaledVector(up,(j%2 ? 1 : -1)*(.13+random()*1.08))
      .addScaledVector(side,random()-.5)
    const branch=track(start,tip,5)
    lines.push({path:branch,width:.38+.24*random()})
    for (const k of [9,19]) {
      const fork=branch[k].clone().addScaledVector(travel,.12+.6*random())
        .addScaledVector(up,(random()-.5)*1.2)
      lines.push({path:track(branch[k],fork,3),width:.24})
    }
  }
  return {source,lines}
}

// A camera-facing ribbon follows each 3D path. It shares the bundle's
// depth buffer, including at the root as that wire turns out of view.
function arcMesh() {
  const geometry=new BufferGeometry()
  const capacity=2*(257+9*(33+2*9))
  for (const name of ['position','axis','strip']) {
    geometry.setAttribute(name,new Float32BufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage))
  }
  const material=new ShaderMaterial({
    ...hot,side:DoubleSide,forceSinglePass:true,
    uniforms:{power:{value:0},reach:{value:0}},
    vertexShader:`
      attribute vec3 axis,strip;
      varying vec3 line;
      void main(){
        line=strip;
        vec3 p=(modelViewMatrix*vec4(position,1.)).xyz;
        vec2 v=(normalMatrix*axis).xy;
        vec2 across=normalize(vec2(v.y,-v.x)+vec2(.00001));
        p.xy+=across*strip.x*(.041+.127*strip.z);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float power,reach;
      varying vec3 line;
      void main(){
        float d=abs(line.x);
        float energy=power*line.z*(1.-smoothstep(reach,reach+.08,line.y));
        float core=1.-smoothstep(.017,.069+min(.065,fwidth(d)*.32),d);
        vec3 c=core*vec3(1.,1.18,1.4)+exp(-9.*d)*vec3(.17,.48,1.2)+
               exp(-4.5*d)*vec3(.047,.15,.42);
        float glow=clamp(max(c.g,c.b),.001,1.);
        gl_FragColor=vec4(c/glow,glow*energy);
      }`,
  })
  const mesh=new Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=2
  mesh.visible=false
  function setPath(lines) {
    const {position,axis,strip}=geometry.attributes
    let k=0
    const tangent=new Vector3()
    for(const {path,width} of lines) {
      const n=path.length-1
      for(let j=0;j<=n;j++) {
        // Smooth only the width axis. Filter at the scale of the glow
        // so neighbouring quads do not invert at a sharp fork.
        const half=Math.ceil(n/11)
        tangent.subVectors(path[Math.min(j+half,n)],path[Math.max(j-half,0)])
        for (const sign of [-1,1]) {
          position.setXYZ(k,path[j].x,path[j].y,path[j].z)
          axis.setXYZ(k,tangent.x,tangent.y,tangent.z)
          strip.setXYZ(k,sign,j/n,width*(1-.92*(j/n)**1.5))
          k++
        }
      }
    }
    // Each stroke has the same fork topology, so only upload positions
    // and axes again after creating the first strip.
    if (!geometry.index) {
      const index=[]
      let vert=0
      for(const {path} of lines) {
        for(let j=0;j<path.length-1;j++) {
          index.push(vert,vert+1,vert+2,vert+1,vert+3,vert+2)
          vert+=2
        }
        vert+=2
      }
      geometry.setIndex(index)
    }
    position.needsUpdate=axis.needsUpdate=strip.needsUpdate=true
  }
  return {mesh,setPath,uniforms:material.uniforms}
}

// A spark inherits the terminal's world position and tangential speed at
// emission. Once detached it follows a ballistic path outside the group.
function embers() {
  const count=720
  const geometry=new BufferGeometry()
  const position=new Float32BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage)
  const impulse=new Float32BufferAttribute(new Float32Array(count*4),4).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setAttribute('impulse',impulse)
  const uniforms={clock:{value:0},pixels:{value:1}}
  const material=new ShaderMaterial({
    ...hot,uniforms,
    vertexShader:`
      attribute vec4 impulse;
      uniform float clock,pixels;
      varying vec2 heading;
      varying float fade;
      varying float stretch;
      void main(){
        float t=clock-impulse.w;
        float v=length(impulse.xyz);
        vec3 p=position+t*impulse.xyz-vec3(0.,3.2*t*t,0.);
        vec2 velocity=impulse.xy-vec2(0.,6.4*t);
        heading=normalize(velocity+vec2(.0001));
        stretch=1.+min(5.,length(velocity)*.65);
        fade=clamp(1.-t/(.33+v*.093),0.,1.);
        if(t<0.||v<.01||fade<=0.){
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;
          return;
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=pixels*(6.+stretch*2.95)*(15./-eye.z);
      }`,
    fragmentShader:`
      varying vec2 heading;
      varying float fade,stretch;
      void main(){
        vec2 p=(gl_PointCoord-.5)*vec2(2.,-2.);
        float r=length(vec2(dot(p,heading),dot(p,vec2(heading.y,-heading.x))*stretch));
        float glow=1.-smoothstep(.035,.8,r);
        if (r>1.) discard;
        gl_FragColor=vec4(vec3(1.65,.14,.015)+glow*vec3(.88,.86,.45),glow*sqrt(fade));
      }`,
  })
  const points=new Points(geometry,material)
  points.frustumCulled=false
  points.renderOrder=3
  let cursor=0
  function emit(p,time,omega) {
    const count=52+Math.floor(Math.random()*40)
    for(let j=0;j<count;j++) {
      const v=.56+Math.random()**2*7.9
      const a=Math.random()*Math.PI*2
      const k=cursor++%position.count
      position.setXYZ(k,p.x,p.y,p.z)
      impulse.setXYZW(k,v*Math.cos(a)+p.z*omega,.84+v*Math.sin(a),
        (Math.random()-.25)*v-p.x*omega,time+Math.random()*.09)
    }
    position.needsUpdate=impulse.needsUpdate=true
  }
  function clear() {
    impulse.array.fill(0)
    impulse.needsUpdate=true
  }
  return {points,emit,uniforms,clear}
}

export function storm(contacts,delay=0) {
  const bolts=new Group(), sparks=embers()
  const channels=Array.from({length:4},(_,i)=>{
    const arc=arcMesh()
    bolts.add(arc.mesh)
    return {...arc,band:i>>1,light:new Vector4(),start:0,next:i*.092+delay,duration:0}
  })
  let previous=0, phase=0
  function update(time,angle,energy,paused,pixels,lift=0,eye=0) {
    if (paused && bolts.visible) sparks.clear()
    bolts.visible=sparks.points.visible=!paused
    sparks.uniforms.clock.value=time
    sparks.uniforms.pixels.value=pixels
    const omega=Math.max(-4,Math.min(4,(angle-phase)/Math.max(.016,time-previous)))
    phase=angle
    previous=time
    channels.forEach((c,i)=>{
      if (paused) {
        c.light.w=0
        c.next=i*.092
        c.duration=0
        return
      }
      const distance=Math.abs(lift+3*c.band-eye)
      if (distance>5.15) {
        c.mesh.visible=false
        c.light.w=0
        c.duration=0
        return
      }
      if (time>=c.next) {
        const bolt=strike(contacts[c.band],angle,i%2 ? 1 : -1)
        const p=bolt.source.point
        c.setPath(bolt.lines)
        c.light.set(p.x,p.y,p.z,0)
        c.start=time
        c.duration=.45+Math.random()*.43
        c.next=time+c.duration+(.045+Math.random()**2*.78)*(1-energy*.72)+(c.band ? .65 : 0)
        sparks.emit(p.clone().applyAxisAngle(up,angle).addScaledVector(up,lift),time,omega)
      }
      const age=c.duration ? (time-c.start)/c.duration : 1
      c.mesh.visible=age>=0 && age<1
      const flash=c.mesh.visible ? (1-age)**1.06*(1.2+.24*Math.sin(age*34+i)) : 0
      c.light.w=c.uniforms.power.value=flash
      c.uniforms.reach.value=Math.min(1,.05+age*12)
    })
  }
  return {bolts,particles:sparks.points,lights:channels.map(c=>c.light),update}
}
