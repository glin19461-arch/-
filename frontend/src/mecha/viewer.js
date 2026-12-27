import {
  Scene, Group, WebGLRenderer, PerspectiveCamera, OrthographicCamera, HemisphereLight, DirectionalLight, Vector3,
  Raycaster, PMREMGenerator, PCFSoftShadowMap, ACESFilmicToneMapping, Color, Box3, MathUtils,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mechanismDriver } from './mechanism'
import { factorySurface, paintSurface } from './materials'
import catalogs from './parts.json'
import { machines } from './models'
import { serviceParts } from './studentSignals'
import { workshop, attentionAt } from './workshop'
import { mountFittings } from './fittings'
import { createArmour, machinedGeometry } from './armour'
import { bayReflection, footShadow, lensGlow } from './hangar'

const assets = new Map()
export function loadMecha(id) {
  if (!assets.has(id)) {
    assets.set(id,new GLTFLoader().loadAsync('/mecha/'+id+'.glb')
      .then(({scene})=>scene.children[0])
      .catch(error=>{assets.delete(id);throw error}))
  }
  return assets.get(id)
}

const signals = { cold:0x64bdff, fever:0xff4020, stomach:0xff9800, travel:0x46ffae, overslept:0x905aff }
function buildRig(template, reflection) {
  const {model,motion}=template.userData
  const catalog=catalogs[model]
  const joint = name=>new Vector3(...motion.pivots[name]).multiplyScalar(160/motion.height)
  const neck=joint('head'), shoulder=joint('shoulder'), elbow=joint('elbow')
  const forearm=new Set([...motion.bindings.fore,...motion.bindings.hand].map(id=>id.slice(1)))
  // Geometry and fixed accents are shared. Each view owns its paint and transforms.
  const root = template.clone(true)
  root.scale.setScalar(1)
  const parts = root.children.flatMap(group=>group.children)
  const paints = new Map()
  const armour=new Set(catalog.filter(p=>!['glass','joint','ink','light'].includes(p.key)).map(p=>p.id))
  for (const p of parts) {
    p.idCode = p.userData.id
    p.rest = p.position.clone()
    p.offset = new Vector3(...p.userData.explodeMM)
    p.traverse(mesh=>{
      if (!mesh.isMesh) return
      mesh.userData.code = p.idCode
      if (mesh.material.userData.primary !== p.idCode) return
      if (!paints.has(p.idCode)) {
        const m = mesh.material.clone()
        m.envMapIntensity = m.userData.environment
        if (reflection) m.onBeforeCompile=armour.has(p.idCode)?reflection.armour.coat:reflection.coat
        paints.set(p.idCode,{ material:m, factory:factorySurface(m) })
      }
      if(reflection && armour.has(p.idCode))mesh.geometry=machinedGeometry(mesh.geometry)
      mesh.material = paints.get(p.idCode).material
    })
  }
  if (paints.size !== catalog.length) throw Error('机体零件加载不完整')
  const fold = mechanismDriver(root.userData.mechanical,parts,[{groups:parts}])
  const pivot = new Vector3(), lower = new Vector3()
  const axisX = new Vector3(1,0,0)
  // Overlay periodic joint movements on the assembled model only. The saved
  // control value and the exploded parts' calibration remain unchanged.
  // Blend joint angles before rotating parts around their actual pivots.
  // Fast changes of preview keep the hand and elbow on the same chain.
  let heat=0
  let bendHead=0, sleepy=0, reach=0, brace=0, idle=0
  function pose(wings,explode,state,t,animate,mix,gaze,attention,wake) {
    const approach = (value,target) => MathUtils.lerp(value,target,mix)
    idle = approach(idle,animate ? (1-explode)*(state ? (reflection ? .63 : 0) : 1) : 0)
    reach = approach(reach,state==='travel' ? 1 : 0)
    brace = approach(brace,state==='stomach' ? 1 : 0)
    sleepy = approach(sleepy,state==='overslept' ? 1 : 0)
    heat=approach(heat,state==='fever'?1:0)
    const wave = (.5-.5*Math.cos(t*.91))**3 * idle
    const breathe = Math.sin(t*1.9)*idle
    const scan = reflection ? .25*Math.sin(t*.94)*idle : model==='V4-001' ? .41*Math.sin(t*.93)*idle : .08*Math.sin(t*.83)*idle
    const lift = model==='V4-004' ? wave : 0
    const nod = { fever:.2, cold:.12, stomach:.23, overslept:.39-.27*wake, travel:-.09 }[state] ?? 0
    bendHead = approach(bendHead,nod)
    for (const p of parts) {
      p.position.copy(p.rest).addScaledVector(p.offset,explode)
      p.quaternion.identity()
      const group = p.idCode[0]
      if(heat>.001 && serviceParts[model].vents.includes(p.idCode)){
        p.rotation.y=Math.sign(p.rest.x || 1)*heat*(.25+.09*Math.sin(t*4))
        p.position.z+=heat*2.6
      }
      if (group === 'A') {
        p.rotation.set(bendHead+.045*breathe+.1*lift,scan+(gaze+.28*attention)*(1-sleepy),-.17*sleepy-.04*wave)
        p.position.sub(neck).applyQuaternion(p.quaternion).add(neck)
      } else if (group === 'E' || group === 'F') {
        const side = group==='E' ? 1 : -1
        pivot.copy(shoulder)
        pivot.x *= side
        const greet = (side===-1 ? lift : 0)+.52*Math.max(0,attention*side)*(1-brace)
        p.rotation.x = -.66*brace-.37*reach-.09*wave-.15*greet
        p.rotation.z = side * (-.54*brace+.58*reach+.033*breathe+.11*wave+.62*greet)
        if (forearm.has(p.idCode.slice(1))) {
          const bend = -1.32*greet - (model==='V4-001' ? .48 : .13)*wave
          lower.copy(elbow)
          lower.x *= side
          p.position.sub(lower).applyAxisAngle(axisX,bend).add(lower)
          p.position.sub(pivot).applyQuaternion(p.quaternion).add(pivot)
          p.rotateX(bend)
        } else p.position.sub(pivot).applyQuaternion(p.quaternion).add(pivot)
      }
    }
    if (model==='V4-002') fold([wings+(100-wings)*.56*wave,wings+(100-wings)*wave])
    else fold([wings*(1-wave*(model==='V4-003'?.32:.18))])
  }
  function repaint(avatar,state,selected) {
    for (const part of catalog) {
      const { material:m, factory } = paints.get(part.id)
      const [color,finish] = avatar.parts[part.id] || [part.color,'factory']
      m.emissive.set(0)
      paintSurface(m,factory,color,finish)
      // Protect manually selected finishes, rubber joints and optical parts.
      if (reflection && finish==='factory' && !factory.emits && !['glass','joint','ink'].includes(part.key)) {
        m.metalness=Math.max(m.metalness,part.key==='white' ? .745 : .81)
        m.roughness=Math.min(m.roughness,.205)
        m.envMapIntensity=1.44
      }
      if (reflection && factory.emits) {
        m.emissiveIntensity=1.5
        if (part.key==='light' && !avatar.parts[part.id]) {
          m.color.set('#008bff')
          m.emissive.set('#00bfff')
        }
      }
      if (part.id === selected) m.emissive.add(new Color(0x1681aa))
      if (signals[state] && (part.key==='light' || (state==='stomach' && part.id===serviceParts[model].stomach))) {
        m.emissive.set(signals[state])
        m.color.set(signals[state])
      }
    }
  }
  return { root, parts, pose, repaint, dispose(){ paints.forEach(p=>p.material.dispose()) } }
}

