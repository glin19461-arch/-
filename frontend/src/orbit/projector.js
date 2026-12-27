import {
  Box3, BufferAttribute, BufferGeometry, Color, Mesh, OrthographicCamera,
  Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from 'three'
import { loadMecha } from '../mecha/viewer'

// Bake the factory assembly into a single read-only mesh per template.
// The detailed character viewer retains the original articulated hierarchy.
function portrait(template) {
  const root=template.clone(true)
  root.scale.setScalar(1)
  root.updateMatrixWorld(true)
  const parts=[]
  let size=0
  root.traverse(node=>{
    if(!node.isMesh) return
    const source=node.geometry
    const count=source.index?.count ?? source.attributes.position.count
    parts.push({node,count})
    size+=count
  })
  const positions=new Float32Array(size*3), normals=new Float32Array(size*3)
  const values=new Float32Array(size)
  const point=new Vector3()
  let offset=0
  for(const {node,count} of parts){
    const {index,attributes}=node.geometry
    const {r,g,b}=node.material.color
    const value=Math.sqrt(.21*r+.72*g+.07*b)
    for(let i=0;i<count;i++){
      const idx=index ? index.getX(i) : i
      point.fromBufferAttribute(attributes.position,idx).applyMatrix4(node.matrixWorld).toArray(positions,offset*3)
      point.fromBufferAttribute(attributes.normal,idx).transformDirection(node.matrixWorld).toArray(normals,offset*3)
      values[offset++]=value
    }
  }
  const geom=new BufferGeometry()
  geom.setAttribute('position',new BufferAttribute(positions,3))
  geom.setAttribute('normal',new BufferAttribute(normals,3))
  geom.setAttribute('value',new BufferAttribute(values,1))
  const bounds=new Box3().setFromBufferAttribute(geom.attributes.position)
  const center=bounds.getCenter(point)
  const scale=2/(bounds.max.y-bounds.min.y)
  geom.translate(-center.x,-center.y,-center.z)
  geom.scale(scale,scale,scale)
  return geom
}

// Only the front card owns a live projector. Move its canvas with the focus
// instead of allocating a WebGL context to every student in the roster.
export function createProjector(motion,reduced) {
  const canvas=document.createElement('canvas')
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if(!gl) return null
  const renderer=new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  renderer.setSize(896,688,false)
  const scene=new Scene()
  const camera=new OrthographicCamera(-.75,.75,1.05,-.085,1,12)
  camera.position.z=5
  const uniforms={ time:{value:0}, tint:{value:new Color()}, gain:{value:0} }
  const shader=new ShaderMaterial({
    uniforms,
    vertexShader:`
      attribute float value;
      varying float brightness, elevation;
      varying vec3 direction;
      void main() {
        brightness=value;
        direction=normalMatrix*normal;
        elevation=position.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying float brightness, elevation;
      varying vec3 direction;
      uniform float time, gain;
      uniform vec3 tint;
      void main(){
        vec3 n=normalize(direction);
        float key=max(0.,dot(n,normalize(vec3(-.5,.7,.6))));
        float edge=pow(1.-max(0.,n.z),1.6);
        float scan=pow(.5+.5*cos(elevation*4.-time*2.4),18.);
        float lines=.91+.09*sin(gl_FragCoord.y*1.53);
        float shine=pow(max(0.,dot(n,normalize(vec3(.24,.73,.5)))),9.);
        vec3 c=mix(tint,vec3(.38,.91,1.),.21+.14*sin(n.x*5.+time*.7));
        c*=.04+.43*brightness+.23*key+.11*scan;
        c+=edge*(.56*tint+vec3(.44,.74,.9))+.39*shine;
        c+=vec3(.35,.46,.55)*scan*(.56+gain);
        c+=vec3(.54,.57,.66)*pow(brightness,1.6)*key;
        c+=vec3(.44,.62,.9)*pow(max(0.,dot(n,normalize(vec3(-.8,.44,.26)))),14.);
        float alpha=.84+.12*brightness+.04*edge;
        gl_FragColor=vec4(c*lines*alpha,alpha);
      }`,
  })
  const meshes=new Map()
  let model, serial=0, last=-1, dirty=false
  return {
    async show(host,id,color){
      const ticket=++serial
      canvas.remove()
      if(!host || !id) return
      if(!meshes.has(id)){
        const template=await loadMecha(id)
        if(ticket!==serial || !host.isConnected) return
        meshes.set(id,new Mesh(portrait(template),shader))
      }
      if(model) scene.remove(model)
      model=meshes.get(id)
      scene.add(model)
      uniforms.tint.value.set(color)
      host.append(canvas)
      dirty=true
    },
    render(now){
      if(!model || !canvas.isConnected || (!dirty && (reduced.value || now-last<32))) return
      last=now
      dirty=false
      uniforms.time.value=motion.time
      uniforms.gain.value=motion.energy
      model.rotation.set(.06-motion.y*.27,-.42+motion.x*.78+.21*Math.sin(motion.time*.78),-.04)
      renderer.render(scene,camera)
    },
    dispose(){
      serial++
      canvas.remove()
      for(const mesh of meshes.values()) mesh.geometry.dispose()
      shader.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
