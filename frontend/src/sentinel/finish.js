import * as T from 'three'

// Four tileable channels used by the shader as material parameters only.
// R = blast grain, G = brushed striations, B = gouge depth, A = pitting.
export function finishField() {
  const size = 512, mask=size-1, data = new Uint8Array(size*size*4)
  let state = 1203049
  function random(){
    state = (Math.imul(state,1664525) + 1013904223)>>>0
    return state/4294967296
  }
  function index(x,y){
    return (((y & mask)*size)+(x & mask))*4
  }
  for (let y=0;y<size;y++){
    const bands=Array.from({length:32},()=>random())
    for(let x=0;x<size;x++){
      const u=x/16, i=u|0, a=u-i
      const offset=index(x,y)
      data[offset]=255*random()
      data[offset+1]=255*(bands[i]*(1-a)+bands[(i+1)%32]*a)
    }
  }
  function trace(x,y,a,len,width,strength){
    const dx=Math.cos(a),dy=Math.sin(a)
    const steps=Math.ceil(len*1.4)
    for(let n=0;n<steps;n++){
      const t=n/steps
      x+=dx*.72
      y+=dy*.72
      const scale=Math.sin(Math.PI*t)**.35
      const cut=(.64+.36*random())*strength*scale
      for(let k=-width;k<=width;k++){
        const q=index(Math.floor(x-k*dy),Math.floor(y+k*dx))+2
        data[q]=Math.max(data[q],cut*(1-Math.abs(k)/(width+.46)))
      }
    }
  }
  for(let i=0;i<150;i++){
    const x=random()*size,y=random()*size
    const heading=(i%3===0 ? Math.PI*random():.13*(random()-.5))
    const length=5+93*random()**3
    const count=1+Math.floor(random()**2*6)
    for(let j=0;j<count;j++){
      const power=255*(.43+.57*random())
      trace(x+random()*15,y+random()*9,heading+random()*.05,
        length*(.5+random()),j===0 && i%5===0?1:0,power)
    }
  }
  for(let i=0;i<270;i++){
    const x=random()*size,y=random()*size
    const r=1+random()**3*8
    for(let j=0;j<r*r*1.6;j++){
      const u=(random()-.5)*r,v=(random()-.5)*r
      const k=index(Math.floor(x+u), Math.floor(y+v))+3
      data[k]=Math.max(data[k],255*random()*(1-Math.hypot(u,v)/r))
    }
  }
  const texture=new T.DataTexture(data,size,size)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}
