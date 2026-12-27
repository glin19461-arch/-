import {
  AdditiveBlending, Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry,
  Float32BufferAttribute, FogExp2, Group, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, Points, PointsMaterial, Sprite, SpriteMaterial, PointLight, ShaderMaterial,
  TorusGeometry, TubeGeometry, Vector3, DoubleSide,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

import { serviceParts, tones } from './studentSignals'
import { lightFalloff } from './hangar'

const pi=Math.PI, tau=2*pi
const up=new Vector3(0,1,0)
const clamp=MathUtils.clamp
const Y=-89
const dark=0x151e2d, steel=0x556477, edge=0xa1adbb, enamel=0xed7725
const cyan=0x88eaff, amber=0xff9b35, white=0xe3f6ff

// Repeated fittings are batched per moving link. Every link has its
// own pivot; the actuators share the same geometry as the building.
function workshopKit(coat) {
  const shapes={
    box:new BoxGeometry(), bevel:new RoundedBoxGeometry(1,1,1,2,.095),
    cylinder:new CylinderGeometry(1,1,1,32), hex:new CylinderGeometry(1,1,1,6),
  }
  const metal=new MeshStandardMaterial({color:0xffffff,roughness:.38,metalness:.57})
  metal.onBeforeCompile=coat
  const lamp=new MeshBasicMaterial({toneMapped:false})
  const map=lightFalloff()
  const resources=new Set([metal,lamp,map,...Object.values(shapes)])
  function glow(parent,x,y,z,color,width,height,intensity) {
    const mat=new SpriteMaterial({map,color,blending:AdditiveBlending,transparent:true,toneMapped:false,
      depthWrite:false,opacity:intensity})
    resources.add(mat)
    const halo=new Sprite(mat)
    halo.position.set(x,y,z)
    halo.scale.set(width,height,1)
    parent.add(halo)
    return halo
  }
  function assembly(parent) {
    const group=new Group()
    parent.add(group)
    const batches=new Map()
    const pivot=new Object3D()
    function part(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
      const lit=color===cyan || color===amber || color===white
      const key=shape+(lit?'-lamp':'')
      if (!batches.has(key)) batches.set(key,{shape,lit,parts:[]})
      pivot.position.set(x,y,z)
      pivot.rotation.set(rx,ry,rz,'YXZ')
      pivot.scale.set(w,h,d)
      pivot.updateMatrix()
      batches.get(key).parts.push({matrix:pivot.matrix.clone(),color:new Color(color)})
    }
    function box(color,...args) {part('box',color,...args)}
    function bevel(color,...args) {part('bevel',color,...args)}
    function drum(color,x,y,z,r,h,rx=0,hex=false) {part(hex?'hex':'cylinder',color,x,y,z,r,h,r,rx)}
    function ring(color,x,y,z,r,gauge,rx=pi/2) {
      const geometry=new TorusGeometry(r,gauge,7,Math.max(28,Math.ceil(r*1.2)))
      const mat=color===cyan||color===amber ? new MeshBasicMaterial({color,toneMapped:false}) :
        new MeshStandardMaterial({color,metalness:.46,roughness:.3})
      const mesh=new Mesh(geometry,mat)
      mesh.position.set(x,y,z)
      mesh.rotation.x=rx
      group.add(mesh)
      resources.add(geometry)
      resources.add(mat)
    }
    function wire(color,r,points) {
      const path=new CatmullRomCurve3(points.map(v=>new Vector3(...v)))
      const geometry=new TubeGeometry(path,22,r,7)
      const mat=new MeshStandardMaterial({color,metalness:.25,roughness:.5})
      group.add(new Mesh(geometry,mat))
      resources.add(geometry)
      resources.add(mat)
    }
    function finish() {
      for(const {shape,lit,parts} of batches.values()){
        const mesh=new InstancedMesh(shapes[shape],lit?lamp:metal,parts.length)
        parts.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)})
        mesh.receiveShadow=!lit
        mesh.castShadow=!lit && !!group.userData.moving
        group.add(mesh)
        resources.add(mesh)
      }
      batches.clear()
      return group
    }
    return {box,bevel,drum,wire,ring,finish,group}
  }
  return {assembly,resources,glow,dispose(){resources.forEach(r=>r.dispose())}}
}

