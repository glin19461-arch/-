import {
  DoubleSide, Mesh, Vector4, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial,
  WebGLRenderer,
} from 'three'
import { BEND, RATE, LENGTH, PITCH, rotation, sectionPose } from './bundle'
import { springStep } from './flight'
import { buildCableGeometry } from './fracture'
import { storm } from './discharge'

const noise=`
      float hash(vec2 v) {
        vec3 a=fract(v.xyx*vec3(.1031,.11369,.13787));
        a+=dot(a,a.yzx+19.19);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 v) {
        vec2 i=floor(v), f=fract(v);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
`

// All coordinates for the torn edges, copper, insulation and point flashes
// are local to the assembly. Highlights depend on the world-space normal.
function cableMaterial(lights) {
  return new ShaderMaterial({
    side:DoubleSide,
    uniforms:{sources:{value:lights},energy:{value:0},clock:{value:0}},
    vertexShader:`
      attribute vec2 surface;
      attribute vec3 stock;
      varying vec2 layer;
      varying vec3 n,p,radial,v,local;
      void main() {
        layer=surface;
        p=stock;
        local=position;
        n=normalMatrix*normal;
        radial=normalMatrix*vec3(stock.x,0.,stock.z);
        vec4 eye=modelViewMatrix*vec4(position,1.);
        v=-eye.xyz;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 layer;
      varying vec3 n,p,radial,v,local;
      uniform float energy,clock;
      uniform vec4 sources[4];
      ${noise}
      void main() {
        vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
        vec3 V=normalize(v);
        float hot=layer.y;
        float flash=0.;
        for (int i=0;i<4;i++) {
          vec3 d=sources[i].xyz-local;
          flash+=sources[i].w/(1.+dot(d,d)*22.);
        }
        vec3 color;
        if (layer.x<.5) {
          // Periodic coordinates agree on both sides of the section joint,
          // including the quarter-turn permutation of its strands.
          float across=4.*(atan(p.z,p.x)+p.y*${PITCH});
          float along=p.y*${2*Math.PI/LENGTH};
          vec2 s=8.25*vec2(sin(across),cos(across))+21.*vec2(cos(along),sin(along));
          float grain=hash(floor(s*6.))-.5;
          float worn=noise(s*.26)+.45*noise(s*1.84)+grain*.18;
          float seam=abs(sin(s.x*.5+noise(s)*2.+noise(s*.38)*5.));
          float scratch=smoothstep(1.01,1.26,worn)*(1.-smoothstep(.0,.23,seam));
          N=normalize(N+vec3(grain*.095,worn*.085-.05,0.)+scratch*.22);
          float ao=smoothstep(-.18,.85,dot(normalize(radial),N));
          float key=max(0.,dot(N,normalize(vec3(.95,.34,.24))));
          float rim=pow(1.-max(0.,N.z),3.);
          float spec=pow(max(0.,dot(N,normalize(vec3(.62,.17,.67)))),8.);
          // Scuffed patches with irregular fissures and a raised lip.
          vec2 q=s*vec2(.047,.12);
          q+=.17*noise(q*3.1)+.05*noise(q*11.4);
          float crack=abs(noise(q*1.43)-.51);
          float wearMask=smoothstep(.39,.78,noise(q*.62));
          float cut=wearMask*(1.-smoothstep(.0,.043,crack));
          float lip=wearMask*(1.-smoothstep(.0,.052,abs(crack-.058)));
          float rough=.68+.27*grain+.58*(worn-.6)+lip*.36;
          vec3 c=vec3(.031,.036,.043)+vec3(.35,.416,.52)*rough*(key*.56+spec*.48+rim*.96);
          c+=vec3(.14,.28,.39)*rim*energy+scratch*.14;
          color=c*(.22+.78*ao)*(1.-.86*cut);
          // Ember light grazes the exposed wall and torn lips.
          float charred=noise(p.xy*52.+p.z*13.);
          color+=vec3(.68,.194,.046)*hot*(.15+.76*pow(charred,4.));
          color+=vec3(.16,.053,.016)*hot*key;
        } else {
          vec3 reflected=reflect(-V,N);
          float face=max(0.,dot(N,V));
          float edge=pow(1.-face,2.);
          float glint=pow(max(0.,dot(reflected,normalize(vec3(.55,.57,.72)))),6.);
          float fill=pow(max(0.,dot(reflected,normalize(vec3(-.62,.5,.37)))),3.);
          if (layer.x<1.5) {
            float band=pow(.5+.5*cos(9.*reflected.x+4.*reflected.y),5.);
            float pulse=.92+.08*sin(clock*4.2+7.*p.y+4.*p.z);
            vec3 base=vec3(.99,.365,.103)*(.39+.81*face)*pulse;
            color=base+vec3(.61,.29,.08)*band+vec3(.74,.45,.27)*fill;
            color+=vec3(1.,.87,.72)*glint+edge*vec3(.35,.23,.13);
            color*=.24+.92*hot;
          } else {
            vec3 insulation=layer.x<2.5 ? vec3(.64,.048,.024) : vec3(.032,.26,.61);
            color=insulation*(.35+.58*face)+vec3(.64,.71,.85)*(.7*glint+.36*fill+.19*edge);
          }
        }
        color+=vec3(.37,.65,1.14)*flash*(.46+hot+.42*abs(N.x));
        gl_FragColor=vec4(color,1.);
      }`,
  })
}

