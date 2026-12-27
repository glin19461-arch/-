// One ray per pixel. A moving cylindrical shell, a nearer family of dust
// trails and the aperture are evaluated in the same perspective coordinates.
const fragment = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float t;
out vec4 pixel;
float hash(vec2 p) {
  vec3 h=fract(p.xyx*vec3(.1031,.11369,.13787));
  h+=dot(h,h.yzx+19.19);
  return fract((h.x+h.y)*h.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float cloud(vec2 p) {
  float n=0.;
  for(int i=0;i<5;i++){
    n+=noise(p)*(.53*exp2(-float(i)));
    p=mat2(1.86,-.89,.89,1.86)*p+12.83;
  }
  return n;
}
vec3 dust(float a,float z,float count,float speed) {
  float f=a*.159155*count;
  float id=floor(f);
  float h=hash(vec2(id,count));
  float s=fract(.38*z+speed*(.4+h)+h*89.);
  float w=abs(fract(f)-.1-h*.8);
  float line=exp(-w*w*175.)*smoothstep(.0,.09,s)*(1.-smoothstep(.09,.42,s));
  return mix(vec3(.24,.68,1.3),vec3(1.8,.64,.22),step(.77,h))*line*h*h;
}
void main() {
  vec2 p=(gl_FragCoord.xy-.5*size)/size.y;
  float farEdge=length(.5*size/size.y)+.18;
  float enter=smoothstep(.145,.415,t);
  float exitTime=clamp((t-.545)/.39,0.,1.);
  float inner=farEdge*exitTime*exitTime;
  float outer=enter*farEdge;
  float shift=sin(3.14159*clamp((t-.18)*1.6,0.,1.));
  vec2 curve=vec2(cos(t*12.),sin(t*10.))*.088*shift;
  p-=curve/(1.+5.*dot(p,p));
  float r=length(p);
  float d=min(outer-r,r-inner);
  float alpha=smoothstep(-.036,.007,outer-r)*smoothstep(-.024,.008,r-inner+.036*(1.-smoothstep(.545,.63,t)));
  if(alpha<.001 || t<.145){pixel=vec4(0.);return;}
  // Moving towards the far end increases the distance sampled along the
  // wall at each pixel. Rotate the flow slowly around the principal ray.
  float ride=14.*t*t;
  float z=.72/(.046+r);
  float angle=atan(p.y,p.x);
  float theta=angle+.56*sin(1.65*z+t*3.)+.26*z+ride*.42;
  vec2 radial=vec2(cos(theta),sin(theta));
  vec2 uv=radial*(3.5+.83*z)+vec2(.88,.48)*(z+ride);
  float wisps=cloud(uv);
  float wave=cloud(uv*2.15+wisps*3.7);
  float filament=.011/(.012+abs(wave-.46));
  float hot=pow(clamp((wave-.12)*1.6,0.,1.),3.);
  vec3 tint=mix(vec3(.27,.13,1.05),vec3(.06,.77,1.35),smoothstep(.15,.78,wisps));
  vec3 col=vec3(.002,.007,.026)+tint*(hot*.75+filament*.22)*(.34+wisps)*1.35;
  // Concentric folds compress in the distance. The crest is much brighter
  // than its halo and tears apart as the traveller overtakes it.
  float crest=abs(fract((z+ride)*.73+.19*wisps+.056*wave)-.5);
  col+=tint*(.004/(.008+crest))*pow(wisps*1.72,3.);
  col+=vec3(.62,.82,1.)*pow(hot,4.);
  col+=dust(angle+.125*z+.13*ride,z,276.,ride*.6)*1.36
      +dust(angle-.062*z+.06*ride,z,523.,ride*.9);
  float horizon=r-.087-.009*wisps;
  col*=smoothstep(.045,.103,r);
  col+=vec3(.44,.74,1.)*(.012/(.003+abs(horizon)))*smoothstep(.055,.09,r);
  float rim=abs((inner>.001 ? d : outer-r)+.016*wave);
  col+=vec3(.46,.75,1.)*(.016/(.003+rim))*smoothstep(.0,.06,outer);
  col+=vec3(.64,.91,1.)*exp(-17.*abs(p.y))*.32*shift;
  col*=1.-.42*smoothstep(.52,1.,r);
  pixel=vec4(1.-exp(-col),alpha);
}`

export function createTunnel(canvas) {
  if (!window.WebGL2RenderingContext) return
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,depth:false})
  if (!gl) return
  const program=gl.createProgram()
  function attach(type,code) {
    const shader=gl.createShader(type)
    gl.shaderSource(shader,code)
    gl.compileShader(shader)
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER,`#version 300 es
    void main() {
      vec2 p=vec2(gl_VertexID==1 ? 3. : -1.,gl_VertexID==2 ? 3. : -1.);
      gl_Position=vec4(p,0.,1.);
    }`)
  attach(gl.FRAGMENT_SHADER,fragment)
  gl.linkProgram(program)
  const dispose=()=>{
    gl.deleteProgram(program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    console.warn('Tunnel shader unavailable',gl.getProgramInfoLog(program))
    dispose()
    return
  }
  const size=gl.getUniformLocation(program,'size')
  const time=gl.getUniformLocation(program,'t')
  gl.useProgram(program)
  return {
    dispose,
    draw(progress) {
      const scale=Math.min(1,1500/innerWidth,960/innerHeight)
      const width=Math.round(innerWidth*scale), height=Math.round(innerHeight*scale)
      if (canvas.width!==width || canvas.height!==height) {
        canvas.width=width
        canvas.height=height
        gl.viewport(0,0,width,height)
      }
      gl.uniform2f(size,width,height)
      gl.uniform1f(time,progress)
      gl.drawArrays(gl.TRIANGLES,0,3)
    },
  }
}