// Volume in the same depth buffer as the crane and wing tips. Face-on
// fragments carry the light, tapering to zero at the edge of the cone.
function ceilingLamp(parent,kit,side,z) {
  const geo=new CylinderGeometry(19,68,201,40,1,true)
  const mat=new ShaderMaterial({
    transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:`
      varying float intensity;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        vec3 n=normalize(normalMatrix*normal);
        intensity=pow(max(0.,dot(n,normalize(-p.xyz))),2.5)*pow(uv.y,1.65);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying float intensity;
      void main(){gl_FragColor=vec4(.44,.68,1.,.27*intensity);}`,
  })
  const mesh=new Mesh(geo,mat)
  mesh.position.set(side*93,1,z)
  mesh.rotation.z=-side*.33
  parent.add(mesh)
  kit.resources.add(geo)
  kit.resources.add(mat)
}

function bay(parent,kit) {
  const {box,bevel,drum,ring,wire,finish}=kit.assembly(parent)
  // Recessed shutter, service trenches and overhead gantry.
  box(0x080e18,0,36,-215,1100,540,12)
  for(let j=0;j<32;j++) {
    const y=Y+4+j*9
    box(j%3===0?0x202c3b:0x182332,0,y,-199,296,8.4,6)
    box(0x415064,0,y+3.6,-195.7,296,.5,.5)
    box(0x080e17,0,y,-195.4,1.5,9,.5)
  }
  for (const r of [99,104,109,123]) ring(r===104?cyan:dark,0,-12,-178,r,r===104?.76:2.8,0)
  for(let j=0;j<24;j++) {
    const a=j*pi/24
    const x=115*Math.sin(a), y=-12+115*Math.cos(a)
    box(0x283648,x,y,-172,10,9,10,0,0,-a)
    if (j%2===0) {
      box(amber,x,y,-166,7,2.4,1,0,0,-a)
      kit.glow(parent,x,y,-164,amber,35,28,.43)
    }
  }
  for(const s of [-1,1]){
    for(let k=0;k<4;k++) {
      const x=s*(147+63*k)
      const z=-176+k*34
      box(0x0e1520,x,36,z,42,334,46)
      for(const f of [-1,1]) {
        box(steel,x+f*18,30,z+25,3.5,285,6)
        box(0x344050,x+f*9,25,z+25,2,252,4)
      }
      box(0x070e14,x,26,z+26,13,240,4)
      for(let j=0;j<13;j++){
        box(0x354151,x,-78+j*18,z+28,18,6,6)
        box(j%4===0 ? amber : 0x56627a,x,-77+j*18,z+31.4,6,1.4,.8)
      }
      for(let l=0;l<2;l++) {
        box(l===0 ? cyan : white,x+s*15,l*86-25,z+32,1.4,54,2)
        bevel(dark,x+s*15,l*86-25,z+30,6,62,3)
      }
      box(steel,x+s*26,27,z+16,4,235,4,0,0,-s*.32)
    }
    for(let i=0;i<7;i++) {
      const x=s*(108+4*i)
      wire(i%4===0?0x855027:0x101721,.9+1.45*(i%2),[
        [x,200,-130],[x,133-i*3,-116],[x+s*28,93-i*3,-123],[x+s*91,106-i*4,-126],[x+s*115,188,-129]
      ])
    }
    // Banks of tools and cooling vents behind the arm bases.
    for(let j=0;j<4;j++){
      const x=s*(143+j*45)
      bevel(0x253242,x,-57,-115,43,62,36)
      box(steel,x,-26,-115,44,3,39)
      for(let k=0;k<7;k++) {
        box(dark,x,-79+k*7,-96,39,5.8,3)
        box(steel,x,-78+k*7,-94,17,.85,1.5)
      }
      box(amber,x,-29,-95,29,.8,1)
      kit.glow(parent,x,-29,-92,amber,56,19,.36)
      for(let k=0;k<4;k++) drum(k%2?steel:dark,x-12+7*k,-20,-116,2.8,10+k*1.4)
    }
    for(let i=0;i<4;i++) {
      const z=-177+i*92
      box(dark,s*147,128,z,260,19,19)
      box(steel,s*120,113,z,195,8,8)
      box(white,s*128,108,z,89,1.4,5)
      box(0x131b26,s*126,102,z,62,12,11)
      box(white,s*126,96,z+6,48,2.6,4)
      kit.glow(parent,s*126,95,z+9,cyan,110,58,.44)
      if (i===1 || i===2) ceilingLamp(parent,kit,s,z)
      box(steel,s*213,86,z,10,114,13,0,0,-s*.83)
      box(0x363f49,s*318,28,z,20,312,40)
      box(amber,s*306,43,z,2,81,2)
      box(0x252f3b,s*354,32,z,18,350,104)
    }
    for (let j=0;j<7;j++) {
      const x=s*(178+21*j)
      box(0x161d26,x,Y,10,20.3,2,504)
      box(steel,x-5,Y+1.1,13,.9,.2,408)
      for (let k=0;k<8;k++) box(k%4 ? dark : amber,x,Y+1.1,34+9*k,12,.2,2)
    }
  }
  box(0x131c28,0,Y-2,40,1300,5,750)
  box(0x0b111c,0,154,0,1200,8,650)
  for(let i=0;i<12;i++){
    const y=119+i*1.6
    box(0x627082,0,y,-121,584,.6,1.2)
  }
  for (let i=-2;i<=2;i++) {
    box(steel,i*62,117,-58,6,9,285)
    box(white,i*62,111,-58,2.3,1,236)
  }
  // Fixed bearing and the recessed race under the moving platform.
  finish()
  const fixed=kit.assembly(parent)
  fixed.drum(0x0d141d,0,-86,0,159,5)
  fixed.drum(steel,0,-83.6,0,150,3)
  fixed.ring(0x60738e,0,-84,0,153,.75)
  fixed.ring(amber,0,-83.4,0,148,.48)
  const deck=kit.assembly(fixed.finish())
  deck.drum(0x1a212a,0,-82.5,0,144,4.4)
  deck.drum(0x303b49,0,-80.45,0,135,.75)
  for(const radius of [49,52,74,88,112,115,119,132,135,140]) {
    deck.ring(radius===119?cyan:radius%2?dark:steel,0,-80,0,radius,radius===119?.47:.32)
  }
  for(let i=0;i<80;i++) {
    const a=i*tau/80
    const s=Math.sin(a), c=Math.cos(a)
    deck.box(i%4===0?edge:steel,139*s,-80.1,139*c,10,.9,5,0,a)
    deck.drum(dark,138*s,-79.4,138*c,.9,.65,0,true)
    if(i%4===0) deck.box(i%8===0 ? cyan : amber,144*s,-82,144*c,14,1.8,1,0,a)
    if(i%5===0) deck.box(dark,94*s,-80,94*c,.55,.25,76,0,a)
    if(i%10<4) deck.box(0xcb8624,126*s,-79.93,126*c,5,.18,8,0,a+.35)
  }
  return {deck:deck.finish(),base:fixed.group}
}

