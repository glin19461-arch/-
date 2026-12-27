import { MathUtils } from 'three'
import { drive, impactAt, stops } from './doorMotion'
import { doorParts, paint } from './doorParts'

const pi=Math.PI, half=pi/2
const {carbon,rubber,iron,plate,nickel,chrome,brass,safety,ice,blue,amber,white}=paint
const teeth=48, pinionTeeth=12
const sides=[-1,1]

export function interlockPose(time,opening=false) {
  const {lift,slide,mesh,seat}=stops
  const run=(a,b)=>MathUtils.smootherstep(time,a,b)
  const stroke=(a,b)=>drive(time,a,b,opening)
  const impact=impactAt(time,opening)
  // Compression is one-sided: the seals absorb travel, then recover.
  // Do not replay a collision backwards when lifting off a stop.
  const recoil=event=>{
    const u=(time-event)/.059
    return opening || u<=0 || u>=1 ? 0 : .29*Math.sin(pi*u)**2
  }
  // First take up the clearance, then pull the cam to its detent.
  // Pinions always follow the same angular displacement at a 4:1 ratio.
  const turn=.047*run(mesh-.026,mesh+.009)+.953*stroke(mesh+.009,seat)
  const angle=turn*pi*.375+.016*impact.compression
  return {
    vertical:69*(1-stroke(0,lift))+recoil(lift),
    horizontal:1-stroke(.264,slide), bump:recoil(slide),
    bolt:10*stroke(.665,.773), angle, pinion:-angle*teeth/pinionTeeth,
    catch:run(.738,seat)*2.72, seat:stroke(.818,seat)*1.65+.24*impact.compression,
    iris:run(.752,.905)*5.21, idle:run(.851,.936), impact,
  }
}

function blastShield(kit,root,side) {
  const carriage=kit.group(root,'lift')
  if (side<0) carriage.rotation.z=pi
  const leaf=kit.group(carriage,'blast shield')
  const p=kit.link(leaf)
  // The shell, a recessed cross rail and the bolted edge of the inner door.
  p.bar(carbon,0,42,-4,530,84.06,6)
  // Overlapping tongue behind the seam prevents a flash of the old bay
  // when the two heavy plates rebound by a few millimetres.
  if (side>0) p.bar(rubber,0,0,-3.6,530,1.75,2.1)
  p.bar(rubber,0,5,-.1,530,10,2)
  p.bar(nickel,0,1.4,1.05,530,1.1,.94)
  p.bar(amber,0,.57,1.18,530,.28,.4)
  p.bar(plate,0,8.45,1,530,1.35,1.3)
  for(let i=-9;i<=9;i++) {
    const x=i*26
    p.plate(iron,x,36.7,-.12,25.6,54,2.1,2.3)
    p.plate(plate,x,29,1.28,23,37,1.6,3.2)
    p.plate(carbon,x,27.9,2.02,18.5,27,1.3,2)
    for(let j=0;j<8;j++) {
      p.bar(j===6 ? brass : iron,x,18+j*2.7,2.95,14.2,2.1,1.18,0,.38)
    }
    p.bar(amber,x,13.12,2.26,8,.38,.45)
    for(const f of sides) {
      p.bolt(x+f*10,13.5,2.15,.45)
      p.bolt(x+f*10,40.5,2.16,.45)
    }
    p.plate(iron,x,4.9,.9,25.5,4.78,.98,.74)
    for (let k=-2;k<=2;k++) p.bar(safety,x+4.7*k,4.9,1.47,2.38,4.53,.31,-.46)
    p.bolt(x-11.6,4.9,1.57)
    p.bolt(x+11.6,4.9,1.57)
  }
  for(const x of [-63,-26,26,63]) {
    // The cylinders are fixed to the lintel. Their rods retract into
    // the sleeves as the sliding crosshead rises, without scaling the rod.
    const fixed=kit.link(carriage)
    fixed.rod(rubber,x,59,5.2,2.68,44)
    fixed.rod(iron,x,48,5.2,2.9,20)
    fixed.rod(safety,x,39.2,5.2,3.15,1.3)
    fixed.rod(nickel,x,37.4,5.2,2.7,1.45)
    p.plate(rubber,x,31,2.4,9.8,44,1.3,1)
    p.rod(chrome,x,34,5.2,1.6,44)
    p.rod(brass,x,16.6,5.2,2.1,5)
    p.plate(iron,x,12.8,5,9,5.8,5.2,1.15)
    p.disk(rubber,x,12.8,7.7,2.15,.8)
    p.bolt(x,12.8,8.16,1.26)
    for(const s of sides) p.rod(nickel,x+s*3.96,33,4.1,.48,40)
  }
  return pose=>{
    carriage.visible=(pose.horizontal>0 || pose.bump>0) && pose.vertical<63
    carriage.position.y=side*Math.max(0,pose.vertical-16)
    leaf.position.y=pose.vertical-Math.abs(carriage.position.y)
  }
}

