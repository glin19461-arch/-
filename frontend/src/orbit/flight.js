import { TURN } from './helix'

// Exact damped step. Retargeting preserves velocity, even halfway through a turn.
export function springStep(position, speed, target, dt, cruising = false) {
  const decay = cruising ? 3.9 : 6.9
  const frequency = cruising ? 2.6 : 4.8
  const gap = position - target
  const b = (speed + decay * gap) / frequency
  const attenuation = Math.exp(-decay * dt)
  const c = Math.cos(frequency * dt), s = Math.sin(frequency * dt)
  const offset = attenuation * (gap * c + b * s)
  const velocity = -decay * offset + attenuation * frequency * (b * c - gap * s)
  if (Math.abs(offset) < .0007 && Math.abs(velocity) < .008) return [target, 0]
  return [target + offset, velocity]
}

// Pixel trackpads can report dozens of tiny deltas per gesture. Keep the
// fractional travel until the gesture settles. Lines and pages have detents.
export function wheelGoal(target, position, delta, mode) {
  const sign = Math.sign(delta)
  const amount = mode ? sign : Math.max(-1, Math.min(1, delta / 112))
  const origin = (target - position) * delta < 0 ? position : target
  return Math.max(Math.floor(position) - 2, Math.min(Math.ceil(position) + 2, origin + amount))
}

const follow = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt))

// Only this clock drives the helix, the camera and the lighting. The float
// is visual and never changes the selected student's slot.
export function createFlight() {
  return {
    time: 0, angle: 0, height: 0, energy: 0, bank: 0, zoom: 1, drift: 0,
    x: 0, y: 0, aimX: 0, aimY: 0, intro: 0, flow: 0, sway: 0,
  }
}

// The card rise at the front plane is 11.5% of the eight-unit viewport.
// Height is absolute. A stopped drag must never rewind the cable.
export const SLOT_RISE=.92
export function advanceFlight(m, position, speed, dt, paused) {
  if (paused) {
    const height=(position-m.intro*1.35)*SLOT_RISE+m.time*.105
    m.angle-=(height-m.height)*TURN/SLOT_RISE
    m.height=height
    return
  }
  m.time += dt
  m.x = follow(m.x, m.aimX, 4, dt)
  m.y = follow(m.y, m.aimY, 4, dt)
  m.energy = follow(m.energy, Math.min(1, Math.abs(speed) * .47), 6.5, dt)
  m.bank = follow(m.bank, Math.tanh(speed * .47), 5.5, dt)
  m.intro = (1 - Math.min(1, m.time / 1.65)) ** 3
  m.flow += dt * (1 + m.energy * 2.5)
  m.drift = (.071 * Math.sin(m.time * .88) + .028 * Math.sin(m.time * .42) + m.x * .095)
    * (1 - .74 * m.energy)
  m.sway = .072 * Math.sin(m.time * 1.07) + .045 * Math.sin(m.time * .49) + m.y * .17
  m.zoom = 1 + .022 * Math.sin(m.time * .78) - .16 * m.energy - .32 * m.intro
  // With the camera facing down -Z a negative Y turn takes the nearest
  // cable to the left, matching the incoming card from the right.
  m.angle = TURN * (-position + m.drift + m.intro * 1.35)
  m.height=(position-m.intro*1.35)*SLOT_RISE+m.time*.105
}
