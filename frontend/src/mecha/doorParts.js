import {
  BoxGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, Shape, SphereGeometry,
} from 'three'

const pi=Math.PI
export const paint={
  rubber:0x090f18, carbon:0x18212c, iron:0x394554, plate:0x526377, nickel:0x95a2ad,
  chrome:0xc9d7df, brass:0xaf692c, safety:0xe38a2d,
  ice:0x98faff, blue:0x238de2, amber:0xffac42, white:0xeaffff,
}

// Only the emitter slots bypass lighting. The other parts take directional
// shadows and reflect strip lights in camera space, with fine machining marks.
function finishSteel(shader) {
  shader.vertexShader='varying vec3 stock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    stock=(instanceMatrix*vec4(position,1.)).xyz;
  `)
  shader.fragmentShader='varying vec3 stock;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 ray=reflect(-normalize(vViewPosition),normal);
    vec3 grain=fract(stock*vec3(2.51,26.71,5.31));
    grain+=dot(grain,grain.zyx+31.71);
    float brush=fract((grain.x+grain.z)*grain.y);
    vec3 fill=vec3(.08,.13,.21)*(.5+.5*ray.y);
    float soft=pow(max(dot(ray,normalize(vec3(-.38,.72,.32))),0.),9.);
    float strip=pow(max(0.,1.-abs(ray.y-.49-.11*ray.x)),24.);
    float warm=pow(max(dot(ray,normalize(vec3(-.66,-.31,.7))),0.),17.);
    float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
    fill+=vec3(.64,.84,1.)*(soft*1.7+strip*1.42)+vec3(1.2,.53,.17)*warm;
    outgoingLight+=fill*(diffuseColor.rgb+.034)+edge*vec3(.19,.32,.47);
    outgoingLight*=.924+.15*brush;
    #include <opaque_fragment>
  `)
}

// One instance batch per shape and rigid link. Coordinates are in the
// link's frame so a rotor carries all its teeth, caps and fasteners.
export function doorParts() {
  const shapes=new Map()
  const batches=new Map()
  const resources=new Set()
  const metal=new MeshStandardMaterial({metalness:.63,roughness:.33})
  metal.onBeforeCompile=finishSteel
  const light=new MeshBasicMaterial({toneMapped:false})
  resources.add(metal)
  resources.add(light)
  const pivot=new Object3D()
  const {ice,blue,amber,white,chrome,rubber}=paint
  function shape(key,create) {
    if (!shapes.has(key)) {
      const geo=create()
      shapes.set(key,geo)
      resources.add(geo)
    }
    return shapes.get(key)
  }
  const box=shape('block',()=>new BoxGeometry())
  const shaft=shape('shaft',()=>new CylinderGeometry(1,1,1,28))
  const nut=shape('nut',()=>new CylinderGeometry(1,1,1,6))
  const lens=shape('lens',()=>new SphereGeometry(1,40,32,pi/2,pi/2))
  function group(parent,name,x=0,y=0,z=0) {
    const link=new Group()
    parent.add(link)
    link.name=name
    link.position.set(x,y,z)
    return link
  }
  function panel(points,d,b) {
    const key=points.join('/')+':'+d+':'+b
    return shape(key,()=>{
      const path=new Shape()
      path.moveTo(...points[0])
      points.slice(1).forEach(p=>path.lineTo(...p))
      path.closePath()
      const geo=new ExtrudeGeometry(path,{depth:d-2*b,bevelEnabled:true,bevelSegments:1,
        bevelThickness:b,bevelSize:b,curveSegments:1})
      geo.translate(0,0,b-d/2)
      return geo
    })
  }
  function link(parent) {
    const batch=new Map()
    if (batches.has(parent)) return batches.get(parent).tools
    function piece(geometry,color,x,y,z,sx=1,sy=1,sz=1,rz=0,rx=0,ry=0) {
      const lit=color===ice || color===blue || color===amber || color===white
      const key=geometry.id*2+Number(lit)
      if (!batch.has(key)) batch.set(key,{geometry,lit,parts:[]})
      pivot.position.set(x,y,z)
      pivot.scale.set(sx,sy,sz)
      pivot.rotation.set(rx,ry,rz,'ZXY')
      pivot.updateMatrix()
      batch.get(key).parts.push([pivot.matrix.clone(),new Color(color)])
    }
    function plate(c,x,y,z,w,h,d,cut=.68,rz=0) {
      const b=Math.min(.21,.24*d,.09*w,.09*h)
      const a=w/2-b, f=h/2-b, k=Math.min(a*.86,f*.86,cut)
      const geometry=panel([[-a,-f+k],[-a+k,-f],[a-k,-f],[a,-f+k],[a,f-k],[a-k,f],[-a+k,f],[-a,f-k]],d,b)
      piece(geometry,c,x,y,z,1,1,1,rz)
    }
    function bar(c,x,y,z,w,h,d,rz=0,rx=0) { piece(box,c,x,y,z,w,h,d,rz,rx) }
    function rod(c,x,y,z,r,length,rz=0) { piece(shaft,c,x,y,z,r,length,r,rz) }
    function disk(c,x,y,z,r,depth) { piece(shaft,c,x,y,z,r,depth,r,0,pi/2) }
    function bolt(x,y,z,r=.34) {
      disk(rubber,x,y,z,r*1.34,.16)
      piece(nut,chrome,x,y,z+.14,r,.26,r,0,pi/2)
      piece(nut,rubber,x,y,z+.28,r*.48,.035,r*.48,0,pi/2)
    }
    // Solid partial cylinders. Each semicircular bearing stays on its leaf
    // as the two halves separate. The flat cut faces are real end caps.
    function arc(c,ri,ro,z,d,span=pi,angle=0) {
      const pts=[]
      const n=Math.max(5,Math.ceil(span*ro*1.6))
      const b=Math.min(.105,d*.22,(ro-ri)*.19)
      const point=(r,t)=>[r*Math.cos(t),r*Math.sin(t)]
      for(let j=0;j<=n;j++) pts.push(point(ro-b,(j/n-.5)*span))
      if (ri>0) for(let j=n;j>=0;j--) pts.push(point(ri+b,(j/n-.5)*span))
      else pts.push([0,0])
      piece(panel(pts,d,b),c,0,0,z,1,1,1,angle)
    }
    function dome(c,z,r,depth) {piece(lens,c,0,0,z,r,r,depth)}
    const tools={plate,bar,rod,disk,bolt,arc,dome}
    batches.set(parent,{batch,tools})
    return tools
  }
  function finish() {
    for (const [parent,{batch}] of batches) {
      for (const {geometry,lit,parts} of batch.values()) {
        const mesh=new InstancedMesh(geometry,lit?light:metal,parts.length)
        parts.forEach(([matrix,color],i)=>{
          mesh.setMatrixAt(i,matrix)
          mesh.setColorAt(i,color)
        })
        // Draw near layers first for early depth rejection on the large
        // overlapping panels.
        mesh.renderOrder=-Math.round(parts[0][0].elements[14]*10)
        mesh.castShadow=mesh.receiveShadow=!lit
        parent.add(mesh)
        resources.add(mesh)
      }
    }
    batches.clear()
  }
  return {group,link,finish,dispose(){ resources.forEach(r=>r.dispose()) }}
}