export function createViewer(canvas,template,onSelect,student=null) {
  const studio = !!onSelect && !student
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:true})
  if (!gl) return null
  const model=template.userData.model
  const spec=machines[model]
  const hangar = canvas.closest(student?'.bay-stage':'.hangar')
  const reflection = hangar ? bayReflection() : null
  const renderer = new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  if(reflection)reflection.armour=createArmour(renderer,reflection.phase)
  const rig = buildRig(template,reflection)
  const density=Math.min(student ? 1.15 : hangar ? 1.4 : 2,Math.max(studio || hangar ? 1 : 1.4,devicePixelRatio))
  renderer.setPixelRatio(density)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = .9
  renderer.shadowMap.enabled = studio || !!hangar
  renderer.shadowMap.type = PCFSoftShadowMap
  if (studio || hangar) rig.root.traverse(node=>{
    if (node.isMesh) node.castShadow=node.receiveShadow=true
  })
  const scene = new Scene()
  const camera = hangar ? new PerspectiveCamera(28,1,1,2800) : new OrthographicCamera(-160,160,100,-100,1,2500)
  const body = new Group()
  body.add(rig.root)
  const center = new Box3().setFromObject(rig.root,true).getCenter(new Vector3())
  const releaseFittings=hangar && mountFittings(rig,model,reflection.coat)
  const eyes=hangar && lensGlow(rig.root,catalogs[model].filter(p=>p.key==='light' && p.id.startsWith('A')).map(p=>p.id))
  rig.root.position.copy(center).negate()
  const shadow=hangar && footShadow()
  if (shadow) body.add(shadow)
  scene.add(body,new HemisphereLight('#eef6ff','#b4a9ed',hangar ? .52 : .84))
  let env
  rig.root.updateMatrixWorld(true)
  const bay=hangar && workshop(scene,rig,model,reflection,!!student)
  if (!reflection) {
    const room = new RoomEnvironment()
    const generator = new PMREMGenerator(renderer)
    env = generator.fromScene(room,.04)
    room.dispose()
    generator.dispose()
    scene.environment = env.texture
    scene.environmentIntensity = .4
  }
  function light(x,y,z,color,power) {
    const l = new DirectionalLight(color,power)
    l.position.set(x,y,z)
    scene.add(l)
    return l
  }
  const key=light(-3,5,4,'#fff3eb',2.36)
  if (studio || hangar) {
    key.position.multiplyScalar(90)
    key.castShadow = true
    const size=hangar && !student ? 1536 : 1024
    key.shadow.mapSize.set(size,size)
    key.shadow.normalBias=.36
    key.shadow.bias=-.00024
    const x=hangar ? 228 : 168, y=hangar ? 202 : 168
    Object.assign(key.shadow.camera,{left:-x,right:x,top:y,bottom:-y,near:200,far:1000})
    key.shadow.camera.updateProjectionMatrix()
  }
  light(4,2,4,'#c1d7ff',.97)
  light(2,3,-4,'#60deff',4.1)
  light(-3,1,-3,hangar ? '#ffac69' : '#9877ff',hangar ? 5.6 : 2.9)
  const strip=hangar && light(4,1,-1,'#badbff',3.9)
  let tourTime=0, orbit=0, editing=0, history=0, zoom=1, review=0, actionStart=0
  camera.position.set(studio ? 300 : 0,studio ? 142 : 88,780)
  camera.lookAt(0,0,0)
  const controls = studio ? new OrbitControls(camera,canvas) : null
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let paused=hangar ? false : reduced.matches, elapsed=0
  let dirty=true, frame, last=0, goal=0, yaw=0, wings=100, spread=0, deployed=0
  let state='', avatar, down, w=0, h=0
  const application = canvas.closest('.scene-studio')
  let slowFrames=0, lowPower=false
  const redraw=()=>{ dirty=true }
  const resize = new ResizeObserver(redraw)
  resize.observe(canvas)
  canvas.addEventListener('webglcontextrestored',redraw)
  const events = new AbortController()
  let gaze=0, focus=0
  let eye=0,eyeGoal=0
  if (hangar) {
    hangar.addEventListener('pointermove',e=>{
      if (!paused && !e.buttons) eyeGoal=(e.clientX/innerWidth-.5)*2
    },{signal:events.signal})
    hangar.addEventListener('pointerleave',()=>{eyeGoal=0},{signal:events.signal})
  }
  if (application) {
    const desktop=matchMedia('(min-width: 1024px)')
    application.addEventListener('pointermove',e=>{
      if (!desktop.matches || paused || reduced.matches || e.pointerType==='touch') return
      const box=canvas.getBoundingClientRect()
      focus=MathUtils.clamp((e.clientX-box.left)/box.width-.5,-.7,.7)*.34
    },{signal:events.signal})
    const resetGaze=()=>{ focus=0 }
    application.addEventListener('pointerleave',resetGaze,{signal:events.signal})
    desktop.addEventListener('change',resetGaze,{signal:events.signal})
  }
  if (studio) {
    controls.enablePan=false
    controls.enableDamping=!reduced.matches
    controls.dampingFactor=.14
    controls.minZoom=.56
    controls.maxZoom=3.5
    controls.addEventListener('change',redraw)
  }
  if (onSelect) {
    const ray=new Raycaster()
    const listen=(name,fn)=>canvas.addEventListener(name,fn,{signal:events.signal})
    listen('pointerdown',e=>{down=e.button===0 && e.isPrimary ? [e.clientX,e.clientY] : null})
    listen('pointercancel',()=>{down=null})
    listen('pointermove',e=>{
      if (down && Math.hypot(e.clientX-down[0],e.clientY-down[1])>5) down=null
    })
    listen('pointerup',e=>{
      if (!down || Math.hypot(e.clientX-down[0],e.clientY-down[1])>5) return
      down=null
      const box=canvas.getBoundingClientRect()
      ray.setFromCamera({x:(e.clientX-box.left)/box.width*2-1,y:1-(e.clientY-box.top)/box.height*2},camera)
      // Lens halos, soft shadows and optical sprites are visual only.
      const hit=ray.intersectObject(body,true).find(({object})=>object.isMesh && object.userData.code)
      const part=rig.parts.find(p=>p.idCode===hit?.object.userData.code)
      if (part) {
        // Classify the sloping cheek guards in rest space, even during a nod.
        const restY=part.worldToLocal(hit.point).y+part.rest.y-center.y
        onSelect(part.idCode,restY)
      }
    })
  }
  // Let the driver link material programs without freezing the crossing.
  let compiling=null
  function render(now) {
    frame=requestAnimationFrame(render)
    if (compiling || !avatar || document.hidden || (application && document.querySelector('.star-dialog[open]'))) return
    controls?.update()
    if (!dirty && (paused || now-last<(hangar && !lowPower ? 15 : 32))) return
    if (dirty) {
      if (!canvas.clientWidth || !canvas.clientHeight) return
      if (w!==canvas.clientWidth || h!==canvas.clientHeight) {
        w=canvas.clientWidth
        h=canvas.clientHeight
        renderer.setSize(w,h,false)
      }
      dirty=false
    }
    // Ignore loading, background and stationary reduced-motion frames.
    if (!lowPower && !reduced.matches && last && now-last < 1000) {
      slowFrames = now-last>75 ? slowFrames+1 : Math.max(0,slowFrames-1)
      if (slowFrames>=8) {
        lowPower=true
        renderer.shadowMap.enabled=false
        renderer.setPixelRatio(Math.min(1,density*.78))
      }
    }
    const dt=Math.min(.1,(now-last)/1000)
    last=now
    const alpha=paused || (!hangar && reduced.matches) ? 1 : 1-Math.exp(-10*dt)
    if (!paused) {
      elapsed+=dt
      gaze+=(focus-gaze)*(1-Math.exp(-5*dt))
    }
    const t=elapsed
    yaw+=(goal-yaw)*alpha
    spread+=(deployed-spread)*alpha
    const age=t-actionStart
    const pulse=(age%6.4)-3
    const wake=state==='overslept' ? Math.exp(-pulse*pulse*4) : 0
    const launch=100-42*Math.sin(Math.PI*Math.min(age,1.1)/1.1)**2
    const target = state==='overslept' ? 0 : state==='travel' ? launch : avatar.wings
    wings+=(target-wings)*alpha
    const attention=hangar && !student?.editing && state!=='travel' && state!=='overslept' ? attentionAt(t)*MathUtils.smoothstep(Math.cos(body.rotation.y),.48,.91) : 0
    rig.pose(wings,spread,state,t,!studio && !student?.editing,studio || !canvas.dataset.ready ? 1 : alpha,gaze,attention,wake)
    const height=Math.max(MathUtils.lerp(studio?214:191,spec.spread[1],spread),
      MathUtils.lerp(spec.width+(studio?32:0),spec.spread[0],spread)*h/w)
    key.castShadow=(studio || !!hangar) && !lowPower && spread<.05
    if (hangar) {
      let full=Math.max(259,Math.max(340,spec.width/.83)*h/w)
      if(student){
        const ease=paused || !canvas.dataset.ready ? 1 : 1-Math.exp(-5*dt)
        editing+=(Number(student.editing)-editing)*ease
        history+=(Number(student.records)-history)*ease
        review+=(Number(student.review)-review)*ease
        zoom+=(student.zoom-zoom)*ease
        const normal=Math.max(259,Math.max(280,spec.width)*h/(w*(student.room+.12)))
        // The largest exploded model spans 745 mm. Fit the articulated rig
        // to the turntable, so boots cannot sink through it or cross the far plane.
        const scale=160/MathUtils.lerp(160,spec.spread[1]*.88,spread)
        rig.root.scale.setScalar(scale)
        rig.root.position.copy(center).multiplyScalar(-scale)
        rig.root.position.y+=spread*2
        full=normal*(1+.075*editing+.05*history+.05*review)
        camera.zoom=zoom
        camera.setViewOffset(w,h,Math.round(w*student.shift),0,w,h)
      }
      const distance=full/(2*Math.tan(camera.fov*Math.PI/360))
      const targetY=student ? -6*editing : .213*full-80
      camera.aspect=w/h
      if (!paused) eye+=(eyeGoal-eye)*(1-Math.exp(-3*dt))
      const swing=26*Math.sin(t*.38)+eye*38
      camera.position.set(swing+editing*65-history*40,targetY+distance*(student ? .154+editing*.09 : .175)+7*Math.sin(t*.65),distance)
      camera.lookAt(0,targetY,0)
      if (!paused) {
        // Ease out of the automatic orbit when the operator takes control.
        // A full revolution has exactly the same orientation as the front.
        const touring=hangar.classList.contains('cinematic')
        tourTime=touring ? tourTime+dt : 0
        const path=(tourTime%15)/15
        const turn=Math.PI*2*(path-Math.sin(2*Math.PI*path)/(2*Math.PI))
        const delta=(touring ? turn : 0)-orbit
        orbit+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-4.5*dt))
      }
      eyes.update(t,state==='overslept' ? .35+.35*Math.sin(t*1.9)+.8*wake:1)
      reflection.phase.value=.045*Math.sin(t*.67)
      strip.position.set(5*Math.cos(t*.87),2,3*Math.sin(t*.87))
      strip.intensity=2.8+.8*Math.sin(t*1.54)
    } else {
      camera.top=height/2
      camera.bottom=-height/2
      camera.right=height*w/h/2
      camera.left=-camera.right
    }
    camera.updateProjectionMatrix()
    body.rotation.y=yaw + gaze*.54 + .022*Math.sin(t*.91)
    if (hangar) {
      body.rotation.y+=orbit+.16*Math.sin(t*.86)
      const extent=2*camera.position.z*Math.tan(camera.fov*Math.PI/360)*camera.aspect
      bay.update(t,extent,body.rotation.y,attention,state,editing,student?.ticket,wake)
      if(student){
        const dim=state==='overslept' ? .48+.09*Math.sin(t*1.9) : 1
        key.intensity+=(2.36*dim-key.intensity)*alpha
        strip.intensity*=dim
      }
    } else {
      const hover=!studio && model==='V4-002' && !state
      body.position.y=(hover ? 5 : 1.8)*Math.sin(t*1.44)
      body.rotation.z=hover ? .048*Math.sin(t*1.45) : 0
    }
    renderer.render(scene,camera)
    if (!canvas.dataset.ready) {
      canvas.dataset.ready='true'
      canvas.dataset.model=model
    }
  }
  frame=requestAnimationFrame(render)
  return {
    set(next,sceneKey,selected,explode=0) {
      const first=!avatar
      if (first) wings=next.wings
      avatar=next
      if(state!==sceneKey)actionStart=elapsed
      state=sceneKey
      deployed=explode
      rig.repaint(avatar,state,selected)
      if (first && hangar && gl.getExtension('KHR_parallel_shader_compile')) {
        compiling=renderer.compileAsync(scene,camera)
          .catch(()=>{ /* the next draw retries material initialization */ })
          .finally(()=>{compiling=null; redraw()})
      }
      redraw()
    },
    // Project the painted, posed unit without creating another WebGL context.
    project(target){
      if(!student || !canvas.dataset.ready || gl.isContextLost())return false
      const ctx=target.getContext('2d')
      if(!ctx)return false
      const background=scene.background
      const angle=body.rotation.y
      const portrait=new PerspectiveCamera(28,w/h,1,2800)
      portrait.position.set(0,28,395)
      portrait.lookAt(0,0,0)
      try {
        scene.background=null
        bay.world.visible=false
        shadow.visible=false
        body.rotation.y=-.28
        renderer.render(scene,portrait)
        target.width=640
        target.height=Math.round(640*h/w)
        ctx.drawImage(canvas,0,0,target.width,target.height)
        return true
      }finally{
        body.rotation.y=angle
        scene.background=background
        bay.world.visible=true
        shadow.visible=true
        renderer.render(scene,camera)
      }
    },
    redraw,
    pause(value){
      if (paused===!!value) return
      paused=!!value
      last=performance.now()
      redraw()
    },
    turn(value){goal=value;redraw()},
    reset(){controls?.reset();redraw()},
    zoom(factor){
      camera.zoom=MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom)
      camera.updateProjectionMatrix()
      redraw()
    },
    async dispose(){
      cancelAnimationFrame(frame)
      events.abort()
      resize.disconnect()
      canvas.removeEventListener('webglcontextrestored',redraw)
      controls?.dispose()
      // A quick switch may retire a prewarmed student before Three
      // finishes polling the linked programs. Keep the materials and
      // WebGL context alive until that poll has finished.
      if (compiling) await compiling
      rig.dispose()
      key.shadow.dispose()
      shadow?.geometry.dispose()
      shadow?.material.dispose()
      eyes?.dispose()
      bay?.dispose()
      if(reflection){releaseFittings();reflection.armour.dispose()}
      env?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
