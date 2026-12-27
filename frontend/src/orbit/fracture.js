import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { GAUGE, PITCH, QUARTER, RADIUS, STRANDS, LENGTH, bend, randomStream } from './bundle'

const TAU=2*Math.PI
const sides=80
const slope=RADIUS*PITCH
const length=Math.hypot(1,slope)
const inner=.255

// Cross-section perpendicular to the tangent of each helical centreline.
// x is outward from the bundle axis, z is sideways in the cross-section.
function section(i,y,x,z) {
  const a=i*QUARTER+y*PITCH, s=Math.sin(a), c=Math.cos(a)
  return new Vector3((RADIUS+x)*s+z*c/length, y-z*slope/length, (RADIUS+x)*c-z*s/length)
}
function polar(i,y,r,a) {
  return section(i,y,r*Math.cos(a),r*Math.sin(a))
}

// Append a strip of closed rings to a single indexed mesh. Even the small
// copper strands have side faces, specular normals and their own depth.
class Surface {
  positions=[]
  indices=[]
  properties=[]
  vertex(p,kind,heat) {
    this.positions.push(p.x,p.y,p.z)
    this.properties.push(kind,heat)
  }
  join(n) {
    const start=this.positions.length/3-2*n
    for (let j=0;j<n;j++) {
      const a=start+j, b=start+(j+1)%n
      this.indices.push(a,b,a+n,b,b+n,a+n)
    }
  }
  tube(path,radius,kind,heat,steps=7) {
    const cross=new Vector3()
    const normal=new Vector3(0,0,1)
    for (let j=0;j<path.length;j++) {
      const axis=new Vector3().subVectors(path[Math.min(path.length-1,j+1)],path[Math.max(0,j-1)]).normalize()
      if (Math.abs(axis.dot(normal))>.98) normal.set(1,0,0)
      cross.crossVectors(axis,normal).normalize()
      normal.crossVectors(cross,axis)
      const r=typeof radius==='function' ? radius(j/(path.length-1)) : radius
      for(let k=0;k<steps;k++) {
        const a=TAU*k/steps
        const p=path[j].clone().addScaledVector(normal,r*Math.cos(a)).addScaledVector(cross,r*Math.sin(a))
        this.vertex(p,kind,heat)
      }
      if (j) this.join(steps)
    }
    const cap=this.positions.length/3
    this.vertex(path.at(-1),kind,heat)
    for (let k=0;k<steps;k++) this.indices.push(cap-steps+k,cap-steps+(k+1)%steps,cap)
  }
  finish() {
    const geometry=new BufferGeometry()
    const stock=new Float32BufferAttribute(this.positions,3)
    const position=stock.clone()
    const point=new Vector3()
    for(let j=0;j<stock.count;j++) {
      bend(stock.getX(j),stock.getY(j),stock.getZ(j),point)
      position.setXYZ(j,point.x,point.y,point.z)
    }
    geometry.setAttribute('position',position)
    geometry.setAttribute('stock',stock)
    geometry.setAttribute('surface',new Float32BufferAttribute(this.properties,2))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    return geometry
  }
}

// Offset the two tears on neighbouring strands. A ragged opening only
// removes the outer arc of a jacket, leaving its back wall intact.
function fracture(i,band,rand) {
  const y=(band ? LENGTH/2 : 0)+[.12,-.13,.045,-.08][(i+band)%4]
  const span=[.53,.36,.58,.44][(i+2*band)%4]*(band ? .55 : 1)
  const roll=(rand()-.5)*.58
  const phase=rand()*TAU
  const rim=Array.from({length:sides},(_,j)=>{
    const a=j/sides*TAU-Math.PI
    const d=a-roll
    const cut=Math.max(0,1-(d/1.67)**2)
    const center=y+.082*Math.sin(2*a+phase)+.10*Math.sin(a)
    const gap=span*cut**.62*(.91+.095*Math.sin(9*a+phase))
    const end=sign=>({
      y:center+sign*gap*(.88+.25*rand())+sign*cut*(rand()**4-.33)*.13,
      lift:Math.sqrt(cut)*(.015+.118*rand()**3),
      skew:cut*(rand()-.5)*.095,
    })
    return {a,cut,low:end(-1),high:end(1)}
  })
  return {i,y,span,roll,rim,band}
}

