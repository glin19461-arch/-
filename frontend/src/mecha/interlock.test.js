import { describe, expect, it } from 'vitest'
import { Scene, Vector3 } from 'three'
import { advanceStroke, drive, impactAt, stops, strokeMs } from './doorMotion'
import { assembleDoors, interlockPose } from './interlock'

describe('workshop airlock',()=>{
  it('keeps the two halves aligned before rotating, including during release',()=>{
    for (let i=0;i<=200;i++) {
      const pose=interlockPose(i/200)
      if (pose.angle || pose.bolt || pose.iris) {
        expect(pose.vertical).toBe(0)
        expect(pose.horizontal+pose.bump).toBe(0)
      }
      expect(pose.pinion*12+pose.angle*48).toBeCloseTo(0)
    }
    expect(interlockPose(0).vertical).toBeGreaterThan(50)
    expect(interlockPose(.41).horizontal).toBeGreaterThan(.5)
    expect(interlockPose(.41).vertical).toBe(0)
    expect(interlockPose(1).bolt).toBe(10)
    expect(interlockPose(1).catch).toBeGreaterThan(2)
    expect(interlockPose(1).iris).toBeGreaterThan(5)
  })

  it('keeps momentum up to contact without bouncing back before release',()=>{
    expect(drive(.99,0,1,false)).toBeLessThan(.998)
    expect(drive(.99,0,1,true)).toBeGreaterThan(.999)
    expect(interlockPose(stops.lift+.024).vertical).toBeGreaterThan(.2)
    expect(interlockPose(stops.lift+.024,true).vertical).toBe(0)
    expect(interlockPose(stops.slide+.024).bump).toBeGreaterThan(.2)
    expect(interlockPose(stops.slide+.024,true).bump).toBe(0)
  })

  it('transfers impact along the stopped axis and damps the gearing independently',()=>{
    const sample=(stop,ms)=>impactAt(stop+ms/strokeMs.close,false)
    const lift=sample(stops.lift,30)
    expect(lift.y).toBeGreaterThan(.004)
    expect(Math.abs(lift.x)).toBeLessThan(lift.y*.3)
    expect(sample(stops.lift,107).y).toBeLessThan(0)
    expect(sample(stops.slide,28).x).toBeGreaterThan(.004)
    expect(sample(stops.mesh,20).roll).toBeGreaterThan(.0016)
    expect(sample(stops.seat,25).depth).toBeGreaterThan(.006)
    expect(impactAt(stops.seat-.018,true).compression).toBeLessThan(0)
    expect(Math.abs(impactAt(stops.seat+.018,true).compression)).toBe(0)
  })

  it('limits displacement at every frame and settles fully at both ends',()=>{
    for(const opening of [true,false]) {
      for (const t of [0,1]) expect(Object.values(impactAt(t,opening)).every(n=>n===0)).toBe(true)
      for (let i=0;i<=1000;i++) {
        const {x,y,roll,depth}=impactAt(i/1000,opening)
        expect(Math.hypot(x,y)).toBeLessThan(.0065)
        expect(Math.abs(roll)).toBeLessThan(.003)
        expect(Math.abs(depth)).toBeLessThan(.011)
      }
    }
  })

  it('keeps the impact visible on slow frames without stretching a steady 60Hz stroke',()=>{
    for (const opening of [false,true]) {
      const duration=opening?strokeMs.open:strokeMs.close
      for (const stop of Object.values(stops)) {
        const at=(opening?1-stop:stop)*duration
        expect(advanceStroke(at-6,83,opening)-at).toBeCloseTo(26)
        expect(advanceStroke(at-6,16,opening)-at).toBeCloseTo(10)
      }
      expect(advanceStroke(duration-3,60,opening)).toBe(duration)
    }
  })

  it('carries both bearings with the doors and returns all rigid links to their start pose',()=>{
    const scene=new Scene()
    const doors=assembleDoors(scene)
    const parts=name=>scene.getObjectsByProperty('name',name)
    function place(t) {
      doors.set(interlockPose(t),178)
      scene.updateMatrixWorld(true)
    }
    const position=link=>link.getWorldPosition(new Vector3())
    try {
      place(0)
      const links=['lift','blast shield','pressure door','split cam','pinion','iris segment','dog','deadbolt'].flatMap(parts)
      const rest=links.map(link=>link.matrixWorld.clone())
      expect(parts('iris segment')).toHaveLength(6)
      expect(parts('dog')).toHaveLength(6)
      expect(parts('pinion')).toHaveLength(2)
      place(.47)
      const cams=parts('split cam')
      expect(position(cams[0]).distanceTo(position(cams[1]))).toBeGreaterThan(40)
      place(1)
      expect(position(cams[0]).distanceTo(position(cams[1]))).toBeCloseTo(0)
      expect(parts('pinion')[0].rotation.z).toBeCloseTo(-4*cams[0].rotation.z)
      expect(parts('deadbolt').map(b=>position(b).x)).toEqual([expect.closeTo(10),expect.closeTo(-10)])
      place(.42)
      place(0)
      links.forEach((link,i)=>expect(link.matrixWorld.equals(rest[i])).toBe(true))
    } finally {
      doors.dispose()
    }
  })
})