// Project a preferred elbow direction onto the circle formed by the
// intersection of two fixed-length bones. The arm cannot telescope.
export function elbowJoint(start,end,pole,upper,fore) {
  const along=end.clone().sub(start)
  const reach=clamp(along.length(),Math.abs(upper-fore)+.001,upper+fore-.001)
  along.normalize()
  const x=(upper*upper-fore*fore+reach*reach)/(2*reach)
  const h=Math.sqrt(Math.max(0,upper*upper-x*x))
  const normal=pole.clone().addScaledVector(along,-pole.dot(along)).normalize()
  return start.clone().addScaledVector(along,x).addScaledVector(normal,h)
}

function armLink(parent,kit,length,width,side) {
  const {group,drum,bevel,box,wire,finish}=kit.assembly(parent)
  group.userData.moving=true
  drum(dark,0,0,0,width+3,width*2.15,pi/2)
  for (const s of [-1,1]){
    const front=(width+1)*s
    drum(steel,0,0,front,width+1,2,pi/2)
    drum(0x121a25,0,0,front+s,width*.81,2,pi/2)
    drum(edge,0,0,front+2*s,width*.49,2,pi/2,true)
    drum(0x252934,0,0,front+3*s,width*.28,2,pi/2)
    for(let i=0;i<8;i++) {
      const a=i*pi/4
      drum(i===0 ? amber : steel,Math.cos(a)*width*.73,Math.sin(a)*width*.73,front+2.3*s,.73,1,pi/2,true)
    }
    bevel(0x222b36,0,length*.48,s*width*.65,width*1.4,length*.8,width*.54)
    bevel(side>0 ? 0x936136 : 0x48576a,0,length*.56,front*.95,width*1.31,length*.55,3)
    bevel(0x24303c,0,length*.58,front*1.1,width*1.06,length*.38,2.4)
    for(let j=0;j<6;j++) box(dark,0,length*.49+j*2.3,front*1.23,6,1.1,1)
    box(amber,0,length*.35,front*1.22,7,1.25,.4)
    drum(steel,s*width*.92,length*.3,0,2.7,length*.41)
    drum(edge,s*width*.92,length*.69,0,1.55,length*.42)
    drum(enamel,s*width*.92,length*.48,0,2.93,3)
    for(let j=0;j<2;j++) {
      const x=s*(width+4+j*2.2)
      wire(j?0x4b352a:0x0a121c,1.15,[[0,0,0],[x,length*.17,2],[x,length*.6,3],[x*.67,length*.91,1],[0,length,0]])
    }
  }
  return finish()
}
function beam(parent,kit,color,r) {
  const geo=new CylinderGeometry(r,r*.34,1,14,1,true)
  const material=new MeshBasicMaterial({color,transparent:true,opacity:0,blending:AdditiveBlending,
    depthWrite:false,side:DoubleSide,toneMapped:false})
  const mesh=new Mesh(geo,material)
  parent.add(mesh)
  kit.resources.add(geo)
  kit.resources.add(material)
  return mesh
}