function sheath(mesh,i,bottom,top,inside=false) {
  // Boundary rows are denser to keep folded lips sharp without long
  // triangles propagating dents into the undamaged part.
  const steps=inside ? 10 : bottom&&top ? 52 : 28
  for (let j=0;j<=steps;j++) {
    const t=.5-.5*Math.cos(Math.PI*j/steps)
    for(let k=0;k<sides;k++) {
      const lo=bottom?.rim[k], hi=top?.rim[k]
      const min=lo ? lo.high.y+(inside ? lo.high.skew+.035 : 0) : -LENGTH*.25
      const max=hi ? hi.low.y+(inside ? hi.low.skew-.035 : 0) : LENGTH*.75
      const y=min+(max-min)*t
      const edge=t<.5 ? lo : hi
      const end=t<.5 ? edge?.high : edge?.low
      const influence=Math.exp(-Math.min(y-min,max-y)*9)
      const r=inside ? inner : GAUGE+(end?.lift || 0)*influence
      mesh.vertex(polar(i,y,r,k*TAU/sides-Math.PI),0,(edge?.cut || 0)*influence)
    }
    if (j) mesh.join(sides)
  }
}
function lips(mesh,{i,rim},rand) {
  for (const side of ['low','high']) {
    const sign=side==='low' ? -1 : 1
    for(const f of [0,.22,.75,1]) {
      for(const edge of rim) {
        const end=edge[side]
        const r=(GAUGE+end.lift)*(1-f)+inner*f
        mesh.vertex(polar(i,end.y+f*end.skew+sign*.035*f,r,edge.a),0,edge.cut*(1-.6*f))
      }
      if (f) mesh.join(sides)
    }
    // Splinters attached to the lip cast real silhouettes from the side.
    for(let k=0;k<sides;k++) {
      const edge=rim[k], end=edge[side]
      if(edge.cut<.12 || rand()<.36) continue
      const foot=polar(i,end.y+sign*.042,GAUGE+end.lift-.035,edge.a)
      const tip=polar(i,end.y-sign*(.012+.115*rand()),GAUGE+end.lift+rand()*.11,edge.a+.16*(rand()-.5))
      const width=.015+.037*rand()
      mesh.tube([foot,foot.clone().lerp(tip,.51),tip],u=>width*(1-u)+.001,0,rand(),4)
    }
  }
}

function conductors(mesh,cut,rand,contacts) {
  const {i,y,roll,span,band}=cut
  // The bundle has a dark copper centre, multiple layers of separately
  // twisted filaments and two insulated leads. The conductors enter the
  // intact rubber at both ends, hiding the ends of the internal geometry.
  const samples=band ? 16 : 28
  const sweep=fn=>Array.from({length:samples+1},(_,k)=>{
    const t=2*k/samples-1
    return fn(y+t*(span+.32),t,Math.max(0,1-(t*1.5)**2)**2)
  })
  mesh.tube(sweep(h=>section(i,h,0,0)),.135,1,.05,16)
  for (let j=0;j<53;j++) {
    const outer=j>=16
    const angle=outer ? (j-16)/37*TAU : j/16*TAU
    const drift=(rand()-.5)*.72, seed=rand()*TAU
    const spread=outer ? .026+rand()**2*.089 : .035*rand()
    const path=sweep((h,t,f)=>{
      const r=(outer ? .217 : .162)+f*(spread+.018*Math.sin(6*t+seed))
      const a=angle+roll+t*1.24+f*(drift+.075*Math.sin(t*4+seed))
      return polar(i,h,r,a)
    })
    mesh.tube(path,.012+rand()*.009,1,(outer ? .31 : .085)+.50*rand())
  }
  for (const sign of [-1,1]) {
    const loop=sweep((h,t,f)=>polar(i,h,.193+f*.142,roll+sign*(1.04+.24*Math.sin(t*5+i))+.85*t))
    mesh.tube(loop,.038,sign===1 ? 2 : 3,.62,10)
  }
  // Broken filament tips double as the actual electrical terminals.
  for (let j=0;j<17;j++) {
    const sign=j%2===0 ? 1 : -1
    const start=roll+(rand()-.5)*1.72
    const bend=(rand()-.5)*1.66
    const reach=.18+rand()*.53, lift=.137+rand()**2*.27
    const path=Array.from({length:13},(_,k)=>{
      const u=k/12
      const h=y+sign*(span*.85-u*reach)
      return polar(i,h,.194+lift*u**1.5,start+bend*u+.11*Math.sin(u*5))
    })
    mesh.tube(path,u=>.011-.005*u,1,.55+rand()*.45,6)
    // Use the cap centre from the mesh itself, not a projected screen point.
    contacts[band].push({point:path.at(-1),strand:i,vertex:mesh.positions.length/3-1})
  }
}

export function buildCableGeometry() {
  const mesh=new Surface()
  const rand=randomStream(41661)
  const contacts=[[],[]]
  for(let i=0;i<STRANDS;i++) {
    const low=fracture(i,0,rand), high=i%2 ? fracture(i,1,rand) : null
    // Both walls stop at the torn edges, leaving an actual opening
    // through the jacket. The far ends behind the core are still lined.
    for (const inside of [false,true]) {
      sheath(mesh,i,null,low,inside)
      sheath(mesh,i,low,high,inside)
      if (high) sheath(mesh,i,high,null,inside)
    }
    for(const cut of [low,high]) {
      if (!cut) continue
      lips(mesh,cut,rand)
      conductors(mesh,cut,rand,contacts)
    }
  }
  const geometry=mesh.finish()
  for(const tips of contacts) {
    for(const terminal of tips) {
      terminal.axis=bend(0,terminal.point.y,0,new Vector3())
      terminal.point.fromBufferAttribute(geometry.attributes.position,terminal.vertex)
    }
  }
  return {geometry,contacts}
}
