import {
  Box3, CylinderGeometry, InstancedMesh, Matrix3, Matrix4, MeshStandardMaterial,
  Quaternion, Raycaster, Vector3, Color
} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// A mirrored pair of armour panels per joint. Points are projected on the
// actual painted casting so the screws follow panel slope and disassembly.
const mounts={
  'V4-001':{E04:'bracket', E08:'plate', G03:'shield', G06:'plate'},
  'V4-002':{E03:'bracket', E09:'plate', G06:'shield', G04:'plate'},
  'V4-003':{E04:'bracket', E09:'plate', G04:'shield', G09:'plate', C08:'hub', C27:'hub'},
  'V4-004':{E07:'bracket', E10:'plate', G04:'shield', G09:'plate', C08:'hub', C25:'hub'},
}
const patterns={
  bracket:[[.22,.66],[.77,.63],[.38,.25]],
  plate:[[.32,.75],[.68,.74],[.37,.19]],
  shield:[[.22,.65],[.78,.65]],
  hub:Array.from({length:8},(_,i)=>[.5+.372*Math.cos(i*Math.PI/4),.5+.372*Math.sin(i*Math.PI/4)]),
}

function bolt(){
  const shapes=[]
  for(const [top,bottom,y,h,n,color] of [
    [1,1.17,.003,.18,20,0x101624],
    [.84,1,.135,.18,20,0xa6bbcc],
    [.78,.79,.241,.06,20,0x516274],
    [.52,.55,.29,.05,6,0x09101b],
  ]){
    const geo=new CylinderGeometry(top,bottom,h,n)
    geo.translate(0,y,0)
    const tint=new Color(color)
    const colors=[]
    for(let i=0;i<geo.attributes.position.count;i++)colors.push(tint.r,tint.g,tint.b)
    const attribute=geo.getAttribute('position').clone()
    attribute.array.set(colors)
    geo.setAttribute('color',attribute)
    shapes.push(geo)
  }
  const geometry=mergeGeometries(shapes)
  shapes.forEach(g=>g.dispose())
  return geometry
}

export function mountFittings(rig,model,coat){
  rig.root.updateMatrixWorld(true)
  const geometry=bolt()
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.28,metalness:.62})
  material.onBeforeCompile=coat
  const hardware=[]
  const up=new Vector3(0,1,0)
  const ray=new Raycaster()
  ray.ray.direction.set(0,0,-1)
  for(const part of rig.parts){
    const id=part.idCode
    const key=id.replace(/^F/,'E').replace(/^H/,'G')
    const kind=mounts[model][key]
    if(!kind)continue
    const target=[]
    part.traverse(o=>{
      if(o.isMesh && o.material.userData.primary===id)target.push(o)
    })
    const bounds=new Box3().setFromObject(part,true)
    const size=bounds.getSize(new Vector3())
    const matrices=[]
    const inverse=part.matrixWorld.clone().invert()
    const radius=kind==='hub' ? .58 : Math.min(.91,Math.min(size.x,size.y)*.058)
    for(const [x,y] of patterns[kind]){
      ray.ray.origin.set(bounds.min.x+size.x*(id===key?x:1-x),bounds.min.y+size.y*y,bounds.max.z+2)
      const hit=ray.intersectObjects(target,false)[0]
      if(!hit)continue
      const normal=hit.face.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(hit.object.matrixWorld))
      if(normal.z<.66)continue
      const rotation=new Quaternion().setFromUnitVectors(up,normal)
      const matrix=new Matrix4().compose(hit.point,rotation,new Vector3().setScalar(radius))
      matrices.push(matrix.premultiply(inverse))
    }
    if(!matrices.length)continue
    const set=new InstancedMesh(geometry,material,matrices.length)
    set.userData.code=id
    matrices.forEach((matrix,i)=>set.setMatrixAt(i,matrix))
    part.add(set)
    hardware.push(set)
  }
  return ()=>{hardware.forEach(mesh=>mesh.dispose());material.dispose();geometry.dispose()}
}
