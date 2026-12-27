import { describe, it, expect } from 'vitest'
import { Vector3 } from 'three'
import { attentionAt, elbowJoint, platformLayout } from './workshop'

describe('service bay',()=>{
  it('maintains both link lengths along the full inspection sweep',()=>{
    for(const side of [-1,1]) {
      const mount=new Vector3(side*162,-51,-33)
      const pole=new Vector3(side*.72,1,-.38)
      let previous
      for(let i=0;i<=60;i++) {
        const angle=Math.PI*i/60
        const tool=new Vector3(side*(125-21*Math.sin(angle)),19+23*Math.cos(angle),38)
        const elbow=elbowJoint(mount,tool,pole,83,85)
        expect(elbow.distanceTo(mount)).toBeCloseTo(83)
        expect(elbow.distanceTo(tool)).toBeCloseTo(85)
        if (previous) expect(elbow.distanceTo(previous)).toBeLessThan(3)
        previous=elbow
      }
    }
  })
  it('alternates the two tools and releases the arm between passes',()=>{
    expect(attentionAt(0)).toBe(0)
    expect(attentionAt(1.5)).toBeGreaterThan(.98)
    expect(attentionAt(Math.PI/.98)).toBeCloseTo(0)
    expect(attentionAt(4.6)).toBeLessThan(-.98)
  })
  it('keeps both mounting plates clear of the rotating rim',()=>{
    for(const width of [340,366,412,460,600]) {
      const {span,scale}=platformLayout(width)
      const clearance=Math.hypot(span,33)-25-159*scale
      expect(clearance).toBeGreaterThanOrEqual(1.99)
      expect(span+25).toBeLessThan(width/2)
    }
  })
})
