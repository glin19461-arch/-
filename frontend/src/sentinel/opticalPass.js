import { studioLights } from './studio'
import { finishField } from './finish'
import * as T from 'three'

// Render armour, leaves and gears first. The two convex lenses refract that
// image and compare against its depth buffer where a brow obscures the lens.
export function opticalPass(renderer, light) {
  const studio=studioLights(renderer)
  const finish=finishField()
  studio.uniforms.surfaceWear={value:finish}
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    samples: Math.min(renderer.capabilities.maxSamples, 2),
  })
  const uniforms = {
    field: {
      value: target.texture
    },
    surface: {
      value: target.depthTexture
    },
    dims: {
      value: new T.Vector2()
    },
    light,
    phase: {
      value: 0
    },
    dive: {
      value: 0
    },
  }
  const screen = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const screenQuad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 uvScreen;
    void main(){uvScreen=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    varying vec2 uvScreen;
    uniform sampler2D field,surface;
    uniform vec2 dims,light;
    uniform float phase,dive;
    float viewDepth(vec2 uv){
      float z=texture2D(surface,uv).r;
      return 30000./(6000.-5995.*z);
    }
    void main(){
      vec2 uv=uvScreen,px=1./dims;
      vec3 base=texture2D(field,uv).rgb;
      vec3 bleed=vec3(0.);
      float depth=viewDepth(uv);
      float obscured=0.;
      // Contact shadows from nearby edges. Fade distant occluders so the
      // recessed lens and raised eyelids don't paint halos around each other.
      float scale=clamp(2200./depth,.7,2.6)*dims.y/940.;
      for(int i=0;i<10;i++){
        float a=2.4*float(i);
        float radius=1.9+float(i)*1.42;
        vec2 offset=vec2(cos(a),sin(a))*px;
        vec2 sampleUV=uv+offset*radius*scale;
        float dz=depth-viewDepth(sampleUV);
        obscured+=smoothstep(.52,1.78,dz/radius)*(1.-smoothstep(44.,206.,dz));
        vec3 glow=texture2D(field,sampleUV).rgb;
        bleed+=glow*smoothstep(.56,1.,max(glow.r,max(glow.g,glow.b)));
      }
      base*=clamp(1.-.092*obscured,.44,1.);
      vec2 q=uv-vec2(.008+.027*light.x,.785+.014*light.y+.006*sin(phase*.49));
      q.x*=dims.x/dims.y;
      float r=length(q);
      float flare=exp(-abs(q.y)*177.)*.51+exp(-abs(q.y)*35.)*.22;
      vec3 air=vec3(.1,.25,.55)*exp(-r*3.38)+vec3(.23,.38,.73)*exp(-r*6.7);
      air+=vec3(.2,.44,.88)*flare*exp(-abs(q.x)*1.59);
      air+=vec3(.98,1.,.44)*exp(-r*14.);
      air+=vec3(.95,.99,.63)*exp(-abs(q.y)*128.-abs(q.x)*7.);
      float corners=1.-.56*dot(uv-.5,uv-.5);
      float anamorphic=exp(-abs(q.y)*33.)*exp(-abs(q.x)*1.8);
      vec3 c=base*corners+bleed*.052;
      c+=air*(1.-dive)*(.81-.23*base.b);
      c+=vec3(.065,.122,.254)*anamorphic*(1.-dive);
      c+=vec3(.008,.012,.024)*(1.-base);
      c=clamp(c,vec3(0.),vec3(1.15));
      c+=(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*.013;
      gl_FragColor=vec4(c,1.);
    }`,
  }))
  screen.add(screenQuad)

  function lensMaterial(hue) {
    return new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        ...uniforms,
        studioLight: studio.uniforms.studioLight,
        hue: {
          value: hue
        }
      },
      vertexShader: `
      varying vec3 n,v,local;
      varying vec2 lampOffset;
      void main(){
        local=position;n=normalMatrix*normal;
        lampOffset=.00045*(modelMatrix*vec4(position,1.)).xy;
        vec4 p=modelViewMatrix*vec4(position,1.);
        v=-p.xyz; gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `
      varying vec3 n,v,local;
      varying vec2 lampOffset;
      uniform vec3 hue;
      uniform vec2 dims,light;
      uniform float dive;
      uniform sampler2D field,surface,studioLight;
      void main(){
        vec2 uv=gl_FragCoord.xy/dims;
        if(gl_FragCoord.z>texture2D(surface,uv).r+.00000015)discard;
        vec3 normal=normalize(n),view=normalize(v);
        vec2 distortion=(refract(-view,normal,1./1.49)+view).xy;
        vec2 duv=distortion*vec2(dims.y/dims.x,1.)*.028;
        vec2 sampleAt=uv+duv;
        if(texture2D(surface,sampleAt).r<gl_FragCoord.z-.000004)sampleAt=uv;
        vec3 c=texture2D(field,sampleAt).rgb;
        c.r=mix(c.r,texture2D(field,sampleAt-duv*.16).r,.52);
        c.b=mix(c.b,texture2D(field,sampleAt+duv*.16).b,.52);
        vec2 xy=local.xy+light*.076;
        float r=length(local.xy);
        float fres=pow(1.-clamp(dot(view,normal),0.,1.),2.);
        // Both optical domes see the same lights as the helmet. Reflections
        // slide across the curved glass independently of the iris behind it.
        vec3 ray=(vec4(reflect(-view,normal),0.)*viewMatrix).xyz;
        vec2 angle=vec2(atan(ray.x,ray.z),asin(clamp(ray.y,-.999,.999)));
        angle+=vec2(.16,.11)*light+lampOffset;
        vec2 probeUV=.5+angle*vec2(.15915494,.31830989);
        float lod=clamp(log2(118.*length(fwidth(ray))+.01),1.2,5.);
        vec3 roof=textureLod(studioLight,probeUV,lod).rgb;
        float rim=length(xy-vec2(.05,.04))-.912;
        float span=max(.003,fwidth(rim));
        float ring=1.-smoothstep(.001,.005+span,abs(rim));
        float caustic=smoothstep(.77,.95,r)*max(0.,-local.y);
        vec3 glass=vec3(.175,.19,.47)*(.13+.4*pow(r,3.));
        glass+=hue*(.12*pow(r,4.)+.61*caustic+.41*fres+.17*ring);
        glass+=(roof*roof*.47+roof*.085)*(.71+fres)*(.28+.72*smoothstep(-.35,.52,local.y));
        gl_FragColor=vec4(c+glass*(1.-dive),1.);
      }`,
    })
  }
  renderer.autoClear = false
  return {
    lensMaterial,studio,
    resize() {
      const size = renderer.getDrawingBufferSize(uniforms.dims.value)
      target.setSize(size.x, size.y)
    },
    draw(scene, cam, time, flight, shadowStamp) {
      studio.update(scene,shadowStamp)
      uniforms.phase.value = time
      uniforms.dive.value = T.MathUtils.smoothstep(flight, .28, .7)
      renderer.setRenderTarget(target)
      renderer.clear()
      cam.layers.set(0)
      renderer.render(scene, cam)
      renderer.setRenderTarget(null)
      renderer.clear()
      renderer.render(screen, camera)
      if (flight < .74) {
        cam.layers.set(1)
        renderer.render(scene, cam)
        cam.layers.set(0)
      }
    },
    dispose() {
      screenQuad.geometry.dispose()
      screenQuad.material.dispose()
      target.dispose()
      studio.dispose()
      finish.dispose()
    },
  }
}