function armour(kit,leaf) {
  const p=kit.link(leaf)
  p.bar(rubber,127,0,13,254.16,152,7)
  p.bar(carbon,127.48,0,16.74,254,136,1.1)
  // Two shoulders frame a recessed drive train along the horizontal axis.
  for(const s of sides) {
    const y=v=>s*v
    p.plate(iron,41.8,y(36.6),17.7,79,51,1.7,7.8)
    p.plate(plate,46,y(37.7),18.88,72,48,2.2,7)
    p.plate(carbon,46.5,y(38),20.1,63,43,1.7,5)
    p.plate(iron,42,y(37.8),21.5,53,39,1.7,4.8)
    p.plate(plate,40.5,y(38.2),22.44,48,36,1.1,3.3)
    p.plate(rubber,39,y(26.4),23,29,7.6,.95,1.4)
    for(let j=0;j<12;j++) p.bar(j<3?brass:iron,27+j*2.2,y(26.4),23.69,1.65,5.9,1.4,s*.24,.07)
    for(const x of [23,54]) for (const k of [21.7,31.4]) p.bolt(x,y(k),23,.39)
    p.bar(rubber,42,y(34.4),23,42,.27,.22)
    p.bar(nickel,42,y(34.85),23,42,.26,.23)
    p.bar(safety,36,y(19.32),22.42,28,.5,.38)
    for(let k=0;k<4;k++) p.bar(safety,53.5+k*1.8,y(19.32),22.42,.95,.7,.44,.25)
    p.plate(rubber,6.25,y(37.6),19.2,11,37,4,2.2)
    p.plate(plate,6.25,y(38),21.6,8.8,36,1.4,1.1)
    p.plate(carbon,6.25,y(36.8),22.4,6.4,29,1.6,.89)
    for(const x of [4.83,7.67]) {
      p.rod(nickel,x,y(38),23.03,.68,33)
      p.rod(ice,x,y(36),23.46,.36,10)
    }
    p.bar(ice,.64,y(38),20,.23,34,1.1)
    p.rod(brass,13.82,y(37.6),20.2,.7,34)
    p.rod(chrome,12.3,y(37.6),20.2,.42,34)
    // Parallel return lines with insulation clamps and cylinder caps.
    for(let k=0;k<4;k++) {
      const yy=y(3.7+1.82*k)
      p.rod(k===1 ? brass : nickel,69,yy,18.25,.72,96,half)
      for(const x of [32,42,53,72]) p.rod(iron,x,yy,18.25,.89,1.8,half)
    }
    for(const x of [26,44,68]) {
      p.plate(iron,x,y(10.1),20.6,10.7,3.6,2.6,.8)
      p.plate(rubber,x,y(10.1),22.1,7.85,1.85,1,.46)
      p.bar(amber,x,y(10.1),22.79,6.64,.56,.29)
    }
    for(let k=0;k<5;k++) {
      const x=79+k*23
      p.plate(iron,x,y(31),19,21,39,4,3)
      p.plate(carbon,x,y(31),21,18,34,1.8,2)
      for (let j=0;j<7;j++) p.bar(plate,x,y(20+3.3*j),22.5,15,2.5,1,s*.11,.4)
    }
  }
  p.arc(rubber,0,20.6,18.9,4.6)
  p.arc(iron,19.72,20.62,21.39,.69)
  p.arc(nickel,19.24,19.86,21.47,.84)
  p.arc(blue,18.99,19.22,21.56,.54)
  p.arc(carbon,0,18.97,21.2,1)
  p.arc(iron,0,9.75,23.3,3.5)
  p.arc(nickel,8.85,9.53,25.5,1.6)
  p.arc(ice,8.4,8.8,25.5,1.2)
  p.arc(rubber,0,8.3,25.35,2)
  for(let i=-8;i<=8;i++) {
    const a=i*pi/18
    p.bar(i%3?iron:brass,7*Math.cos(a),7*Math.sin(a),26.6,1.9,.65,1.2,a+.36)
  }
  p.arc(chrome,5.34,6.09,27,1.9)
  p.arc(blue,4.7,5.26,27.4,1.3)
  p.dome(0x10739e,26.6,4.8,2.65)
  p.arc(ice,2.52,2.78,29.1,.36)
  p.dome(white,29.12,1.85,.75)
}

