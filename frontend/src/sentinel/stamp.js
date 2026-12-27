import * as T from 'three'

// Each plate retains its own milling direction and the distances to all
// supporting edges. These varyings travel with the part when the lid lifts.
// Distances are linear across a triangle, independent of triangulation.
export function stampPlate(points, z, slopeX, slopeY, depth, bevel, distance) {
  const size = new T.Box2().setFromPoints(points).getSize(new T.Vector2())
  const mid = points.reduce((v, p) => v.add(p), new T.Vector2()).multiplyScalar(1 / points.length)
  const length = Math.max(...size.toArray())
  const seed = Math.sin(mid.x * 31.4 + mid.y * 73.12 + z * 0.31)
  const geo = new T.ExtrudeGeometry(new T.Shape(points), {
    steps: 1, depth,
    bevelEnabled: bevel > 0,
    bevelSegments: length > 100 ? 4 : 2,
    bevelSize: bevel,
    bevelThickness: bevel * 1.1,
  })
  const pos = geo.attributes.position
  const grain = new Float32Array(pos.count * 4)
  const near = new Float32Array(pos.count * 4).fill(4096)
  const far = new Float32Array(pos.count * 4).fill(4096)
  const spanA = new Float32Array(pos.count*4)
  const spanB = new Float32Array(pos.count*4)
  const list = points.map((a, i) => {
    const b = points[(i + 1) % points.length]
    const len = Math.max(.0001, a.distanceTo(b))
    return { a, len, dx:(b.x-a.x)/len, dy:(b.y-a.y)/len }
  }).sort((a,b)=>b.len-a.len)
  const { dx, dy } = list[0]
  const width = Math.max(1, length)
  for (let i=0; i<pos.count; i++) {
    const x=pos.getX(i), y=pos.getY(i)
    const h=pos.getZ(i)-depth
    // Resolve the projected plane exactly: slanted caps stay coplanar and
    // there is no false diagonal highlight between their two triangles.
    const incline = x*slopeX+y*slopeY
    const dz = incline - mid.x*slopeX - mid.y*slopeY
    const front = z + dz * (distance-z)/(distance+incline)
    const dxLocal = x-mid.x, dyLocal = y-mid.y
    pos.setXYZ(i,x*(1-front/distance),y*(1-front/distance),front+h)
    grain.set([dxLocal/width,dyLocal/width, Math.atan2(dy,dx), seed+2],i*4)
    for(let e=0; e<Math.min(8,list.length); e++){
      const edge=list[e]
      const dd = edge.dy*(x-edge.a.x)-edge.dx*(y-edge.a.y)
      // Clamp wear to the actual segment, including concave contours.
      const along = (x-edge.a.x)*edge.dx + (y-edge.a.y)*edge.dy
      const span = e<4 ? spanA : spanB
      span[i*4+e%4] = 2*along/edge.len-1
      const buffer = e<4 ? near : far
      buffer[i*4+e%4] = dd
    }
  }
  geo.computeVertexNormals()
  geo.setAttribute('forge', new T.BufferAttribute(grain,4))
  geo.setAttribute('edgeA', new T.BufferAttribute(near,4))
  geo.setAttribute('edgeB', new T.BufferAttribute(far,4))
  geo.setAttribute('extentA', new T.BufferAttribute(spanA,4))
  geo.setAttribute('extentB', new T.BufferAttribute(spanB,4))
  return geo
}

// Combine plates on each rigid body by finish. A shell now uses just one
// draw call per metal plus a single shared pass for its machined edges.
export function plateBatch(distance) {
  const parts = new Map()
  function plate(parent,xy,z,finish,tilt,rise,depth,bevel,rim) {
    const points=xy.map(([x,y])=>new T.Vector2(x-836,470-y))
    const geo=stampPlate(points,z,tilt,rise,depth,bevel,distance)
    if(!parts.has(parent))parts.set(parent,new Map())
    const buckets=parts.get(parent)
    for(const group of geo.groups){
      const material=group.materialIndex?rim:finish
      if(!buckets.has(material))buckets.set(material,[])
      buckets.get(material).push({geo, start:group.start, count:group.count})
    }
  }
  function bake() {
    for(const [parent,buckets] of parts){
      for(const [material,items] of buckets){
        const geo=new T.BufferGeometry()
        const count=items.reduce((sum,item)=>sum+item.count,0)
        for(const key of ['position','normal','forge','edgeA','edgeB','extentA','extentB']){
          const n=items[0].geo.attributes[key].itemSize
          const data=new Float32Array(count*n)
          let index=0
          for (const item of items) {
            const attr=item.geo.attributes[key]
            data.set(attr.array.subarray(item.start*n,(item.start+item.count)*n),index)
            index+=item.count*n
          }
          geo.setAttribute(key,new T.BufferAttribute(data,n))
        }
        parent.add(new T.Mesh(geo,material))
      }
    }
    parts.clear()
  }
  return {plate,bake}
}