// The current runs through a recessed circular induction chamber. Project
// the wire terminals into its haze so each pulse lights the correct bay.
function chamber(lights) {
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{clock:{value:0},turn:{value:0},aspect:{value:1},sources:{value:lights}},
    vertexShader:`
      varying vec2 panel;
      void main(){ panel=position.xy; gl_Position=vec4(panel,.999,1.); }`,
    fragmentShader:`
      uniform float clock,turn,aspect;
      uniform vec4 sources[12];
      varying vec2 panel;
      ${noise}
      float ring(float r,float a,float spin,float segments,float width){
        float u=fract((a+spin)*segments);
        float mask=smoothstep(.012,.043,u)*(1.-smoothstep(.96,.99,u));
        return mask*(1.-smoothstep(width,width+.012,abs(r)));
      }
      void main(){
        vec2 centre=cameraPosition.xy;
        vec2 screen=panel*vec2(aspect,1.)*4.;
        vec2 xy=centre+screen*cameraPosition.z/15.;
        vec2 q=xy*1.43+vec2(clock*.12,-clock*.21);
        float depth=noise(q*.34)+.5*noise(q)+.25*noise(q*2.7)+.13*noise(q*5.6);
        float mist=smoothstep(.56,1.59,depth);
        float light=0.;
        for (int i=0;i<12;i++) {
          vec4 p=sources[i];
          vec2 origin=centre+(p.xy-centre)*cameraPosition.z/(cameraPosition.z-p.z);
          vec2 d=origin-xy;
          light+=p.w/(1.+dot(d,d)*.92);
        }
        vec2 uv=screen-vec2(sin(turn)*.21,.08*cos(turn));
        float r=length(uv);
        float a=atan(uv.y,uv.x)/6.283185;
        float spin=.008*turn-.002*clock;
        float detail=0.;
        float lamp=0.;
        float brass=0.;
        for(int i=0;i<3;i++){
          float n=float(i);
          float v=r-2.18-n*1.51;
          float phase=spin*(1.-n*.87)+n*.12;
          float grain=hash(vec2(floor(fract(a+phase)*36.),n));
          detail+=ring(v,a,phase,36.,.14)*(.24+.33*grain);
          detail+=ring(v+.17,a,phase,18.,.018)*.82+ring(v-.17,a,phase,12.,.024);
          detail+=ring(v+.31,a,phase,136.,.028)*.6;
          lamp+=ring(v-.16,a,phase,18.,.009)*step(.83,grain);
          brass+=ring(v,a,phase,36.,.029)*step(.93,grain);
          float slot=abs(fract((a+phase)*18.)-.5);
          lamp+=exp(-abs(v-.16)*6.)*step(.83,grain)*.4;
          detail+=.25*smoothstep(.37,.46,slot)*(1.-smoothstep(.1,.72,abs(v)));
        }
        float wall=1.+.32*cos(14.*r-18.*a);
        float side=abs(normalize(uv+vec2(.0001)).x);
        vec3 blue=vec3(.14,.34,.49);
        vec3 c=blue*(.06+.18*mist+.22*detail*wall)+vec3(.42,.88,1.)*lamp;
        c+=vec3(.91,.38,.11)*brass+vec3(.095,.16,.2)*pow(side,6.)*mist;
        c+=vec3(.16,.39,.78)*light*(.46+mist);
        float alpha=.14+.22*mist+.19*detail+.33*light+.38*(lamp+brass);
        gl_FragColor=vec4(c,clamp(alpha,0.,.92));
      }`,
  })
  const mesh=new Mesh(new PlaneGeometry(2,2),material)
  mesh.frustumCulled=false
  mesh.renderOrder=-1
  return mesh
}

