import * as T from 'three'

// Telescoping drive. Cylinders and their end caps move as rigid pieces. The
// polished rod extends from the fixed gland to an eye on the travelling brow.
export function attachDrive(parent, brow, {group, at, rod, box, steel, bright, bronze, dark, ink, hex}) {
  const socket=group(parent)
  const slide=group(socket)
  const lo=at(592,715,5), hi=at(690,370,-3)
  const up=new T.Vector3(0,1,0), delta=new T.Vector3()
  const shaft=(owner,from,to,r,mat,shape)=>
    rod(owner,new T.Vector3(0,from,0),new T.Vector3(0,to,0),r,mat,shape)
  // Mounting clevis, barrel and wiper seals.
  shaft(socket,-17,33,27,ink)
  shaft(socket,10,18,28,bronze)
  shaft(socket,28,113,24,dark)
  shaft(socket,54,111,22,steel)
  shaft(socket,113,130,26,steel,hex)
  shaft(socket,122,133,23,ink)
  shaft(socket,131,137,20,bronze)
  shaft(socket,137,141,18,dark)
  for(let i=0;i<7;i++)shaft(socket,45+i*9,47+i*9,24.6,i===6?bronze:ink)
  for(const side of [-1,1]){
    // Allen bolts sit in the two ears, seen from the camera side.
    const x=side*21
    box(socket,x,0,0,14,57,43,dark)
    for(const [r,h,m,g] of [[8,25,steel],[5,26,ink,hex]])
      rod(socket,new T.Vector3(x,0,19),new T.Vector3(x,0,h),r,m,g)
  }
  // The upper ram rides with the brow. Radial reliefs give narrow highlights
  // across the full travel, even when the front of the barrel is in shadow.
  for(const [from,to,r,m,g] of [
    [-192,-176,20.5,ink],[-187,-182,21.8,bronze],[-177,-165,22,bright],
    [-165,-90,23,steel],[-94,-86,24,bronze],[-86,-77,23,dark,hex],
    [-77,-72,20,bright],[-73,-17,16,dark],[-20,10,26,ink],
  ])shaft(slide,from,to,r,m,g)
  for(let j=0;j<6;j++)shaft(slide,-164+j*6,-162+j*6,23.2,dark)
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6
    const x=21.7*Math.cos(a),z=21.7*Math.sin(a)
    rod(slide,new T.Vector3(x,-128,z),new T.Vector3(x,-93,z),1.53,bright)
  }
  const chrome=new T.Mesh(
    new T.CylinderGeometry(13.2,13.2,1,36),bright
  )
  socket.add(chrome)
  socket.position.copy(lo)
  function update(){
    delta.copy(hi).add(brow.position).sub(lo)
    const length=delta.length()
    socket.quaternion.setFromUnitVectors(up,delta.normalize())
    slide.position.y=length
    chrome.scale.y=length-313
    chrome.position.y=132+chrome.scale.y*.5
  }
  update()
  return update
}

// Driven inspection spindle with a serrated retaining nut and slotted radial
// bearing. The face rotates relative to the fixed mounting and outer seal.
export function attachSpindle(parent, {group, at, rod, ring, collar, ticks, steel, bright, bronze, dark, ink, hex}) {
  const housing=group(parent), wheel=group(housing)
  housing.position.copy(at(203,319,-28))
  housing.rotation.y=.35
  housing.rotation.x=-.1
  collar(housing,42,61,-3,31,ink)
  ring(housing,53,2.3,-1,steel)
  collar(wheel,19,40,6,25,dark)
  ring(wheel,37,2,8,bronze)
  ticks(wheel,38,42,5,3.7,7,12,steel)
  ticks(wheel,19,29,6,3.2,10,4,bright)
  const zero=new T.Vector3(0,0,-25)
  for(const [r,z,m,g] of [[21,6,ink],[17,9,steel],[14,12,bronze,hex],[9,14,ink,hex]]){
    rod(wheel,zero,new T.Vector3(0,0,z),r,m,g)
  }
  return angle=>{wheel.rotation.z=angle}
}

