import { describe, expect, it } from 'vitest'
import { bend, BEND, RATE, LENGTH, sectionPose, cablePoint, randomStream, PITCH, RADIUS, rotation, STRANDS } from './bundle'
import { advanceFlight, createFlight } from './flight'
import { TURN } from './helix'
import { Vector3 } from 'three'
import { buildCableGeometry } from './fracture'
import { storm, strike } from './discharge'

describe('power bundle', () => {
  it('keeps four equal strands one quarter turn apart at every height', () => {
    expect(STRANDS).toBe(4)
    for (const y of [-4, -.2, 0, 1.6, 4]) {
      for (let i=0; i<STRANDS; i++) {
        const [x, , z] = cablePoint(i,y)
        const [nextX, , nextZ] = cablePoint(i+1,y)
        expect(Math.hypot(x,z)).toBeCloseTo(RADIUS)
        expect(nextX).toBeCloseTo(z)
        expect(nextZ).toBeCloseTo(-x)
        expect(cablePoint(i,y+2*Math.PI/PITCH)[0]).toBeCloseTo(x)
      }
    }
  })

  it('winds the whole centreline and preserves the cross-section radius', () => {
    const p=new Vector3()
    for (const y of [-3,-1,0,1,3]) {
      const axis=bend(0,y,0,new Vector3())
      expect(Math.hypot(axis.x,axis.z)).toBeCloseTo(BEND)
      expect(axis.x).toBeCloseTo(BEND*Math.sin(RATE*y))
      for (let i=0;i<4;i++) {
        bend(...cablePoint(i,y),p)
        expect(axis.distanceTo(p)).toBeCloseTo(RADIUS)
      }
    }
  })

  it('turns by the same angle as the cards and climbs while idle', () => {
    const m=createFlight()
    const a=rotation(m)
    advanceFlight(m,1,0,.05,true)
    expect(rotation(m)-a).toBeCloseTo(-TURN)
    expect(rotation({...m,time:2})).toBeLessThan(rotation(m))
  })

  const {geometry,contacts}=buildCableGeometry()

  it('joins the neighbouring section without a positional seam during scroll',()=>{
    const up=new Vector3(0,1,0)
    function world(i,y,n) {
      const pose=sectionPose(n,16.17,-2.87)
      return bend(...cablePoint(i,y),new Vector3()).applyAxisAngle(up,pose.turn).addScaledVector(up,pose.y)
    }
    for(let i=0;i<STRANDS;i++){
      expect(world(i,.75*LENGTH,-3).distanceTo(world(i+1,-.25*LENGTH,-2))).toBeLessThan(1e-5)
    }
  })

  it('uses real copper end caps on every strand as emitter coordinates', () => {
    const {position,surface,normal}=geometry.attributes
    expect(position.array.every(Number.isFinite)).toBe(true)
    expect(normal.array.every(Number.isFinite)).toBe(true)
    expect(geometry.index.array.every(index=>index<position.count)).toBe(true)
    for (const [band,tips] of contacts.entries()) {
      expect(new Set(tips.map(tip=>tip.strand)).size).toBe(band ? 2 : STRANDS)
      for(const {point,vertex} of tips) {
        expect(surface.getX(vertex)).toBe(1)
        expect(point.distanceTo(new Vector3().fromBufferAttribute(position,vertex))).toBeLessThan(1e-6)
        expect(Math.abs(point.y-band*3)).toBeLessThan(1.45)
      }
    }
  })

  it('moves every exposed copper tip by the card rise while its section turns',()=>{
    const motion=createFlight()
    advanceFlight(motion,0,0,2,false)
    const start=sectionPose(-1,motion.height,rotation(motion))
    advanceFlight(motion,1,0,.1,true)
    const end=sectionPose(-1,motion.height,rotation(motion))
    const up=new Vector3(0,1,0)
    const world=(p,pose)=>p.clone().applyAxisAngle(up,pose.turn).addScaledVector(up,pose.y)
    for (const {point} of contacts.flat()) {
      const before=world(point,start)
      const after=world(point,end)
      expect(after.y-before.y).toBeCloseTo(.92)
      expect(before.applyAxisAngle(up,-TURN).addScaledVector(up,.92).distanceTo(after)).toBeLessThan(1e-5)
    }
  })

  it('rotates strike origins with the exposed tips and connects every branch', () => {
    const random=randomStream(702)
    const axis=new Vector3(0,1,0)
    for (const tips of contacts) {
      const selected=new Set()
      for(let i=0;i<24;i++) {
        const turn=i*Math.PI/12
        const {source,lines}=strike(tips,turn,i%2 ? 1 : -1,random)
        selected.add(source.strand)
        const world=source.point.clone().sub(source.axis).applyAxisAngle(axis,turn)
        if (tips===contacts[0]) expect(world.z).toBeGreaterThan(.46)
        expect(lines[0].path[0]).toBe(source.point)
        const network=new Set([source.point])
        for (const {path} of lines) {
          expect(network.has(path[0])).toBe(true)
          for(const p of path) network.add(p)
        }
      }
      expect(selected.size).toBe(new Set(tips.map(t=>t.strand)).size)
    }
  })

  it('keeps an active bolt attached during rotation and releases sparks in world space', () => {
    const effect=storm(contacts)
    effect.update(.05,0,0,false,1)
    const arc=effect.bolts.children[0]
    const local=new Vector3().fromBufferAttribute(arc.geometry.attributes.position,0)
    const particle=effect.particles.geometry.attributes.position
    effect.bolts.rotation.y=.65
    effect.update(.08,.65,0,false,1)
    expect(arc.localToWorld(local.clone()).distanceTo(local)).toBeGreaterThan(.2)
    expect(local.distanceTo(new Vector3().fromBufferAttribute(particle,0))).toBeLessThan(1e-5)
    effect.update(0,.65,0,true,1)
    expect(effect.bolts.visible || effect.particles.visible).toBe(false)
    expect(effect.lights.every(light=>light.w===0)).toBe(true)
  })
})
