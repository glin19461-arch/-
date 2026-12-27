// Angle and vertical travel of one student slot, shared with the 3D scene.
export const TURN = 1.125
export const wrap = (i, length) => (i % length + length) % length

// Project a short moving window onto a vertical helix. The rear half of a
// revolution passes behind the cables. Short rosters never repeat a student.
export function projectCards(items, position) {
  if (!items.length) return []
  const center = Math.round(position)
  const count = Math.min(9, items.length)
  const first = Math.round(position - (count - 1) / 2)
  return Array.from({ length: count }, (_, i) => {
    const slot = first + i
    const student = items[wrap(slot, items.length)]
    const delta = slot - position
    const angle = delta * TURN
    const depth = Math.cos(angle)
    const scale = 1 / (1 + .165 * (1 - depth))
    const x = Math.sin(angle) * scale * (1 + .19 * Math.max(0, 1 - Math.abs(delta)))
    const y = delta * scale * (1 + .56 * Math.max(0, -depth))
    // A spare card crosses the wrap seam behind the scene. Fade it before
    // it changes sides, including when a filter reduces the roster to 2–3.
    const edge = count === 1 ? 1 : Math.min(1, Math.max(0, (count / 2 - Math.abs(delta)) * 2.4), Math.max(0, 3.88 - Math.abs(delta)))
    return {
      slot, student, rear: depth < 0, current: slot === center,
      style: {
        '--x': x, '--y': y, '--yaw': Math.sin(angle) * 77 + 'deg',
        '--scale': scale, '--depth': depth,
        '--face': Math.max(0, 1 - Math.abs(delta)),
        pointerEvents: edge < .2 ? 'none' : 'auto',
        opacity: Math.min(1, .726 + .28 * depth) * edge,
        zIndex: Math.round(100 + depth * 80) + (delta<0 ? 1 : 0),
      },
    }
  })
}

export function dragDistance(dx, dy, width) {
  return (-dx - dy * .88) / Math.max(125, Math.min(width * .23, 330))
}