// Secondary edge rails, spindle housings and crown internals. The lower
// cheek is kept quiet so that the two identity labels remain readable.
export function detailShell(p,brow,lid,outer,trim,{plate,pin,piston,pipe,at,box,rod,steel,bronze,dark,navy,ink}){
  // Retainer on the forehead. Shim stack behind the narrow centre spine.
  plate(p,[[706,-12],[800,19],[815,91],[818,197],[777,172],[736,114]],256,navy,.18,.10,24,2)
  plate(p,[[735,8],[806,41],[811,146],[777,124],[749,81]],278,ink,.13,.05,16,1.8,dark)
  for(let i=0;i<6;i++){
    const x=750+i*4,y=30+i*16
    plate(p,[[x,y],[800,y+17],[802,y+26],[x+3,y+8]],294,i%3?steel:trim,.17,-.24,12,.8)
  }
  plate(p,[[709,-12],[734,-5],[762,110],[820,166],[807,182],[744,130]],299,trim,.097,-.08,16,1.5)
  plate(p,[[809,-8],[834,3],[833,158],[817,147]],312,steel,.31,.14,27,1.3)
  pin(p,818,46,328,5.7)
  // Under the leading rim of the outer gimbal.
  plate(p,[[119,210],[149,221],[198,252],[148,330],[115,277]],75,outer,.20,.18,35,2.4)
  plate(p,[[129,221],[159,248],[169,260],[145,292]],99,ink,.15,.12,18,1.4)
  plate(p,[[139,240],[158,252],[162,260],[149,274]],107,trim,.17,.14,14,.8)
  // Split cheek rails, copper standoffs and ribbed bellows.
  plate(p,[[7,319],[46,348],[103,471],[74,456],[17,389]],138,outer,.18,-.06,41,3)
  plate(p,[[27,306],[63,314],[74,393],[52,371]],148,trim,.27,.08,19,1.8)
  pin(p,48,337,159,6.7)
  plate(p,[[110,469],[196,488],[266,526],[380,549],[232,541],[175,514]],130,dark,.09,.31,22,1.6)
  plate(p,[[157,492],[243,515],[263,528],[181,505]],153,trim,.17,.12,15,1.2)
  plate(p,[[248,537],[367,553],[411,569],[275,555]],151,steel,.10,.05,19,1)
  // Spring-loaded locks at the inner edge of the jaw.
  for(let k=0;k<3;k++){
    const a=at(627+k*17,621,54),b=at(656+k*14,578,53)
    rod(p,a,b,6,bronze)
    for(let j=0;j<5;j++){
      const c=a.clone().lerp(b,.20*j)
      rod(p,c,c.clone().lerp(b,.11),7.6,steel)
    }
  }
  plate(p,[[598,658],[626,609],[684,590],[704,623],[685,675],[627,667]],119,dark,.13,.11,16,2)
  plate(p,[[613,654],[631,623],[671,608],[691,624],[677,662],[638,657]],132,trim,.10,.09,16,1)
  pin(p,658,637,146,14)
  // Switchgear along the jaw. Bright ribs are recessed inside a black shroud.
  plate(p,[[259,711],[428,782],[446,809],[259,744]],117,ink,.16,.11,22,1)
  for(let i=0;i<13;i++){
    const x=269+12*i,y=722+5*i
    plate(p,[[x,y],[x+7,y+3],[x+5,y+18],[x-3,y+14]],139,i%4===0?bronze:steel,.17,.2,17,.7)
  }
  plate(p,[[509,903],[672,761],[703,769],[540,958]],151,outer,.07,.22,33,2.6)
  plate(p,[[520,874],[626,774],[663,762],[624,798],[522,896]],184,trim,.15,.18,26,1.7)
  plate(p,[[551,838],[623,765],[657,742],[637,769]],197,dark,.13,.07,21,.8)
  for(let j=0;j<4;j++)pin(p,568+20*j,821-18*j,202,4)
  plate(p,[[687,789],[711,813],[702,1120],[635,1171],[656,896]],115,steel,.19,.17,34,2.6)
  for(let i=0;i<3;i++)piston(p,[678+9*i,843,108],[670+9*i,1082,92],4)
  // Paired guide slots riding with the eyelid. Oil return pipes disappear
  // behind the bridge, not on top of the illuminated eye.
  plate(lid,[[477,506],[540,495],[601,474],[584,490],[496,525]],109,dark,.15,-.14,8,1.2)
  plate(lid,[[487,511],[577,484],[559,495],[506,514]],124,trim,.15,.08,7,.65)
  for(let j=0;j<3;j++){
    const x=560+j*13,y=487-5*j
    pin(lid,x,y,126,2.8)
  }
  for(let n=0;n<2;n++){
    pipe(p,[[620+n*12,510,-20],[651+n*7,466,0],[670+n*5,410,-52],[692+n*8,337,0]],3.4,n?bronze:dark)
  }
  // Surface service channel machined along the brow, with two end clamps.
  plate(brow,[[315,66],[506,149],[562,190],[520,174],[320,86]],203,dark,.13,.09,10,1.45)
  plate(brow,[[337,81],[511,156],[524,166],[347,96]],220,trim,.15,.12,18,.75)
  for(let j=0;j<4;j++){
    const x=363+42*j,y=96+18*j
    const q=at(x,y,225)
    box(brow,q.x,q.y,q.z,6,16,8,dark,-.36)
  }
  pin(brow,326,80,220,4)
  pin(brow,535,171,223,4)
  plate(brow,[[444,155],[539,186],[601,262],[596,277],[539,210]],210,outer,.14,.16,23,2)
  plate(brow,[[505,188],[540,204],[578,252],[564,244]],232,trim,.21,.02,18,.9)
  for(let j=0;j<6;j++){
    const x=209+25*j,y=181+8*j
    const q=at(x,y,201)
    box(brow,q.x,q.y,q.z,19,3,6,dark,-.31)
  }
}
