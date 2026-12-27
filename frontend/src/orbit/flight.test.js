import { describe, expect, it } from 'vitest'
import { advanceFlight, createFlight, SLOT_RISE, springStep, wheelGoal } from './flight'
import { TURN } from './helix'

describe('continuous orbit', () => {
  it('accumulates trackpad travel, bounds bursts and cancels overshoot on reversal', () => {
    expect(wheelGoal(.25, .1, 28, 0)).toBe(.5)
    expect(wheelGoal(0, 0, -3, 1)).toBe(-1)
    expect(wheelGoal(2, 0, 600, 0)).toBe(2)
    expect(wheelGoal(2, .25, -56, 0)).toBe(-.25)
    expect(wheelGoal(-2, 0, -900, 0)).toBe(-2)
  })

  it('synchronizes the yaw and rise of the column with each slot, even across zero', () => {
    const a = createFlight(), b = createFlight()
    advanceFlight(a, -.25, 0, 2, false)
    advanceFlight(b, .75, 0, 2, false)
    expect(b.angle - a.angle).toBeCloseTo(-TURN)
    expect(b.height - a.height).toBeCloseTo(SLOT_RISE)
  })

  it('is continuous on reversal and produces the same trajectory at different frame rates', () => {
    const half = springStep(0, 0, 1, .12)
    expect(half[0]).toBeGreaterThan(0)
    expect(half[0]).toBeLessThan(.5)
    const reversed = springStep(...half, -1, .001)
    expect(reversed[0]).toBeCloseTo(half[0], 2)
    const whole = springStep(0, 0, 1, .24)
    expect(springStep(...half, 1, .12)[0]).toBeCloseTo(whole[0], 6)
    expect(springStep(...half, -1, 2)).toEqual([-1, 0])
  })

  it('pulls back during a turn, then settles with ambient motion without changing the selection', () => {
    const m = createFlight()
    advanceFlight(m, 0, 0, 2, false)
    advanceFlight(m, .45, 4, .25, false)
    expect(m.zoom).toBeLessThan(.93)
    advanceFlight(m, 1, 0, 1.4, false)
    expect(m.zoom).toBeGreaterThan(.97)
    const last = m.angle
    advanceFlight(m, 1, 0, .1, false)
    expect(m.angle).not.toBe(last)
  })

  it('feeds the whole bundle upward and never rewinds a completed step', () => {
    const m=createFlight()
    advanceFlight(m,0,0,2,false)
    const before=m.height
    advanceFlight(m,1,3,.1,false)
    expect(m.height-before).toBeGreaterThanOrEqual(SLOT_RISE)
    const raised=m.height
    advanceFlight(m,1,0,3,false)
    expect(m.height).toBeGreaterThan(raised)
    advanceFlight(m,-1,-2,.1,false)
    expect(m.height).toBeLessThan(before)
  })

  it('freezes the current pose on Space and still accepts manual turns', () => {
    const m=createFlight()
    advanceFlight(m,1,0,2,false)
    const still={...m}
    advanceFlight(m,1,0,1,true)
    expect(m).toEqual(still)
    advanceFlight(m,1.5,4,.01,true)
    expect(m.angle-still.angle).toBeCloseTo(-.5*TURN)
    expect(m.height-still.height).toBeCloseTo(.5*SLOT_RISE)
  })
})
