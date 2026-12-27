import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Camera, Color, Points,
  Scene, ShaderMaterial, Vector2, WebGLRenderer,
} from 'three'

const hues = { cold:0x50baff, fever:0xff5444, stomach:0xffb644, travel:0x42ffba, overslept:0xc37aff }

// Two twisting sheets of light, made from points. A travelling crest moves
// down each sheet when the linked reason changes. No texture or video loop.
export function createCurrent(canvas) {
  const gl = canvas.getContext('webgl2', { alpha:true, antialias:false, depth:false })
  if (!gl) return
  const renderer = new WebGLRenderer({ canvas, context:gl, alpha:true })
  const scene = new Scene(), camera = new Camera()
  const geometry = new BufferGeometry()
  const samples = new Float32Array(86000 * 3)
  let seed = 1234
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  for (let i = 0; i < samples.length; i += 3) {
    samples[i] = rand()
    samples[i+1] = rand()*2-1
    samples[i+2] = rand()
  }
  geometry.setAttribute('position', new BufferAttribute(samples,3))
  const aim = new Vector2(), hue = new Color()
  const u = {
    time:{value:0}, gaze:{value:new Vector2()}, tint:{value:new Color()},
    density:{value:1}, pulse:{value:5},
  }
  const material = new ShaderMaterial({
    uniforms:u, depthWrite:false, depthTest:false, transparent:true, blending:AdditiveBlending,
    vertexShader:`
      uniform vec3 tint;
      uniform vec2 gaze;
      uniform float time, density, pulse;
      varying vec4 pigment;
      void main(){
        float t=time*.47, seed=position.z, strand=position.y;
        float layer=step(.43,seed);
        float x=fract(position.x + time*(.016+.012*layer))*2.4 - 1.2;
        float phase=x*4.3 + t + layer*2.82;
        float sweep=.32*sin(phase*.72) + .09*cos(x*6.6-t*.81);
        float radius=.18+.12*sin(phase*1.7-t*.4);
        float curl=phase*1.3 + strand*.9 + gaze.x*.65;
        float z=cos(curl);
        float dust=pow(fract(7421.*seed),18.);
        float noise=fract(seed*813.)-.5;
        float y=sweep + radius*sin(curl)+strand*.065 + noise*(.026+dust*.78);
        float spark=exp(-25.*abs(pulse - abs(x-.16)));
        y+=.07*spark*sin(curl);
        gl_Position=vec4(x+.05*gaze.x*z, y+.06*gaze.y*z-.04, 0., 1.);
        float size=pow(fract(seed*265.),16.);
        gl_PointSize=density*(1.22 + size*(2.+dust*9.) + spark*1.7);
        vec3 c=mix(vec3(.40,.25,.94),tint,smoothstep(-.85,.46,x+.46*layer));
        c+=vec3(.32,.38,.43)*pow(abs(z),9.);
        float flake=.56+.44*sin(seed*153.+time);
        pigment=vec4(c,(.08+.17*flake+.11*size+.25*spark)*(.67+layer*.33));
      }`,
    fragmentShader:`
      varying vec4 pigment;
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(pigment.rgb,pigment.a*(1.-smoothstep(.04,.49,d)));
      }`,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  scene.add(points)
  let frame, last=0, stopped=true, resize=true
  const schedule = () => { frame ??= requestAnimationFrame(draw) }
  const observer = new ResizeObserver(() => { resize=true; schedule() })
  observer.observe(canvas)
  function point(e) {
    if (!stopped) aim.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)
  }
  window.addEventListener('pointermove',point,{ passive:true })
  function draw(now) {
    frame = null
    if (!stopped) schedule()
    if (!resize && !stopped && now-last<31) return
    if (resize) {
      const w=canvas.clientWidth, h=canvas.clientHeight
      if (!w || !h) return
      const dpr = Math.min(devicePixelRatio,1.5,2000/w)
      renderer.setPixelRatio(dpr)
      renderer.setSize(w,h,false)
      u.density.value = dpr*Math.min(1.25,Math.max(.9,w/1000))
      resize=false
    }
    const dt=Math.min((now-last)*.001,.08)
    last=now
    if (!stopped) {
      u.time.value+=dt
      u.pulse.value+=dt*1.3
      u.gaze.value.lerp(aim,1-Math.exp(-dt*4))
      u.tint.value.lerp(hue,1-Math.exp(-dt*6))
    }
    renderer.render(scene,camera)
  }
  return {
    update(key, paused) {
      const color=hues[key] ?? 0x55f3de
      if (color!==hue.getHex()) u.pulse.value=paused ? 5 : 0
      hue.set(color)
      if (paused || !last) u.tint.value.copy(hue)
      stopped=paused
      schedule()
    },
    dispose() {
      window.removeEventListener('pointermove',point)
      cancelAnimationFrame(frame)
      observer.disconnect()
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