function rotaryLock(kit,leaf) {
  const disk=kit.group(leaf,'split cam')
  const ring=kit.link(disk)
  ring.arc(iron,10,17.22,23.42,3.35)
  ring.arc(carbon,11,16.89,25.1,.92)
  ring.arc(nickel,10.1,10.92,25.62,1.25)
  ring.arc(brass,16.32,17.18,25.44,.96)
  for (let i=0;i<teeth/2;i++) {
    const a=(i+.5)*2*pi/teeth-half
    ring.plate(nickel,17.9*Math.cos(a),17.9*Math.sin(a),23.4,2.05,1.06,2.67,.22,a)
    ring.arc(i%3 ? plate : safety,11.68,15.97,25.86,.89,.112,a)
    if(i%3) ring.bolt(14.8*Math.cos(a),14.8*Math.sin(a),26.42,.34)
    else ring.arc(white,12.12,13.94,26.38,.29,.072,a)
  }
  // Bearing blocks connect the pinions to the drive housings. Leave a
  // clearance under the wheel teeth for the moving cam.
  const bearings=kit.link(leaf)
  bearings.plate(iron,27.9,0,20.05,12.45,11.5,3.05,2)
  bearings.disk(rubber,22.5,0,21.46,5.8,.67)
  bearings.disk(chrome,22.5,0,21.82,2.65,.63)
  bearings.rod(iron,51,0,19.9,2.42,36,half)
  bearings.rod(brass,42,0,19.9,2.67,5,half)
  bearings.plate(iron,70,0,20.4,6.65,14,5.9,1.55)
  bearings.plate(carbon,70,0,23.48,4.24,11.52,1.16,1.24)
  for(const y of [-3.62,3.62]) bearings.bolt(70,y,24.2,.64)
  for(const x of [31.7,36,49,62]) {
    bearings.rod(nickel,x,0,19.9,2.79,1.39,half)
    bearings.rod(blue,x+.93,0,19.9,2.48,.39,half)
  }
  for(const s of sides) bearings.bolt(30.73,4*s,21.77,.52)
  const drive=kit.group(leaf,'pinion',22.5)
  const gear=kit.link(drive)
  gear.disk(plate,0,0,23.6,3.49,3.2)
  gear.disk(rubber,0,0,25.4,3.1,.61)
  gear.disk(brass,0,0,25.96,2.5,1.4)
  gear.bolt(0,0,26.72,1.24)
  for(let j=0;j<pinionTeeth;j++) {
    const a=2*pi*j/pinionTeeth
    gear.plate(chrome,4.23*Math.cos(a),4.23*Math.sin(a),23.56,1.94,1,2.73,.22,a)
  }
  const jaws=[],shutters=[]
  for(const angle of [-pi/3,0,pi/3]) {
    // The six petals slide out from the centre on each half to
    // uncover the core as the dogs engage.
    const track=kit.group(leaf,'iris guide')
    track.rotation.z=angle
    const shutter=kit.group(track,'iris segment')
    const cap=kit.link(shutter)
    cap.arc(iron,0,5.6,30.45,.84,pi/3-.025)
    cap.arc(plate,1.05,4.9,30.96,.28,pi/3-.11)
    cap.arc(amber,3.96,4.23,31.13,.14,.61)
    cap.bolt(2.78,0,31.16,.34)
    shutters.push(shutter)
    const guide=kit.group(disk,'radial guide')
    guide.rotation.z=angle
    const jaw=kit.group(guide,'dog')
    const block=kit.link(jaw)
    block.plate(carbon,0,0,27.32,6.65,3.62,1.54,.69)
    block.plate(angle===0?safety:nickel,-.28,0,28.24,5.84,3.08,1.39,.71)
    block.plate(brass,-2.53,0,29,1.37,2.55,.64,.36)
    block.bolt(1.14,0,28.98,.67)
    jaws.push(jaw)
  }
  return pose=>{
    disk.rotation.z=pose.angle
    disk.position.z=-pose.seat*.34
    drive.rotation.z=pose.pinion
    drive.position.z=.12*pose.impact.twist
    for(const shutter of shutters) shutter.position.x=pose.iris
    for(const jaw of jaws) jaw.position.x=14.12-pose.catch
  }
}