function serviceArm(scene,kit,side) {
  const base=kit.assembly(scene)
  for (const [y,r,h,color] of [[-85,25,8,dark],[-81,23,2,edge],[-79,22,2,amber],[-72,21,13,steel],[-65,17,3,dark],[-59,15,9,enamel],[-54,14,4,steel]]) {
    base.drum(color,0,y,0,r,h)
  }
  for(let i=0;i<12;i++) {
    const a=i*tau/12
    base.box(dark,Math.sin(a)*21,-73,Math.cos(a)*21,5,10,2,0,a)
  }
  base.finish()
  const upper=armLink(scene,kit,83,11,side)
  const fore=armLink(scene,kit,85,8.4,-side)
  const tool=kit.assembly(scene)
  for(const [y,r,h,color] of [[0,10,18,dark],[6,9.4,4,edge],[9,8.5,3,amber],[15,7,10,dark],[20,6.6,3,steel],[25,3.4,9,edge],[30,3,2,cyan]]) {
    tool.drum(color,0,y,0,r,h,0,y===15)
  }
  for(const s of [-1,1]) {
    tool.bevel(steel,8*s,18,0,3.3,14,6)
    tool.box(enamel,7*s,25,0,3,6,4,0,0,.46*s)
  }
  // The wrist bearing sits between the forearm and the rotating head.
  tool.drum(steel,0,-6,0,10.2,5)
  tool.drum(dark,0,-9,0,8.7,3)
  tool.drum(amber,0,-11,0,5.5,1)
  tool.drum(steel,0,-12,0,4.6,1.4,0,true)
  tool.group.userData.moving=true
  tool.finish()
  const glow=kit.glow(tool.group,0,32,0,cyan,23,23,.8)
  const flare=kit.glow(scene,0,0,0,cyan,29,21,1)
  const worklight=new PointLight(0x56ddff,0,65,2)
  scene.add(worklight)
  kit.resources.add(worklight)
  const ray=beam(scene,kit,0x87fcff,.36)
  const cone=beam(scene,kit,0x2bcfff,6.8)
  const pole=new Vector3(side*.72,1,-.38)
  const shoulder=new Vector3(),wrist=new Vector3()
  const dir=new Vector3()
  function place(link,start,end) {
    link.position.copy(start)
    link.quaternion.setFromUnitVectors(up,dir.subVectors(end,start).normalize())
  }
  return (time,span,target,service,editing,nudge)=>{
    base.group.position.set(side*span,0,-33)
    shoulder.set(side*span,-51,-33)
    wrist.set(side*(span*.82+5*Math.sin(time*.83)),29+Math.sin(time*1.25+side)*8,28)
    // Keep the probe in front of folded wings. Its laser ends exactly at
    // the current world position of the armour, even while the wrist moves.
    const approach=target.clone()
    approach.x=side*clamp(Math.abs(target.x)+49,span*.52,span*.86)
    approach.y=target.y+29+Math.cos(time*3)*5
    approach.z=Math.max(39,target.z+31)
    if(nudge)approach.lerp(target.clone().add(new Vector3(side*23,18,15)),nudge)
    wrist.lerp(approach,service)
    wrist.x+=side*editing*49
    wrist.y-=editing*26
    if (wrist.distanceTo(shoulder)>167) wrist.sub(shoulder).setLength(167).add(shoulder)
    const elbow=elbowJoint(shoulder,wrist,pole,83,85)
    place(upper,shoulder,elbow)
    place(fore,elbow,wrist)
    const aim=new Vector3(wrist.x-side*18,-44,24).lerp(target,service)
    place(tool.group,wrist,aim)
    const tip=dir.clone().multiplyScalar(31).add(wrist)
    const power=clamp((service-.86)/.14,0,1)*(.88+.12*Math.cos(time*33))
    glow.material.opacity=.34+power
    worklight.position.copy(target).lerp(tip,.28)
    worklight.intensity=power*1200
    flare.position.copy(worklight.position)
    flare.material.opacity=power
    for(const line of [ray,cone]) {
      const distance=tip.distanceTo(target)
      line.visible=service>.86 && distance>1
      if(!line.visible) continue
      line.position.copy(tip).lerp(target,.5)
      line.quaternion.setFromUnitVectors(up,dir.subVectors(target,tip).normalize())
      line.scale.y=distance
      line.material.opacity=power*(line===ray ? .96 : .12)
    }
  }
}

