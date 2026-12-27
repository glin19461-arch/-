import * as T from 'three'

// A generated two-stop-over key and a four-stop-over rim, plus separate
// inspection windows. Only radiance is cached. Reflected position, anisotropy,
// occlusion and exposure are evaluated at the surface as the viewpoint moves.
const environment = `
  varying vec2 uvScreen;
  float edge(float x,float a,float soft){return 1.-smoothstep(a-soft,a+soft,abs(x));}
  float window(vec2 p,vec2 halfSize,float feather){
    return edge(p.x,halfSize.x,feather)*edge(p.y,halfSize.y,feather);
  }
  vec3 lamps(vec2 p){
    vec3 blue=vec3(.41,.72,1.);
    vec3 straw=vec3(1.,.837,.416);
    vec3 white=vec3(1.,.979,.82);
    vec2 u=vec2(p.x-.31*p.y,p.y+.16*p.x);
    vec2 v=vec2(p.x+.36*p.y,p.y-.14*p.x);
    // Tall windows, black flags and strip lamps in a dark hangar.
    vec3 e=vec3(.007,.012,.023)+smoothstep(-.12,.9,p.y)*vec3(.048,.069,.084);
    float mullions=1.-.93*edge(fract((u.x+.58)*14.)-.5,.034,.009);
    float rows=1.-.8*edge(fract(u.y*3.)-.5,.014,.009);
    e+=blue*window(u+vec2(.53,-.23),vec2(.274,.455),.032)*mullions*rows*1.35;
    e+=blue*window(u+vec2(.285,-.28),vec2(.022,.51),.009)*8.1;
    e+=white*window(u+vec2(.82,-.26),vec2(.011,.43),.005)*12.;
    e+=white*window(v-vec2(.435,.3),vec2(.085,.44),.016)*4.97;
    e+=straw*window(v-vec2(.07,.27),vec2(.018,.46),.006)*11.;
    e+=straw*window(v-vec2(.20,-.11),vec2(.028,.13),.009)*3.4;
    e+=straw*window(v-vec2(.62,.07),vec2(.032,.53),.014)*6.4;
    e+=vec3(.63,.032,.046)*window(v-vec2(.8,-.18),vec2(.036,.47),.014)*2.85;
    e+=blue*window(vec2(p.x+.36,p.y-.13*p.x+.17),vec2(.29,.021),.013)*3.2;
    e+=straw*window(vec2(p.x-.39,p.y+.60*p.x+.43),vec2(.48,.018),.01)*6.6;
    // Overhead trusses and reflected safety lighting under the workbench.
    e+=vec3(.78,.88,1.)*edge(p.y-.88,.11,.009)*mix(.12,4.,edge(fract(p.x*2.8)-.5,.42,.016));
    e+=straw*edge(p.y+.85,.034,.01)*2.4;
    float s=abs(p.x);
    float ribs=edge(fract(p.y*4.1+.11*p.x)-.5,.39,.01);
    e+=mix(blue,straw,step(0.,p.x))*(edge(s-1.20,.071,.009)*6.+edge(s-1.46,.018,.009)*11.)*(.5+.5*ribs);
    e+=white*(edge(s-2.08,.23,.05)*.93+edge(s-2.42,.019,.009)*8.);
    return e;
  }
  void main(){
    vec2 p=(uvScreen-.5)*vec2(6.2831853,3.14159265);
    // Square-root encoding retains high-range glints even on RGBA8 targets.
    gl_FragColor=vec4(sqrt(lamps(p)/20.),1.);
  }`

export function reflectionProbe(renderer) {
  const stage = new T.Scene()
  const screenCam = new T.OrthographicCamera(-1,1,1,-1,0,1)
  const radiance = new T.WebGLRenderTarget(1024,512,{
    depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,
    wrapS:T.RepeatWrapping,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader:`varying vec2 uvScreen;
    void main(){uvScreen=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:environment,
  }))
  stage.add(plane)
  const previous=renderer.getRenderTarget()
  renderer.setRenderTarget(radiance)
  renderer.render(stage,screenCam)
  renderer.setRenderTarget(previous)
  plane.geometry.dispose()
  plane.material.dispose()

  return radiance
}

export function studioLights(renderer) {
  const radiance=reflectionProbe(renderer)
  const size=1536
  const depth=new T.DepthTexture(size,size,T.UnsignedIntType)
  depth.compareFunction=T.LessEqualCompare
  depth.minFilter=depth.magFilter=T.LinearFilter
  const target=new T.WebGLRenderTarget(size,size,{depthTexture:depth})
  const camera=new T.OrthographicCamera(-1110,1110,1110,-1110,80,3800)
  camera.position.set(1100,1210,1570)
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  const depthOnly=new T.MeshBasicMaterial({colorWrite:false})
  let last=-Infinity
  return {
    uniforms:{
      studioLight:{value:radiance.texture},
      keyDepth:{value:target.depthTexture},
      keyMatrix:{value:new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)},
      keyStep:{value:1/size},
    },
    // Keep the moving shadows while the large mechanical assemblies travel.
    // The independent iris leaves are recessed behind a transparent lens.
    update(scene,stamp){
      if(Math.abs(stamp-last)<.31)return
      last=stamp
      const saved=scene.overrideMaterial
      const old=renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      renderer.clear()
      scene.overrideMaterial=depthOnly
      renderer.render(scene,camera)
      scene.overrideMaterial=saved
      renderer.setRenderTarget(old)
    },
    dispose(){
      radiance.dispose()
      target.dispose()
      depthOnly.dispose()
    },
  }
}
