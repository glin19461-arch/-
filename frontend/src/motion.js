// Keep pointer samples out of Vue's render cycle. Only the active surface
// needs a frame, and touch or reduced-motion users keep a stationary surface.
const cleanup = new WeakMap()
export const vSurface = {
  mounted(el) {
    const media = window.matchMedia?.('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    if (!media) return
    let frame
    const reset = () => {
      cancelAnimationFrame(frame)
      frame = null
      el.removeAttribute('data-tracking')
      el.style.removeProperty('--px')
      el.style.removeProperty('--py')
    }
    let x, y
    function move(event) {
      if (!media.matches || event.pointerType === 'touch' || el.matches(':disabled')) return
      x = event.clientX
      y = event.clientY
      if (frame != null) return
      frame = requestAnimationFrame(() => {
        frame = null
        const rect = el.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        el.style.setProperty('--px', Math.max(0, Math.min(1, (x - rect.left) / rect.width)))
        el.style.setProperty('--py', Math.max(0, Math.min(1, (y - rect.top) / rect.height)))
        el.setAttribute('data-tracking', '')
      })
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', reset)
    el.addEventListener('pointercancel', reset)
    media.addEventListener('change', reset)
    cleanup.set(el, () => {
      reset()
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', reset)
      el.removeEventListener('pointercancel', reset)
      media.removeEventListener('change', reset)
    })
  },
  unmounted(el) { cleanup.get(el)?.() },
}

// Measure actual button edges so the indicator follows the text, counts,
// responsive layouts and browser zoom, even inside a scrollable tab strip.
function positionPill(el) {
  const button = el.querySelector('[aria-pressed="true"], a.chosen')
  if (!button) return
  const left = button.offsetLeft
  const right = left + button.offsetWidth
  const previous = parseFloat(el.style.getPropertyValue('--pill-left'))
  if (previous !== left) el.dataset.direction = left > previous ? 'right' : 'left'
  el.style.setProperty('--pill-left', left + 'px')
  el.style.setProperty('--pill-right', (el.clientWidth - right) + 'px')
}

const observers = new WeakMap()
export const vPill = {
  mounted(el) {
    positionPill(el)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => positionPill(el))
    observer.observe(el)
    el.querySelectorAll('button, a').forEach(button => observer.observe(button))
    observers.set(el, observer)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) positionPill(el)
  },
  unmounted(el) { observers.get(el)?.disconnect() },
}

// FLIP the selected student's avatar from the queue into the review panel.
// Fetching never waits on an animation. Deep links simply render in place.
export function expandAvatar(target, source) {
  if (!source?.isConnected || !target?.animate ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const a = source.getBoundingClientRect()
  const b = target.getBoundingClientRect()
  if (!a.width || !b.width || a.bottom < 0 || a.top > window.innerHeight) return
  const dx = a.left - b.left + (a.width - b.width) / 2
  const dy = a.top - b.top + (a.height - b.height) / 2
  target.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${a.width / b.width})` },
    { transform: 'translate(0, 0) scale(1)' },
  ], { duration: 480, easing: 'cubic-bezier(.2,.85,.24,1.06)' })
  source.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360 })
}
