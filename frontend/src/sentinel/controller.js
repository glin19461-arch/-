import * as T from 'three'
import {
  assemble,
  distance as D
} from './assembly'
import {
  opticalPass
} from './opticalPass'

const {
  clamp
} = T.MathUtils
const ease = x => T.MathUtils.smootherstep(x, 0, 1)
const fullHeight = () => Math.max(940, 1430 * innerHeight / innerWidth)
const V = () => new T.Vector3()

export function mountSentinel(canvas, {
  entry,
  lines,
  cover,
  choose,
  focus,
  fail
}) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false
  })
  if (!gl) return null
  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl
  })
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(24, 1, 5, 6000)
  renderer.setClearColor(0x010306, 1)
  const light = {
      value: new T.Vector2()
    },
    brightness = {
      value: new T.Vector2(1, 1)
    }
  const pass = opticalPass(renderer, light)
  const {
    optics, movement,
    brows,
    lids
  } = assemble(scene, pass, light, brightness)
  const mouse = new T.Vector2(),
    aim = new T.Vector2(),
    ray = new T.Raycaster()
  const dot = V(),
    eyeScreen = V(),
    cameraTarget = V()
  const offset = new T.Vector2(),
    drag = new T.Vector2()
  const events = new AbortController()
  const listen = (el, event, fn) => el.addEventListener(event, fn, {
    signal: events.signal
  })
  let active = -1,
    hover = -1,
    flight = 0,
    goal = 0,
    paused = false
  let last = 0,
    t = 0,
    raf, disposed = false,
    finish, slow = 0, fast = 0,
    quality = 1, ceiling = 2
  const budgets = [1160000, 2250000, 3820000]
  let down = null,
    moved = false

  const density = tier => clamp(devicePixelRatio, tier ? 1.25 : 1, 1.6)
  function resize() {
    if (!innerWidth || !innerHeight) return
    const ratio = Math.min(density(quality),
      Math.sqrt(budgets[quality] / (innerWidth * innerHeight)))
    renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio)
    cam.aspect = innerWidth / innerHeight
    cam.fov = Math.atan(fullHeight() * .5 / D) * 360 / Math.PI
    cam.updateProjectionMatrix()
    pass.resize()
  }
  resize()
  listen(window, 'resize', () => {
    ceiling = 2
    fast = slow = 0
    resize()
  })
  listen(canvas, 'webglcontextlost', e => {
    e.preventDefault();
    fail()
  })

  function mark(i) {
    const {
      beacon,
      back
    } = optics[i]
    const project = (node, v) => {
      node.getWorldPosition(v);
      v.project(cam);
      v.x = (1 + v.x) * innerWidth / 2;
      v.y = (1 - v.y) * innerHeight / 2
    }
    project(beacon, dot)
    project(back, eyeScreen)
    const h = fullHeight()
    const f = innerHeight / h
    const x = clamp(eyeScreen.x + (i ? 1 : -1) * 78 * f, 78, innerWidth - 78)
    const y = clamp(eyeScreen.y + 209 * f, innerHeight * .55, innerHeight * .697)
    entry[i].style.left = x.toFixed(1) + 'px';
    entry[i].style.top = y.toFixed(1) + 'px'
    const path = lines[i].children[0],
      pos = lines[i].children[1]
    pos.setAttribute('cx', dot.x.toFixed(1));
    pos.setAttribute('cy', dot.y.toFixed(1))
    path.setAttribute('d', 'M' + dot.x + ' ' + dot.y + ' L' + dot.x + ' ' + (y - 57 * f) + ' L' + x + ' ' + (y - 17 * f) + ' V' + (y - 4))
  }

  function hit(e) {
    const v = new T.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)
    mouse.copy(v)
    ray.setFromCamera(v, cam)
    return optics.findIndex(o => ray.intersectObject(o.pick).length > 0)
  }

  listen(canvas, 'pointerdown', e => {
    if (e.button !== 0 || active >= 0) return
    down = [e.clientX, e.clientY];
    moved = false
    canvas.setPointerCapture(e.pointerId)
  })
  listen(canvas, 'pointermove', e => {
    if (active >= 0) return
    if (down) {
      const x = e.clientX - down[0],
        y = e.clientY - down[1]
      if (Math.hypot(x, y) > 5) moved = true
      if (moved) {
        drag.set(clamp(x * .003, -1, 1), clamp(y * .004, -1, 1));
        focus(-1)
        canvas.style.cursor = 'grabbing'
        return
      }
    }
    focus(hit(e))
  })
  listen(canvas, 'lostpointercapture', () => {
    down = null;
    drag.set(0, 0)
    canvas.style.cursor = hover >= 0 ? 'pointer' : 'default'
  })
  listen(canvas, 'pointerleave', () => {
    mouse.set(0, 0);
    focus(-1)
  })
  listen(canvas, 'click', e => {
    if (active >= 0 || moved) return
    const i = hit(e)
    if (i >= 0) choose(i)
  })

  function update(now) {
    const dt = clamp((now - last) / 1000, .001, .065)
    // Only allocate new render targets at rest. Avoid hunting between tiers
    // if a much larger display exceeds the sustained frame budget.
    const ms = now - last
    if (last && ms < 300 && flight === 0 && goal === 0) {
      slow = Math.max(0, slow + (ms > 45 ? 1 : -1))
      fast = Math.max(0, fast + (ms < 22 ? 1 : -3))
      if (slow >= 12 && quality > 0) {
        quality--
        ceiling = quality
        fast = slow = 0
        resize()
      } else if (fast >= 80 && quality < ceiling &&
                 (quality === 0 || innerWidth * innerHeight * density(quality) ** 2 > budgets[quality])) {
        quality++
        fast = slow = 0
        resize()
      }
    }
    last = now
    if (!paused) t += dt
    if (flight !== goal) {
      const step = dt / 1.78
      flight = flight < goal ? Math.min(goal, flight + step) : Math.max(goal, flight - step * 1.55)
    }
    if (flight === goal) {
      if (goal === 0) active = -1
      finish?.(true);
      finish = null
    }
    const lock = ease(flight / .59),
      drive = ease((flight - .14) / .9),
      open = ease((flight - .16) / .56)
    const center = optics[Math.max(active, 0)].center
    aim.lerp(mouse, 1 - Math.exp(-dt * 4.4))
    offset.lerp(drag, 1 - Math.exp(-dt * 7))
    const drift = Math.sin(.76 * t) * .04
    light.value.set(aim.x + drift, aim.y + .19 * Math.sin(t * .43))
    const impact = Math.max(0, (flight - .41) * 1.78)
    const shake = goal === 1 ? Math.sin(impact * 82) * Math.exp(-impact * 14) * 9 : 0
    cam.position.set((aim.x * 98 + drift * 105 + offset.x * 419) * (1 - lock) + center.x * lock,
      (aim.y * 61 - offset.y * 246 + 3 * Math.sin(t * .6)) * (1 - lock) + center.y * lock + shake, D - (D + 110) * drive)
    cameraTarget.set(center.x * lock, center.y * lock + shake * .55, -295 * drive)
    cam.lookAt(cameraTarget)
    cam.updateMatrixWorld()
    cover.style.opacity = String(ease((flight - .838) / .142))
    optics.forEach((o, i) => {
      o.amount += ((hover === i ? 1 : 0) - o.amount) * (1 - Math.exp(-dt * 7))
      const a = o.amount,
        dive = active === i ? open : 0
      const pulse = .05 * Math.sin(t * 1.7 + i * .5)
      const intensity = (hover < 0 ? 1 : .68) + a * .64 + pulse + dive * .48
      brightness.value.setComponent(i, intensity)
      o.neon.color.copy(o.tone).multiplyScalar(.18 * intensity)
      o.fibre.color.copy(o.tone).multiplyScalar(.56 * intensity)
      o.core.color.setRGB(1.05, .86, 1.62).multiplyScalar(.9 + pulse + .34 * a)
      o.iris.position.set(aim.x * 9 * (1 - lock), aim.y * 7 * (1 - lock), a * 12 - 6 * dive)
      o.inner.rotation.z = .025 * t + a * .21 + dive * 1.4
      o.gear.rotation.z = -.015 * t - .19 * a - dive * .95
      o.lens.position.z = 8 + dive * 12
      o.throat.rotation.z = .18 * t + dive * .4
      const throwAngle = .14 * a + dive * .64
      o.blades.forEach(b => b.rotation.z = .018 * Math.sin(t * 1.3) - throwAngle)
      o.pupil.scale.setScalar(1 + throwAngle * 1.1)
      o.pupil.rotation.z = throwAngle
      brows[i].position.y = 2 * Math.sin(t * 1.2) + a * 40 + dive * 112
      brows[i].position.z = 6 * a + dive * 19
      lids[i].position.y = -a * 14 - dive * 84
    })
    for (const updateMechanism of movement) updateMechanism()
    pass.draw(scene, cam, t, flight, brows[0].position.y - brows[1].position.y + 0.6 * Math.sin(t*1.2))
    if (active < 0) {
      mark(0);
      mark(1)
    }
  }

  function frame(now) {
    if (disposed) return
    if (!document.hidden) {
      try {
        update(now)
      } catch (error) {
        if (import.meta.env.DEV) console.warn('目镜渲染已停止', error)
        fail()
        return
      }
    }
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  return {
    hover(i) {
      hover = i
      canvas.style.cursor = i >= 0 ? 'pointer' : 'default'
    },
    pause() {
      paused = !paused
    },
    move(i, target) {
      finish?.(false)
      active = i;
      goal = target
      return new Promise(resolve => {
        finish = resolve
      })
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      events.abort()
      finish?.(false)
      const resources = new Set()
      scene.traverse(o => {
        if (o.geometry) resources.add(o.geometry)
        if (o.isInstancedMesh) resources.add(o)
        if (o.material)
          for (const m of [].concat(o.material)) resources.add(m)
      })
      resources.forEach(resource => resource.dispose())
      pass.dispose()
      renderer.dispose()
      if (!gl.isContextLost()) renderer.forceContextLoss()
    },
  }
}
