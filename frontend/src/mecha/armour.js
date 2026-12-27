import { BufferAttribute, Vector3 } from 'three'
import { reflectionProbe } from '../sentinel/studio'
import { finishField } from '../sentinel/finish'

const cache = new WeakMap()

// Use the angle between neighbouring faces, not triangle wireframes. Seam
// vertices in the GLB can have different paint normals at the same position.
export function machinedGeometry(source){
  if(cache.has(source)) return cache.get(source)
  const geometry=source.index ? source.toNonIndexed() : source.clone()
  const pos=geometry.getAttribute('position')
  const ids=new Map(), edges=new Map(), faces=[]
  const edgeData=new Float32Array(pos.count*3).fill(1024)
  const points=[new Vector3(),new Vector3(),new Vector3()]
  const normal=new Vector3(), other=new Vector3()
  const keys=[0,0,0]
  function identify(v){
    const key=[v.x,v.y,v.z].map(x=>Math.round(x*1000)).join(',')
    if(!ids.has(key))ids.set(key,ids.size)
    return ids.get(key)
  }
  // The three components are signed distances to the three opposing edges.
  // A shared edge is only used when it is actually a crease.
  for(let i=0;i<pos.count;i+=3){
    for(let j=0;j<3;j++){
      points[j].fromBufferAttribute(pos,i+j)
      keys[j]=identify(points[j])
    }
    normal.subVectors(points[1],points[0]).cross(other.subVectors(points[2],points[0]))
    const area=normal.length()
    if(area<1e-6)continue
    faces[i/3]=normal.clone().normalize()
    for(let j=0;j<3;j++){
      const a=(j+1)%3,b=(j+2)%3
      const key=Math.min(keys[a],keys[b])*pos.count+Math.max(keys[a],keys[b])
      const edge={i,j,h:area/points[a].distanceTo(points[b])}
      const previous=edges.get(key)
      if(!previous)edges.set(key,edge)
      else{
        if(faces[previous.i/3].dot(faces[i/3])<.89){
          expose(previous)
          expose(edge)
        }
        edges.delete(key)
      }
    }
  }
  for(const boundary of edges.values())expose(boundary)
  function expose({i,j,h}){
    for(let v=0;v<3;v++)edgeData[(i+v)*3+j]=j===v?h:0
  }
  geometry.setAttribute('machinedEdge',new BufferAttribute(edgeData,3))
  cache.set(source,geometry)
  return geometry
}

export function createArmour(renderer,phase) {
  const probe=reflectionProbe(renderer),field=finishField()
  function coat(shader){
    shader.uniforms.inspectionLight={value:probe.texture}
    shader.uniforms.finishField={value:field}
    shader.uniforms.railPhase=phase
    const varyings='varying vec3 bevelDistance, finishPt;\n'
    shader.vertexShader='attribute vec3 machinedEdge;\n'+varyings+shader.vertexShader.replace(
      '#include <begin_vertex>',`
      #include <begin_vertex>
      bevelDistance=machinedEdge;
      finishPt=position;
    `)
    shader.fragmentShader=varyings+`
      uniform sampler2D inspectionLight,finishField;
      uniform float railPhase;
    `+shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec2 uvTrace=(finishPt.xy+finishPt.z*vec2(.45,.76))*.061;
        vec4 grain=texture2D(finishField,uvTrace);
        vec4 patchWear=texture2D(finishField,uvTrace*.19);
        float nearEdge=min(bevelDistance.x,min(bevelDistance.y,bevelDistance.z));
        float exposed=1.-smoothstep(.0,.44,nearEdge);
        float scratch=grain.b*.57+patchWear.b*.45;
        float chipped=smoothstep(.54,.96,.7*exposed+scratch+grain.a*.5+.78*(patchWear.r-.5));
        float coatWeight=smoothstep(.05,.63,metalnessFactor);
        float damage=coatWeight*(chipped*.91+scratch*.46);
        normal=normalize(normal+vec3(.32*(grain.r-.5),grain.g-.5,0.)*.023*coatWeight);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.41,.35),damage);
        float dull=.13*scratch+.044*(grain.r-.5)+.13*grain.a+.076*(patchWear.g-.5);
        roughnessFactor=clamp(roughnessFactor+dull*coatWeight,.08,1.);
      `)
      .replace('#include <opaque_fragment>',`
        vec3 ray=reflect(-normalize(vViewPosition),normal);
        vec3 dir=(vec4(ray,0.)*viewMatrix).xyz;
        vec2 coord=vec2(atan(dir.x,dir.z)*.15915494+railPhase, asin(clamp(dir.y,-1.,1.))*.31830989)+.5;
        float mip=clamp(.4+roughnessFactor*10.,.5,6.);
        vec3 panels=textureLod(inspectionLight,coord,mip).rgb;
        vec3 reflection=panels*panels*18.;
        float rim=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
        vec3 foil=mix(vec3(.055),diffuseColor.rgb,metalnessFactor);
        float metallic=metalnessFactor*.96+.16;
        float bar=smoothstep(.46,.48,coord.y)*(1.-smoothstep(.51,.54,coord.y));
        float cold=1.-smoothstep(-.75,.81,dir.x);
        vec3 rimLight=mix(vec3(1.,.47,.19),vec3(.35,.64,1.),cold);
        reflection+=rimLight*(1.72*bar+.32*rim)*metallic;
        outgoingLight*=1.-.094*coatWeight;
        reflection*=mix(vec3(1.,.85,.76),vec3(.78,.91,1.11),cold);
        outgoingLight+=(reflection*(foil+.042+rim*.35)*metallic+
          foil*vec3(.21,.32,.54)*(.28+.72*abs(dir.y))+
          vec3(.37,.65,1.)*(rim+damage*.43))*(1.-roughnessFactor);
        #include <opaque_fragment>
      `)
  }
  return {coat,dispose(){probe.dispose();field.dispose()}}
}
