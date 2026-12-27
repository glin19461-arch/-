import { expect, it } from 'vitest'
import { BoxGeometry, MeshBasicMaterial, PlaneGeometry, Scene, Vector2 } from 'three'
import { stampPlate, plateBatch } from './stamp'
import { finishField } from './finish'
import { machinedGeometry } from '../mecha/armour'

it('preserves the projected outline of a bevelled, inclined plate', () => {
  const points=[[-100,-50],[120,-50],[110,50],[-90,47]].map(([x,y])=>new Vector2(x,y))
  const g=stampPlate(points,120,.17,-.11,30,0,2450)
  const pos=g.attributes.position
  for(let i=0;i<pos.count;i++){
    if(g.attributes.normal.getZ(i)<.9)continue
    const projected=new Vector2(pos.getX(i),pos.getY(i)).divideScalar(1-pos.getZ(i)/2450)
    expect(Math.min(...points.map(p=>p.distanceTo(projected)))).toBeLessThan(.001)
  }
  g.dispose()
})

it('batches by moving parent and finish, retaining wear coordinates',()=>{
  const batch=plateBatch(2450)
  const shell=new MeshBasicMaterial(), metal=new MeshBasicMaterial()
  const fixed=new Scene(), lid=new Scene()
  for(const parent of [fixed,fixed,lid]){
    batch.plate(parent,[[220,30],[500,30],[610,206],[345,190]],98,shell,.1,.2,32,1.4,metal)
  }
  batch.bake()
  for(const parent of [fixed,lid]){
    expect(parent.children).toHaveLength(2)
    for(const {geometry} of parent.children){
      for(const key of ['forge','edgeA','edgeB','extentA','extentB']){
        const a=geometry.getAttribute(key)
        expect(a.count).toEqual(geometry.attributes.position.count)
        expect(a.array.every(Number.isFinite)).toBe(true)
      }
    }
  }
  expect(fixed.children[0].geometry.attributes.position.count).toBe(lid.children[0].geometry.attributes.position.count*2)
})

it('marks the four perimeter edges of a flat panel without scuffing its diagonal',()=>{
  for(const g of [new PlaneGeometry(10,5),new BoxGeometry(2,3,4)]){
    const stamped=machinedGeometry(g)
    const edge=stamped.attributes.machinedEdge
    expect(machinedGeometry(g)).toBe(stamped)
    expect(g.attributes.machinedEdge).toBeUndefined()
    for(let i=0;i<edge.array.length;i+=9){
      const triangle=Array.from(edge.array.slice(i,i+9))
      expect(triangle.filter(n=>n===1024)).toHaveLength(3)
      expect(triangle.filter(n=>n>0&&n<1024)).toHaveLength(2)
    }
  }
})

it('keeps the same part-local wear under different camera positions',()=>{
  const a=finishField(),b=finishField()
  const data=a.image.data
  expect(a.generateMipmaps).toBe(true)
  expect(data.byteLength).toBe(512*512*4)
  let scars=0
  for(let i=2;i<data.length;i+=4)if(data[i]>0)scars++
  expect(scars).toBeGreaterThan(100)
  expect(scars).toBeLessThan(512*512/5)
  expect(data.every((v,i)=>v===b.image.data[i])).toBe(true)
  a.dispose();b.dispose()
})
