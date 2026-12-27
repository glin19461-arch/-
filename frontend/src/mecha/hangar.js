import { Mesh, PlaneGeometry, ShaderMaterial, AdditiveBlending, Box3, CanvasTexture, Sprite, SpriteMaterial, Vector3 } from 'three'

// Analytic reflections of the overhead rails and service lamps.
export function bayReflection() {
  const phase = {value:0}
  function coat(shader) {
    shader.uniforms.bayPhase=phase
    shader.fragmentShader = 'uniform float bayPhase;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 axis=reflect(vec3(0.,0.,-1.),normal);
        vec2 polar=vec2(.5+atan(axis.x,axis.z)*.15915+bayPhase, .5+asin(clamp(axis.y,-1.,1.))*.3183);
        vec3 room=vec3(.042,.061,.1)*(.51+.49*axis.y);
        room+=vec3(.41,.152,.035)*pow(max(0.,dot(axis,normalize(vec3(-.84,.12,-.43)))),18.);
        room+=vec3(.32,.55,.84)*pow(max(0.,dot(axis,normalize(vec3(.68,.57,-.55)))),22.);
        float edge=pow(1.-abs(normal.z),3.);
        float rail=pow(.5+.5*cos((polar.x+.12*axis.y)*31.42),60.);
        float skylight=smoothstep(.38,.45,axis.y)*(1.-smoothstep(.51,.59,axis.y));
        vec3 gleam=vec3(1.55,1.9,2.55)*skylight+vec3(1.2,1.6,2.6)*rail;
        vec3 coat=mix(vec3(.07),diffuseColor.rgb,metalness);
        outgoingLight+=((room*2.4+gleam)*(coat+vec3(.055))+
          edge*vec3(.32,.5,.73))*(1.-roughness);
        #include <opaque_fragment>
      `)
  }
  // Light the machine bay with narrow pools of light. World-space
  // attenuation keeps the panels in shadow as the camera moves.
  const platformScale={value:1}
  function fixtures(shader) {
    coat(shader)
    shader.uniforms.platformScale=platformScale
    shader.fragmentShader='uniform float platformScale;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 pos=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      float floorMix=1.-smoothstep(-82.,-74.,pos.y);
      float zone=smoothstep(-144.,-22.,pos.z)*(1.-smoothstep(195.,315.,abs(pos.x)));
      float radius=length(pos.xz)/platformScale;
      float pool=.025+.53*exp(-radius*.012);
      outgoingLight*=mix(.084+.57*zone,pool,floorMix);
      float ring=exp(-.14*abs(radius-119.));
      float border=exp(-.105*abs(radius-145.));
      float streak=exp(-abs(abs(pos.x)-88.)*.075)*exp(-abs(pos.z+64.)*.016);
      outgoingLight+=floorMix*(vec3(.02,.29,.51)*ring+vec3(.52,.143,.026)*border+vec3(.24,.44,.64)*streak);
      #include <opaque_fragment>
    `)
  }
  return {coat,phase,fixtures,platformScale}
}

// Reuse the same glow falloff for helmet optics and inspection lamps.
export function lightFalloff() {
  const source=document.createElement('canvas')
  source.width=source.height=128
  const ctx=source.getContext('2d')
  const halo=ctx.createRadialGradient(64,64,0,64,64,64)
  halo.addColorStop(0,'#fff')
  halo.addColorStop(.25,'#ffffff8a')
  halo.addColorStop(.53,'#ffffff2b')
  halo.addColorStop(1,'#ffffff00')
  ctx.fillStyle=halo
  ctx.fillRect(0,0,128,128)
  return new CanvasTexture(source)
}

// Mount a small camera-facing glow on each movable lens. Depth testing
// hides it behind the helmet when the user rotates to the rear.
export function lensGlow(root, ids) {
  const map=lightFalloff()
  const lights=[]
  const meshes=[]
  root.traverse(node=>{
    if (node.isMesh && ids.includes(node.material.userData.primary)) meshes.push(node)
  })
  for (const lens of meshes) {
    const box=new Box3().setFromObject(lens)
    const mid=box.getCenter(new Vector3())
    const width=box.max.x-box.min.x
    // Two models combine both lenses in one mesh.
    for (const dx of width>17 ? [-width*.28,width*.28] : [0]) {
      const material=new SpriteMaterial({map, blending:AdditiveBlending, transparent:true,
        depthWrite:false, toneMapped:false})
      const sprite=new Sprite(material)
      const anchor=new Vector3(mid.x+dx,mid.y,box.max.z+3.8)
      sprite.position.copy(lens.worldToLocal(anchor))
      const scale=lens.getWorldScale(new Vector3())
      sprite.scale.set(29/scale.x,21/scale.y,1)
      lens.add(sprite)
      lights.push({material,lens})
    }
  }
  return {
    update(t,brightness=1) {
      for (const {material,lens} of lights) {
        material.color.copy(lens.material.emissive)
        material.opacity=brightness*(.66+.11*Math.sin(t*3.1))
      }
    },
    dispose() {
      for (const light of lights) light.material.dispose()
      map.dispose()
    },
  }
}

// Soft pool of occlusion and two tighter contact patches underneath the
// soles. The plane rotates in world space with the turntable.
export function footShadow() {
  const shadow=new Mesh(new PlaneGeometry(226,170), new ShaderMaterial({
    depthWrite:false,transparent:true,
    vertexShader:`
      varying vec2 coords;
      void main(){
        coords=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coords;
      void main(){
        vec2 q=coords/vec2(55.,42.);
        vec2 boot=vec2(abs(coords.x)-24.,coords.y+10.)/vec2(19.,33.);
        float shade=.58*exp(-dot(q,q))+.73*exp(-dot(boot,boot));
        gl_FragColor=vec4(.005,.009,.014,min(.93,shade));
      }`,
  }))
  shadow.rotation.x=-Math.PI/2
  shadow.position.y=-80
  return shadow
}
