import { describe, expect, it } from 'vitest'
import { dragDistance, projectCards, wrap } from './helix'

describe('student helix', () => {
  const people = Array.from({ length: 14 }, (_, id) => ({ id }))
  it('places the selected student in front and rises towards the left', () => {
    const cards = projectCards(people, 0)
    const front = cards.find(card => card.current)
    expect(front.student.id).toBe(0)
    expect(front.style['--scale']).toBe(1)
    expect(cards.find(c => c.slot === -1).style['--y']).toBeLessThan(0)
    expect(cards.find(c => c.slot === 1).style['--x']).toBeGreaterThan(0)
    expect(cards.find(c => c.slot === 3).style.zIndex).toBeLessThan(100)
  })

  it('keeps students on the far side visible above and below the braid', () => {
    const back=projectCards(people,0).filter(c=>Math.abs(c.slot)===3)
    expect(back).toHaveLength(2)
    expect(back.every(c=>c.style.opacity>.3 && c.style.zIndex<100)).toBe(true)
    expect(back[0].style['--y']).toBeLessThan(-3)
    expect(back[1].style['--y']).toBeGreaterThan(3)
  })

  it('wraps both ways without inventing classmates for sparse rosters', () => {
    expect(projectCards([], 0)).toEqual([])
    for (let n = 1; n <= people.length; n++) {
      for (const offset of [-50, -1.7, -.5, 0, .5, 1.8, 103]) {
        const cards = projectCards(people.slice(0, n), offset)
        expect(new Set(cards.map(card => card.student.id)).size).toBe(Math.min(9, n))
        expect(cards.filter(c => c.current).map(c => c.student.id)).toEqual([wrap(Math.round(offset), n)])
      }
    }
  })

  it('allows upward touch swipes as well as mouse drags in either direction', () => {
    expect(dragDistance(0, -100, 375)).toBeGreaterThan(0)
    expect(dragDistance(-320, 0, 1440)).toBeCloseTo(1, 1)
    expect(dragDistance(320, 0, 1440)).toBeCloseTo(-1, 1)
  })
})