export function mountCables(canvas,motion,paused) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if (!gl) return
  const renderer=new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  const camera=new PerspectiveCamera(2*Math.atan(4/15)*180/Math.PI,1,.1,45)
  camera.position.z=15
  const scene=new Scene()
  const {geometry,contacts}=buildCableGeometry()
  const lights=Array.from({length:12},()=>new Vector4(0,0,0,0))
  const fog=chamber(lights)
  scene.add(fog)
  // Keep two neighbours ready. A section is only recycled after it has
  // left the frustum, never as a visible cut crosses the centre.
  const sections=Array.from({length:3},(_,index)=>{
    const arcs=storm(contacts,index*.131)
    const body=new Mesh(geometry,cableMaterial(arcs.lights))
    body.add(arcs.bolts)
    scene.add(body,arcs.particles)
    return {arcs,body}
  })
  let last=-Infinity, dirty=true, angle, stopped, focus=0, velocity=0, inspectY, inspecting=false
  const invalidate=()=>{dirty=true}
  canvas.addEventListener('webglcontextrestored',invalidate)
  const resize=new ResizeObserver(invalidate)
  resize.observe(canvas)
  const stage=canvas.parentElement
  function location(slot) {
    const unit=Math.floor(slot/2)
    const {y,turn}=sectionPose(unit,motion.height,angle)
    const offset=(slot-unit*2)*LENGTH/2
    return {x:BEND*Math.sin(turn+offset*RATE),y:y+offset,z:BEND*Math.cos(turn+offset*RATE)}
  }
  function nearest(sign) {
    return Math.round((sign*2.36-motion.height-LENGTH/2)/(LENGTH/2))
  }
  function updateHits() {
    for(const sign of [-1,1]){
      const p=location(nearest(sign))
      const name=sign>0 ? '--upper-' : '--lower-'
      const k=15/(15-p.z)*12.5
      stage.style.setProperty(name+'x', (p.x*k).toFixed(2)+'dvh')
      stage.style.setProperty(name+'y', (50-p.y*k).toFixed(2)+'%')
    }
  }
  return {
    render(now,detail=0,inspect=false) {
      const next=rotation(motion)
      if (!dirty && inspecting===inspect && stopped===paused.value && (stopped ? next===angle && focus===detail : now-last<15)) return
      if (gl.isContextLost()) return
      if (dirty) {
        const w=canvas.clientWidth,h=canvas.clientHeight
        if (!w || !h) return
        renderer.setPixelRatio(Math.min(1.55,devicePixelRatio))
        renderer.setSize(w,h,false)
        camera.aspect=fog.material.uniforms.aspect.value=w/h
        camera.updateProjectionMatrix()
        dirty=false
      }
      const dt=Math.min(.1,(now-last)*.001)
      last=now
      inspecting=inspect
      stopped=paused.value
      angle=next
      if (inspect && !detail) updateHits()
      // Aim at the break once. During inspection the camera follows the
      // axis laterally but lets the copper move up and out of the frame.
      if (detail && inspectY===undefined) inspectY=location(nearest(detail)).y
      const move=stopped ? [detail,0] : springStep(focus,velocity,detail,dt)
      focus=move[0]
      velocity=move[1]
      if (!detail && !focus) inspectY=undefined
      const weight=Math.abs(focus)
      const y=(inspectY ?? 0)*weight
      const phase=angle+RATE*(y-motion.height-LENGTH/2)
      camera.position.set(BEND*Math.sin(phase)*weight,y,15-weight*(9.1-BEND*Math.cos(phase)))
      fog.material.uniforms.turn.value=angle
      fog.material.uniforms.clock.value=motion.time
      const middle=Math.round((camera.position.y-motion.height-LENGTH/2)/LENGTH)
      for(let n=middle-1;n<=middle+1;n++) {
        const index=(n%3+3)%3
        const {body,arcs}=sections[index]
        const {turn,y}=sectionPose(n,motion.height,angle)
        body.rotation.y=turn
        body.position.y=y
        body.visible=Math.abs(y+1.5-camera.position.y)<4.2+camera.position.z*4/15
        body.material.uniforms.clock.value=motion.time
        body.material.uniforms.energy.value=motion.energy
        arcs.update(motion.time,turn,motion.energy,stopped,canvas.height/900,y,camera.position.y)
        arcs.lights.forEach((s,j)=>{
          const c=Math.cos(turn),sn=Math.sin(turn)
          lights[4*index+j].set(s.x*c+s.z*sn,s.y+y,s.z*c-s.x*sn,s.w)
        })
      }
      renderer.render(scene,camera)
    },
    dispose() {
      resize.disconnect()
      canvas.removeEventListener('webglcontextrestored',invalidate)
      scene.traverse(node=>{
        if(node.geometry!==geometry) node.geometry?.dispose()
        node.material?.dispose()
      })
      geometry.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