function crossbolt(kit,leaf) {
  // The upper bolt runs right to left. Rotating the companion leaf by
  // 180 degrees gives a lower bolt that travels in the opposite direction.
  const p=kit.link(leaf)
  const bolt=kit.group(leaf,'deadbolt')
  const ram=kit.link(bolt)
  for(const s of sides) {
    p.plate(iron,8.48,25.45*s,23.84,13.45,6,2.74,1.22)
    p.rod(rubber,11.56,25.45*s,26.88,2.03,7.9,half)
    if (s===1) {
      p.rod(iron,17.22,25.45,26.88,1.84,5.6,half)
      p.rod(brass,19.94,25.45,26.88,2.04,.68,half)
      p.plate(carbon,17.22,25.45,24.62,5.62,5.55,2.04,1)
    }
    p.rod(plate,10.7,25.45*s,26.88,2.18,7.4,half)
    for(const x of [7,8.28,13.3]) p.rod(safety,x,25.45*s,26.88,2.31,.55,half)
    p.bolt(3.42,25.45*s,25.3,.64)
  }
  ram.rod(chrome,9.55,25.45,26.88,1.43,18.9,half)
  ram.rod(brass,.84,25.45,26.88,1.63,1.55,half)
  return pose=>{bolt.position.x=-pose.bolt}
}

export function assembleDoors(scene) {
  const kit=doorParts()
  const inner=sides.map(s=>blastShield(kit,scene,s))
  const outer=sides.map(side=>{
    const leaf=kit.group(scene,'pressure door')
    if (side<0) leaf.rotation.z=pi
    armour(kit,leaf)
    const rotate=rotaryLock(kit,leaf)
    const bolt=crossbolt(kit,leaf)
    return (pose,width)=>{
      leaf.visible=pose.horizontal<.89
      leaf.position.x=side*((width*.57+14)*pose.horizontal+pose.bump)
      leaf.position.z=pose.seat
      rotate(pose)
      bolt(pose)
    }
  })
  kit.finish()
  return {
    set(pose,width) {
      for(const move of inner) move(pose)
      for(const move of outer) move(pose,width)
    },
    dispose:kit.dispose,
  }
}
