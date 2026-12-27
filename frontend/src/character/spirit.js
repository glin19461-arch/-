import {
  DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { finishes } from './catalog'

let source
// The GPU geometries are immutable. Each open viewer owns its pivots and dyes.
export function loadPilot() {
  source ??= new GLTFLoader().loadAsync('/orbit-pilot.glb')
    .then(gltf => gltf.scene)
    .catch(error => { source = null; throw error })
  return source
}

const outfits = ['cape', 'hoodie', 'sailor']
const charms = ['star', 'moon', 'flower']
const effects = {
  cold: ['scarf', 'sniffle', 'Blush', 'Ache'],
  fever: ['fever', 'Blush', 'Blink', 'Ache'],
  stomach: ['bottle', 'Blink', 'Ache'],
  overslept: ['pillow', 'sleepCap', 'Blink', 'Shy'],
  travel: ['Grin'],
}
const expressions = { smile: ['Smile'], cheer: ['Grin'], shy: ['Blush', 'Shy'] }
const toggles = new Set([...outfits, ...charms, ...Object.values(effects).flat(), 'Smile', 'train'])

function buildRig(template) {
  const character = template.clone()
  const nodes = {}
  const clothing = new Map()
  character.traverse(obj => {
    nodes[obj.name] = obj
    if (!obj.isMesh) return
    const name = obj.material.name
    if (!clothing.has(name)) {
      const m = obj.material.clone()
      // These pieces receive studio lights in the browser without a reflected HDR sky.
      m.metalness *= .42
      m.roughness = Math.max(m.roughness, .39)
      clothing.set(name, m)
    }
    obj.material = clothing.get(name)
  })
  const { Orbit, Head, Body, Halo, Eyes, Blink, Arm1, Arm3, Elbow1, Elbow3 } = nodes
  let state, eyesOpen, hugging
  function dress(avatar, scene) {
    state = scene
    const face = effects[state] || expressions[avatar.expression]
    nodes.Worried.visible = ['cold', 'fever', 'stomach', 'overslept'].includes(state) || (!state && avatar.expression === 'shy')
    nodes.Brows.visible = !nodes.Worried.visible
    hugging = state === 'stomach' || state === 'overslept'
    eyesOpen = !face.includes('Blink') && !face.includes('Grin')
    for (const name of toggles) {
      nodes[name].visible = name === avatar.charm || name === avatar.outfit || face.includes(name)
    }
    for (const [name, hex] of Object.entries(finishes[avatar.palette])) {
      clothing.get(name).color.set(hex)
    }
  }
  function pose(t, yaw) {
    const sleepy = state === 'overslept'
    const fever = state === 'fever'
    const shiver = state === 'cold' ? .02 * Math.sin(t * 26) : 0
    const breath = Math.sin(t * 2.15)
    const idle = Math.sin(t * .97)
    const shut = eyesOpen && t % 4.35 > 4.2
    Eyes.visible = eyesOpen && !shut
    Blink.visible = shut || sleepy || fever || state === 'stomach'
    Orbit.rotation.y = yaw - .115 + idle * .058
    Body.position.y = 1.68 + .016 * breath
    Body.rotation.set((state === 'stomach' ? .14 : 0) + .011 * breath,
      hugging ? 0 : -.137, shiver * .66 - .019)
    Head.rotation.set((sleepy ? .163 : fever ? .09 : 0) + .021 * breath,
      .117 - .044 * idle, (sleepy ? .19 : fever ? -.116 : .047) + .029 * Math.sin(t * 1.35) + shiver)
    Halo.rotation.z = -.043 + .089 * Math.sin(t * .82)
    nodes.Mantle1.rotation.x = -.024 + .054 * Math.sin(t * 1.5)
    nodes.Mantle3.rotation.x = -.038 + .064 * Math.sin(t * 1.5 + 1.18)
    if (hugging) {
      for (const sign of [-1, 1]) {
        const arm = sign === 1 ? Arm3 : Arm1
        const forearm = sign === 1 ? Elbow3 : Elbow1
        arm.rotation.set(-.42, 0, sign * .039)
        forearm.rotation.set(-1.11, -sign * .86, -sign * .19, 'YXZ')
      }
    } else {
      Arm1.rotation.set(.16 + shiver, 0, -.11)
      Elbow1.rotation.set(-.71 + breath*.026, 0, .58, 'XYZ')
      Arm3.rotation.set(-.043 + shiver, 0, state === 'travel' ? .28 : .111 + breath*.041)
      Elbow3.rotation.set(-.111 - breath*.036, 0, state === 'travel' ? .24 : -.01, 'XYZ')
    }
  }
  return {
    character, dress, pose,
    dispose() { for (const m of clothing.values()) m.dispose() },
  }
}

export function createViewer(canvas, template) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!gl) return null
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(2, Math.max(1.5, devicePixelRatio)))
  const world = new Scene()
  const camera = new OrthographicCamera(-2.36, 2.36, 2.92, -2.92, .1, 40)
  camera.position.set(0, 3.44, 13)
  camera.lookAt(0, 2.595, 0)
  const rig = buildRig(template)
  world.add(rig.character, new HemisphereLight('#f0f2ff', '#debbdf', 1.26))
  function light(x, y, z, color, power) {
    const l = new DirectionalLight(color, power)
    l.position.set(x, y, z)
    world.add(l)
  }
  light(-3, 5, 5, '#fff1e2', 1.87)
  light(4, 1, 3, '#cfddff', .85)
  light(-3, 2, -4, '#6ad9ff', 3.94)
  light(3, 3, -4, '#cc8aff', 4.25)
  let frame, last = 0, yaw = 0, aim = 0, dirty = true
  const system = window.matchMedia('(prefers-reduced-motion: reduce)')
  let reduced = system.matches, paused=false, time=0
  try {
    const mode = localStorage.getItem('leave-note.orbit-motion')
    if (mode) reduced = mode === 'reduced'
  } catch { /* The system preference also works in private windows. */ }
  const resize = new ResizeObserver(() => { dirty = true })
  resize.observe(canvas)
  function render(now) {
    frame = requestAnimationFrame(render)
    if (document.hidden || (!dirty && (paused || reduced || now - last < 24))) return
    if (dirty) {
      if (!canvas.clientWidth) return
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
      dirty = false
    }
    const dt = Math.min((now - last) / 1000, .12)
    last = now
    yaw += (aim - yaw) * (reduced ? 1 : 1 - Math.exp(-11 * dt))
    if (!paused) time+=dt
    rig.pose(reduced ? 0 : time, yaw)
    renderer.render(world, camera)
  }
  frame = requestAnimationFrame(render)
  return {
    set(avatar, state) { rig.dress(avatar, state); dirty = true },
    pause(value) { paused=!!value; if (!paused) reduced=false; dirty=true },
    turn(value) { aim = value; if (reduced) dirty = true },
    dispose() {
      cancelAnimationFrame(frame)
      resize.disconnect()
      rig.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
