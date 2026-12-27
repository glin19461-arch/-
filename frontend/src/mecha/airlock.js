import {
  ACESFilmicToneMapping, AdditiveBlending, DirectionalLight, HemisphereLight, MathUtils,
  PCFSoftShadowMap, PerspectiveCamera, PointLight, Scene, Sprite, SpriteMaterial, WebGLRenderer,
} from 'three'
import { advanceStroke, strokeMs } from './doorMotion'
import { lightFalloff } from './hangar'
import { assembleDoors, interlockPose } from './interlock'

// Independent of the student viewer: its WebGL context is released when the
// student changes. The lock must stay illuminated across that entire swap.
export function createAirlock(canvas,onCover) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if (!gl) return
  const renderer=new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  renderer.toneMapping=ACESFilmicToneMapping
  renderer.toneMappingExposure=.94
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=PCFSoftShadowMap
  const scene=new Scene()
  const camera=new PerspectiveCamera(44,1,1,600)
  const doors=assembleDoors(scene)
  const key=new DirectionalLight(0xf6f9ff,3.25)
  key.position.set(-51,74,67)
  key.castShadow=true
  key.shadow.mapSize.set(896,896)
  key.shadow.bias=-.00019
  key.shadow.normalBias=.065
  Object.assign(key.shadow.camera,{near:1,far:265,left:-85,right:85,top:79,bottom:-79})
  key.shadow.camera.updateProjectionMatrix()
  const rim=new DirectionalLight(0x89caff,2.3)
  rim.position.set(64,-18,29)
  const orange=new PointLight(0xff842a,700,83)
  const core=new PointLight(0x47dbff,0,66)
  scene.add(key,rim,orange,core,new HemisphereLight(0xc3dcff,0x665042,.83))
  const map=lightFalloff()
  const halo=new Sprite(new SpriteMaterial({map,color:0x50dbff,transparent:true,blending:AdditiveBlending,
    depthWrite:false,toneMapped:false}))
  scene.add(halo)

  let disposed=false,progress=0,frame=0,complete,returning=false
  let w,h,constrained=false
  function render(t) {
    progress=t
    if (w!==innerWidth || h!==innerHeight) {
      w=innerWidth
      h=innerHeight
      const budget=constrained ? 910000 : 1640000
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.4,Math.sqrt(budget/(w*h))))
      renderer.setSize(w,h,false)
      camera.aspect=w/h
      camera.updateProjectionMatrix()
    }
    const pose=interlockPose(t,returning)
    const {impact}=pose
    const phase=Math.PI*t
    const sweep=Math.sin(phase)**2
    const push=MathUtils.smootherstep(t,.51,.938)
    const distance=124/Math.min(1,camera.aspect*1.36)
    const x=16*Math.sin(phase*2)*sweep-21*push
    const target=9+push*16
    camera.position.set(x,-12*sweep+14*push,distance-17*push)
    camera.lookAt(0,0,target)
    // Apply the shock in camera space after aiming. An extra lookAt
    // would cancel most of the movement at the contact point.
    const depth=Math.hypot(x,camera.position.y,camera.position.z-target)
    const height=depth*2*Math.tan(camera.fov*Math.PI/360)
    camera.translateX(impact.x*height)
    camera.translateY(impact.y*height)
    camera.translateZ(impact.depth*depth)
    camera.rotateZ(.022*Math.sin(phase*2)*sweep+impact.roll)
    doors.set(pose,Math.max(100*camera.aspect,75))
    rim.position.set(61,40*Math.sin(t*6.2)-4,22+30*push)
    key.position.x=-61+52*push
    // Service light skims the gear faces as the dogs seat in the cam.
    orange.position.set(-29+16*Math.sin(4*t),-9+impact.twist*4,37)
    orange.intensity=700+460*Math.max(0,impact.twist)
    core.position.set(0,0,36)
    core.intensity=push*310+1200*pose.idle+950*Math.sin(pose.idle*Math.PI)
    halo.position.set(0,0,33)
    halo.material.opacity=pose.iris*.094+pose.idle*.59
    halo.scale.setScalar(13+pose.idle*22)
    // At the ends of the stroke the lift is fully outside the frustum.
    // Clear the previous view without scheduling an empty shadow pass.
    if (t<.09 && camera.aspect>=.78) renderer.clear()
    else renderer.render(scene,camera)
  }
  function resize() {
    if (!frame && progress && !disposed) render(progress)
  }
  window.addEventListener('resize',resize)
  function move(opening) {
    returning=opening
    const duration=opening?strokeMs.open:strokeMs.close
    return new Promise(resolve=>{
      let elapsed=0,previous,covered=opening
      complete=resolve
      function draw(now) {
        if (disposed || gl.isContextLost()) {
          frame=0
          resolve()
          return
        }
        // Bound the time step during shader warmup and tab switches so
        // the animation never skips straight through a mechanical phase.
        if (previous!==undefined) elapsed=advanceStroke(elapsed,now-previous,opening)
        previous=now
        const u=Math.min(1,elapsed/duration)
        const t=opening?1-u:u
        // Park the separate workshop only once the sliding shields
        // obscure the robot. Resume it just before it reappears.
        if (covered!==(t>.165)) {
          covered=t>.165
          onCover(covered)
        }
        render(t)
        if (u===1) {
          frame=0
          complete=null
          resolve()
        } else frame=requestAnimationFrame(draw)
      }
      frame=requestAnimationFrame(draw)
    })
  }
  return {
    move,
    warm(){
      if (!frame && !disposed) {
        // Render a hidden closed pose once to link material and shadow
        // programs without paying for them on the first button press.
        const started=performance.now()
        render(1)
        // Size the next pass before the doors become visible. Keep that
        // resolution steady through both strokes to avoid a mid-shot hitch.
        requestAnimationFrame(now=>{
          if (!disposed && !frame && now-started>32) {
            constrained=true
            w=0
            render(1)
            progress=0
            renderer.clear()
          }
        })
        progress=0
        renderer.clear()
      }
    },
    dispose(){
      disposed=true
      window.removeEventListener('resize',resize)
      cancelAnimationFrame(frame)
      complete?.()
      doors.dispose()
      key.shadow.dispose()
      halo.material.dispose()
      map.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