// Obtain a local anchor once. The rig animates individual parts about their
// actual pivots, so transforming this point is cheaper than remeasuring a box.
function anchor(parts,id) {
  const piece=parts.find(p=>p.idCode===id)
  const local=new Box3().setFromObject(piece,true).getCenter(new Vector3())
  piece.worldToLocal(local)
  return ()=>piece.localToWorld(local.clone())
}

// Leave a gap around both stationary mountings even in a square view.
export function platformLayout(extent) {
  const span=clamp(extent*.378,128,190)
  return {span,scale:Math.min(1,(Math.hypot(span,33)-27)/159)}
}

// The scanner follows the actual posed component, including during a turn.
function serviceEffects(kit,world,rig,model,student){
  const targets={}
  for(const key of ['fever','cold','stomach']) targets[key]=anchor(rig.parts,serviceParts[model][key])
  const fill=new PointLight(0x20ffe2,0,260,2)
  const halo=kit.glow(world,0,-7,-155,cyan,335,325,.5)
  world.add(fill)
  kit.resources.add(fill)
  const rim=new Group()
  world.add(rim)
  const tabs=kit.assembly(rim)
  for(let i=0;i<120;i++){
    const a=tau*i/120
    tabs.box(i%10===0?amber:cyan,Math.sin(a)*100,Math.cos(a)*100,0,i%5===0?1:.45,i%10===0?4:1,1,0,0,-a)
  }
  tabs.finish()
  rim.position.set(0,-12,-167)
  const tracer=new Mesh(new TorusGeometry(106,.56,5,100),new MeshBasicMaterial({transparent:true,depthWrite:false,blending:AdditiveBlending}))
  tracer.rotation.x=pi/2
  world.add(tracer)
  kit.resources.add(tracer.geometry)
  kit.resources.add(tracer.material)
  const vapor=Array.from({length:12},()=>kit.glow(world,0,0,0,0xaee5ff,1,1,0))
  const path=Array.from({length:10},(_,i)=>kit.glow(world,(i%2?1:-1)*36,-79,62+Math.floor(i/2)*16,0x42ffab,12,4,0))
  const spot=kit.glow(world,0,0,0,amber,35,33,0)
  let prev,ticket,started=-30,angle=0
  return (t,state,serial)=>{
    if(state!==prev || serial!==ticket){
      prev=state
      ticket=serial
      started=t
      angle+=pi/6
    }
    const age=t-started
    const intensity=clamp(1-age/1.34,0,1)
    const focus=targets[state]
    const approach=focus ? MathUtils.smoothstep(age,.03,.64)*(1-MathUtils.smoothstep(age,1.8,2.55)) : 0
    fill.color.set(tones[state]||tones.rest)
    fill.position.set(0,15,-69)
    fill.intensity=state==='overslept'?1600:5300+13200*intensity+1100*Math.sin(t*1.8)
    halo.material.color.copy(fill.color)
    halo.material.opacity=.22+.27*intensity+.04*Math.sin(t*1.8)
    rim.rotation.z=t*.063+angle-pi/6*(1-MathUtils.smoothstep(age,0,1))
    tracer.position.y=-76+174*(1-intensity)
    tracer.material.opacity=Math.sin(pi*intensity)*.95
    tracer.material.color.copy(fill.color)
    tracer.visible=intensity>0 && (student || !!state)
    const target=focus?.()
    spot.visible=!!focus
    if(focus){
      spot.position.copy(target)
      spot.position.z+=9
      spot.material.opacity=.48+.24*Math.sin(t*(state==='fever'?5:3))
      spot.material.color.copy(fill.color)
    }
    vapor.forEach((v,i)=>{
      v.visible=state==='cold'
      if(!v.visible) return
      const u=(t*.7+i/12)%1
      v.position.copy(target)
      v.position.z+=6+u*26
      v.position.x+=Math.sin(i*2.3+t)*u*16
      v.position.y+=u*u*15-u*10
      v.scale.setScalar(5+u*19)
      v.material.opacity=.24*Math.sin(pi*u)*(.5+.5*Math.sin(t*3))
    })
    path.forEach((p,i)=>{
      p.visible=state==='travel'
      p.material.opacity=.52+.45*Math.cos(t*6-Math.floor(i/2)*1.1)
    })
    return {target,approach}
  }
}

