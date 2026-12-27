// The camera frame is eight units tall. The jacket on each strand
// almost touches both neighbours, even when seen edge-on.
export const STRANDS = 4
export const QUARTER = 2 * Math.PI / STRANDS
export const RADIUS = .55
export const GAUGE = .36
export const LENGTH = 6
export const RATE=.77
export const PITCH = RATE + QUARTER/LENGTH

export function cablePoint(index, y, radius = RADIUS, phase = 0) {
  const angle = y*PITCH + index*QUARTER + phase
  return [radius*Math.sin(angle), y, radius*Math.cos(angle)]
}

// Sweep the whole cross-section along a second, much wider helix.
// A tilt of atan(radius * rate) keeps the section perpendicular to its
// tangent. Twisting only the four small strands would leave a straight axis.
export const BEND=.88

// After six units the local twist has advanced a quarter turn relative
// to the main axis. Strand i at the top joins strand i+1 of the next unit.
export function sectionPose(number,height,angle) {
  return {y:height+(number+.5)*LENGTH,turn:angle+number*RATE*LENGTH}
}
const tilt=Math.atan(BEND*RATE)
const shrink=Math.cos(tilt)-1
const lean=Math.sin(tilt)
export function bend(x,y,z,target) {
  const a=RATE*y, s=Math.sin(a), c=Math.cos(a)
  const sideways=x*c-z*s
  return target.set(BEND*s+x+sideways*shrink*c,y-sideways*lean,BEND*c+z-sideways*shrink*s)
}

export function rotation({ angle, time }) {
  return angle - time*.22
}

// Stable damage across reloads. Only the discharges are non-deterministic.
export function randomStream(seed) {
  return () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296
}
