import { describe, expect, it } from 'vitest'
import { groupOf, groupRoster, groupTarget, groupFlight } from './groups'

describe('category travel on the student helix',()=>{
  it('uses one stable slot per person, with pending before currently away',()=>{
    const list=[
      {id:1},{id:2,active_id:22},{id:3,pending_id:33,active_id:34},
      {id:4,pending_ids:[44,45]},{id:5,active_id:52},{id:6},
    ]
    const {ordered,buckets}=groupRoster(list)
    expect(ordered.map(s=>s.id)).toEqual([3,4,2,5,1,6])
    expect(ordered.map(groupOf)).toEqual(['pending','pending','away','away','here','here'])
    expect(buckets.pending[0].active_id).toBe(34)
    expect(list.map(s=>s.id)).toEqual([1,2,3,4,5,6])
  })

  it('wraps from either direction and retargets during an unfinished turn',()=>{
    expect(groupTarget(9,0,12,1)).toBe(12)
    expect(groupTarget(2,6,12,-1)).toBe(-6)
    expect(groupTarget(-9.12,6,12,-1)).toBe(-18)
    expect(groupTarget(3.4,3,12,1)).toBe(3)
    expect(groupTarget(7.88,3,12,1)).toBe(15)
    expect(groupTarget(0,-1,0,1)).toBe(0)
  })

  it('keeps the centre moving continuously and stops without overshoot',()=>{
    for(const sign of [-1,1]) {
      let last=1.24
      const flight=groupFlight(last,sign*12)
      const first=flight(0)
      expect(first.slot).toBe(last)
      for(let j=0;j<160;j++) {
        const {slot,speed}=flight(1/60)
        expect((slot-last)*sign).toBeGreaterThanOrEqual(0)
        expect(speed*sign).toBeGreaterThanOrEqual(0)
        last=slot
      }
      expect(last).toBe(sign*12)
      expect(flight(.5).done).toBe(true)
    }
  })
})