export function workshop(scene,rig,model,reflection,student=false) {
  const kit=workshopKit(reflection.fixtures)
  const world=new Group()
  scene.add(world)
  scene.background=new Color(0x080e17)
  scene.fog=new FogExp2(0x060d18,.00062)
  const platform=bay(world,kit)
  // Hand shield, elbow joint and shoulder cover in each kit's parts list.
  const ids={
    'V4-001':['13','07','04'], 'V4-002':['12','08','03'],
    'V4-003':['13','08','04'], 'V4-004':['14','09','04'],
  }
  const arms=[-1,1].map(side=>{
    const code=side===1?'E':'F'
    const [hand,elbow,shoulder]=ids[model].map(id=>anchor(rig.parts,code+id))
    return {side,move:serviceArm(world,kit,side),hand,elbow,shoulder}
  })
  const dustGeo=new BufferGeometry()
  dustGeo.setAttribute('position',new Float32BufferAttribute(Array.from({length:900},(_,i)=>(Math.random()-.5)*[600,300,240][i%3]),3))
  const dust=new Points(dustGeo,new PointsMaterial({color:0xc3eaff,size:.79,opacity:.44,transparent:true,depthWrite:false}))
  world.add(dust)
  kit.resources.add(dustGeo)
  kit.resources.add(dust.material)
  const effects=serviceEffects(kit,world,rig,model,student)
  function update(t,extent,rotation,attention,state,editing=0,serial,wake=0) {
    const {span,scale}=platformLayout(student ? clamp(extent*.76,385,485):extent)
    const {target,approach}=effects(t,state,serial)
    reflection.platformScale.value=scale
    platform.base.scale.set(scale,1,scale)
    platform.deck.rotation.y=rotation
    dust.rotation.y=t*.045
    dust.position.y=9*Math.sin(t*.4)
    for (const arm of arms) {
      const sweep=Math.sin(t*1.7+arm.side)
      const contact=arm.elbow().lerp(sweep>0 ? arm.shoulder() : arm.hand(),Math.abs(sweep))
      if(target && arm.side===1) contact.lerp(target,approach)
      const nudge=arm.side<0 ? Math.sqrt(wake) : 0
      if(nudge)contact.lerp(arm.shoulder(),nudge)
      contact.z+=5
      const align=MathUtils.smoothstep(Math.cos(rotation),.55,.94)
      const service=arm.side>0?Math.max(approach,attention):Math.max(0,-attention)*(1-approach)
      arm.move(t,span+editing*26,contact,Math.max(nudge,service)*align*(1-editing),editing,nudge)
    }
  }
  return {update,world,dispose(){scene.remove(world);kit.dispose()}}
}

export function attentionAt(t) {
  // Alternate left and right, leaving a short clear interval for the turn.
  return Math.tanh(Math.sin(t*.98)*3.5)
}
