import * as T from 'three'

const vertexShader = `
attribute vec4 forge, edgeA, edgeB, extentA, extentB;
uniform mat4 keyMatrix;
varying vec3 worldPt, normalV, eyeV;
varying vec4 stock, bounds0, bounds1, depthKey, segment0, segment1;
varying vec2 cutUV;
void main(){
  vec4 local=vec4(position,1.);
  vec3 norm=normal;
  #ifdef USE_INSTANCING
    local=instanceMatrix*local;
    mat3 axes=mat3(instanceMatrix);
    norm=axes*(norm/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2])));
  #endif
  vec4 world=modelMatrix*local;
  worldPt=world.xyz;
  depthKey=keyMatrix*world;
  normalV=normalMatrix*norm;
  eyeV=-(viewMatrix*world).xyz;
  bounds0=edgeA;
  bounds1=edgeB;
  segment0=extentA;
  segment1=extentB;
  stock=forge;
  float a=forge.z;
  mat2 axesUV=mat2(cos(a),-sin(a),sin(a),cos(a));
  cutUV=axesUV*(local.xy+local.z*vec2(.31,.52))+forge.w*vec2(253.,317.);
  gl_Position=projectionMatrix*viewMatrix*world;
}`

const fragmentShader = `
uniform vec3 tint;
uniform float rough,polish;
uniform vec2 light,brightness;
uniform sampler2D studioLight, surfaceWear;
uniform highp sampler2DShadow keyDepth;
uniform float keyStep;
varying vec3 worldPt, normalV, eyeV;
varying vec4 stock, bounds0, bounds1, depthKey, segment0, segment1;
varying vec2 cutUV;

float keyVisibility(float tilt){
  vec3 uv=depthKey.xyz*.5+.5;
  uv.z-=.00043+.00136*tilt;
  vec2 stepUV=vec2(1.28,.49)*keyStep;
  vec3 a=vec3(stepUV,0.), b=vec3(-stepUV.y,stepUV.x,0.);
  float sampleSum=texture(keyDepth,uv+a)+texture(keyDepth,uv-a)
      +texture(keyDepth,uv+b)+texture(keyDepth,uv-b);
  return mix(.35,1.,.25*sampleSum);
}
vec3 envAt(vec2 uv,float mip){
  vec3 t=textureLod(studioLight,uv,mip).rgb;
  return t*t*20.;
}
vec3 reflection(vec3 ray,float width,vec2 axis){
  vec2 p=vec2(atan(ray.x,ray.z),asin(clamp(ray.y,-.999,.999)));
  // Parallax of nearby light modifiers relative to the curved armour.
  p += .00045*worldPt.xy + vec2(.16,.11)*light;
  vec2 uv=.5+p*vec2(.15915494,.31830989);
  float level=clamp(.12+width*10.,.22,5.6);
  vec2 span=axis*vec2(.012,.024)*width;
  vec3 studio=.56*envAt(uv,level)+.22*(envAt(uv-span,level+.75)+envAt(uv+span,level+.75));
  return studio;
}
float least(vec4 d){
  return min(min(d.x,d.y),min(d.z,d.w));
}
void main(){
  vec3 normal=normalize(normalV),v=normalize(eyeV);
  float panel=step(.5,stock.w);
  float facing=abs(normal.z);
  vec2 grainAxis=vec2(cos(stock.z),sin(stock.z));
  vec2 uv=cutUV/274.;
  vec4 fine=texture2D(surfaceWear,uv);
  vec4 cloud=texture2D(surfaceWear,uv*.094+vec2(.24,.51));
  vec4 grain=texture2D(surfaceWear,uv*.018+stock.w*.28);
  vec2 diagonal=mat2(.58,-.815,.815,.58)*uv;
  vec4 crossing=texture2D(surfaceWear,diagonal*.517+.27);
  float grainR=fine.r-.5, brush=fine.g-.5;
  float cut=max(fine.b,crossing.b*.85);
  vec4 d0=abs(bounds0)+max(abs(segment0)-1.,vec4(0.))*64.;
  vec4 d1=abs(bounds1)+max(abs(segment1)-1.,vec4(0.))*64.;
  float d=least(min(d0,d1));
  float footprint=clamp(.48*fwidth(d),.44,4.);
  float edge=panel*(1.-smoothstep(.1,4.2,d));
  float lip=panel*(1.-smoothstep(.81-footprint,.81+footprint,d));
  float soil=clamp((cloud.r-.5)*1.5+(grain.r-.5)*1.56,0.,1.);
  float pits=fine.a+crossing.a;
  float scoring=smoothstep(.09,.54,cut);
  float flake=smoothstep(.69,.97,edge*.55+lip*.09+(cloud.r-.5)*1.55+grainR*.47+pits+cut*.44);
  float exposed=clamp(.32*scoring+flake+.09*lip,0.,1.);
  float bump=brush*.012+grainR*.009+(cloud.r-.5)*.014+cut*.032;
  vec2 grad=vec2(dFdx(cut),dFdy(cut));
  vec2 hammered=vec2(grain.r-.5,grain.g-.5)*.021;
  // The shell is stamped slightly proud of its machined perimeter.
  vec2 curvature=vec2(sign(worldPt.x)*-1.,1.)*stock.xy*.113*panel;
  vec2 ripple=vec2(-grainAxis.y,grainAxis.x)*bump+grad*.087;
  vec3 n=normalize(normal+vec3(curvature+hammered+ripple,0.));
  vec3 ray=(vec4(reflect(-v,n),0.)*viewMatrix).xyz;
  float nv=clamp(dot(n,v),0.,1.);
  float F=pow(1.-nv,4.);
  float right=smoothstep(-390.,340.,worldPt.x);
  float key=keyVisibility(1.-facing);
  float occlude=smoothstep(-230.,184.,worldPt.z);
  float ao=mix(.25,1.,occlude);
  float isRed=step(.205,tint.r-tint.g);
  // Fine bevels can span several directions in a single pixel. Broaden the
  // reflected strip where the cone of visible normals fans out.
  vec3 spread=fwidth(normal);
  float variance=min(.068,.42*dot(spread,spread)+.023*dot(grad,grad));
  float sheen=clamp(rough + .085*soil + .12*pits + .086*scoring - .095*exposed + .055*brush, .055,.58);
  sheen=sqrt(sheen*sheen+variance);
  vec3 metal=mix(tint,vec3(.39,.366,.309),exposed*.86);
  vec3 f0=mix(metal*1.39,vec3(.97,.96,.93),exposed*.57);
  f0=mix(f0,vec3(1.),F);
  vec3 env=reflection(ray,sheen,grainAxis);
  vec3 keyColor=mix(vec3(.52,.74,1.),vec3(1.,.863,.59),right);
  float lit=mix(.36,1.10,key)*(.57+.46*right);
  float diffuse=.39+.74*max(0.,dot(n,normalize(vec3(.57,.78,.56))));
  vec3 reflected=env*(f0+.054+.024*isRed)*keyColor*polish*lit;
  vec3 coat=env*.064*isRed*(.57+F);
  vec3 base=metal*diffuse*mix(.53,1.,key)*(.84+.27*right);
  vec2 q=vec2(abs(worldPt.x)-364.,worldPt.y-109.);
  vec3 blink=worldPt.x<0.?vec3(.094,.49,1.)*brightness.x:vec3(1.,.377,.076)*brightness.y;
  float nearEye=exp(-length(q)*.008);
  vec3 eye=blink*nearEye*(.12+.64*max(0.,-dot(n.xy,normalize(q+.01)*vec2(sign(worldPt.x),1.))));
  float depth=mix(.66,1.,smoothstep(-110.,100.,worldPt.z));
  vec3 glints=vec3(.54,.52,.43)*F*polish+vec3(.125,.35,.57)*max(0.,-n.x)*.13;
  vec3 c=ao*(base+reflected+coat+glints)+eye*polish*depth;
  c*=1.-.13*soil-.08*pits+.068*brush+.056*grainR;
  c+=vec3(.125,.14,.155)*exposed*(.43+env*.44);
  c+=vec3(.12,.008,.024)*smoothstep(300.,700.,worldPt.x)*F;
  // Retain colour in the highlight roll-off before the optical pass.
  c=max(c,vec3(0.));
  vec3 shoulder=c/(.95+c*.44);
  gl_FragColor=vec4(mix(shoulder,.69+.38*(1.-exp(-max(c-.90,0.)*1.22)),smoothstep(.72,1.10,c)),1.);
}`

export function alloyFactory(light,brightness,studio){
  return (rgb,rough=.24,polish=.66)=>{
    const material=new T.ShaderMaterial({
      uniforms:{
        ...studio.uniforms,
        tint:{value:new T.Vector3(...rgb)},rough:{value:rough},polish:{value:polish},
        light,brightness,
      },
      vertexShader,fragmentShader,
    })
    // Turned parts don't have stamped edges. Give their unused attributes
    // stable values, including when instanced meshes and plates interleave.
    Object.assign(material.defaultAttributeValues,{
      forge:[0,0,0,0],edgeA:[4096,4096,4096,4096],edgeB:[4096,4096,4096,4096],
      extentA:[0,0,0,0],extentB:[0,0,0,0],
    })
    return material
  }
}
