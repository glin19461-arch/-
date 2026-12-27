<script setup>
import { onUnmounted, ref } from 'vue'
import { drive, impactAt, stops, strokeMs } from '../mecha/doorMotion'

const hatch=ref(null)
const tracks=new Set()
async function move(open) {
  const duration=open?strokeMs.open:strokeMs.close
  const frames=Array.from({length:Math.ceil(duration/16)+1},(_,i)=>Math.min(1,i*16/duration))
  const runs=[]
  function play(el,transform) {
    const run=el.animate(frames.map(offset=>({
      offset,transform:transform(open ? 1-offset : offset),
    })),{duration,fill:'both'})
    tracks.add(run)
    runs.push(run.finished.catch(()=>{}))
  }
  const leaves=hatch.value.querySelectorAll('.leaf')
  leaves.forEach((leaf,i)=>{
    const vertical=i<2
    const sign=i%2 ? 1 : -1
    play(leaf,t=>{
      const slide=vertical?drive(t,0,stops.lift,open):drive(t,.264,stops.slide,open)
      return (vertical?'translateY(':'translateX(')+sign*104*(1-slide)+'%)'
    })
  })
  play(hatch.value,t=>{
    const hit=impactAt(t,open)
    return 'translate('+hit.x*100+'vh,'+hit.y*100+'vh) rotate('+hit.roll+'rad) scale('+(1.026+hit.depth)+')'
  })
  await Promise.all(runs)
}
onUnmounted(()=>{for(const run of tracks) run.cancel()})
defineExpose({move})
</script>

<template>
  <div ref="hatch" aria-hidden="true" class="bulkhead">
    <div v-for="side in ['north','south']" :key="side" class="leaf vertical" :class="side">
      <div class="shell">
        <div class="ribs"/><i v-for="n in 5" :key="n" class="shield" :style="{'--n':n}"/>
        <div class="beam"/><div class="seal"/>
      </div>
    </div>
    <div v-for="side in ['west','east']" :key="side" class="leaf horizontal" :class="side">
      <div class="shell">
        <div class="cladding"/><div class="slits"/>
        <div class="rim-bolts"/><div class="rim-bolts bottom"/>
        <div class="bracket"/><div class="bracket bottom"/>
        <div class="stanchion"><i v-for="n in 4" :key="n"/></div>
        <div class="rib"/><div class="hub"><i/><b/><span/></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bulkhead { position:absolute; inset:0; z-index:8; overflow:hidden; pointer-events:auto; --ice:#86f4ff; }
.leaf,.shell,.shell div,.shell i,.hub b,.hub span { position:absolute; }
.leaf { overflow:hidden; will-change:transform; }
.vertical { width:100%; height:calc(50% + 1px); left:0; }
.north { top:0; transform:translateY(-104%); }
.south { bottom:0; transform:translateY(104%); }
.horizontal { height:100%; width:calc(50% + 1px); top:0; }
.west { left:0; transform:translateX(-104%); }
.east { right:0; transform:translateX(104%); }
.shell { inset:0; background:#080e17; }
.south .shell { transform:scaleY(-1); }
.east .shell { transform:scaleX(-1); }
.vertical .shell {
  background:radial-gradient(ellipse at 53% 90%,#3a576c,transparent 75%),
    repeating-linear-gradient(#0d1721 0 2%,#172533 2.2% 4%,#04090e 4.3% 5%);
  box-shadow:inset 0 -4px 1px #06111d, inset 0 -9px 2px #6686a4;
}
.ribs { inset:0 1% 14%; background:repeating-linear-gradient(90deg,#0c1219,#233c4d 1%,#080e18 2%,transparent 2% 5%); }
.shield {
  top:-5%; bottom:16%; width:19.2%; left:calc((var(--n) - 1)*20% + .4%);
  background:linear-gradient(110deg,#111d28,#314350 58%,#0d1927);
  clip-path:polygon(0 0,100% 0,100% 82%,89% 94%,65% 94%,60% 100%,18% 100%,0 82%);
  border-inline:3px solid #425668;
}
.shield::before {
  content:''; position:absolute; inset:3% 9% 17%; background:
    repeating-linear-gradient(116deg,#192836ee 0 6px,transparent 6px 11px),#0a1119;
  clip-path:polygon(0 0,100% 0,100% 90%,87% 100%,14% 100%,0 90%);
}
.shield::after {
  content:''; position:absolute; bottom:10%; height:3px; left:30%; width:40%;
  background:#ffc579; box-shadow:0 0 1.4vh #ff7e23,0 0 3vh #ff6031;
}
.beam {
  inset:auto 0 4%; height:9%; border-block:2px solid #48617c;
  background:repeating-linear-gradient(126deg,#c07736 0 1vh,#081320 1.1vh 2.3vh);
  box-shadow:inset 0 1vh 1vh #000b,0 0 1vh #000;
}
.seal { bottom:1%; height:2px; width:100%; background:#ffcc91; box-shadow:0 0 12px #ff8838; }
.horizontal .shell {
  background:radial-gradient(ellipse at 100% 46%,#526577,transparent 65%),
    linear-gradient(82deg,#09111d,#182739 44%,#050b12 97%);
  border-right:2px solid #040811;
}
.cladding {
  inset:0 22% 0 -1%; clip-path:polygon(0 0,96% 0,96% 24%,80% 33%,80% 67%,96% 76%,96% 100%,0 100%);
  background:linear-gradient(145deg,#263c51,#101b27 45%,#080f17 76%,#324456);
  box-shadow:inset 0 0 85px black;
}
.cladding::after {
  content:""; position:absolute; inset:0;
  background:repeating-linear-gradient(119deg,#dffcff08 0 1px,transparent 1.2px 5px),
    linear-gradient(139deg,#aadfff21,transparent 20%,transparent 65%,#0006);
}
.rim-bolts {
  width:68%; left:0; top:3.6%; height:2.6vmin;
  background:radial-gradient(circle at 50% 50%,#07111b 0 .29vmin,#677785 .33vmin,#2f3a46 .52vmin,#000 .61vmin,transparent .76vmin)
    0 50% / 5.3vmin 100%;
}
.bracket {
  width:52%; height:7%; left:-4%; top:16%; transform:skewX(-36deg);
  border:2px solid #040a10; box-shadow:0 2px 1px #3c5467,inset 0 1vh 1vh #040812;
  background:linear-gradient(#0c1622,#1b3043);
}
.bracket::before {
  content:""; position:absolute; top:37%; right:5%; width:66%; height:25%;
  background:repeating-linear-gradient(90deg,#07101c 0 10%,transparent 10% 12%),
    linear-gradient(#355267,#0c1016); box-shadow:0 1px 1px #3a4f65;
}
.bracket::after {
  content:""; position:absolute; top:46%; right:5%; width:42%; height:9%;
  background:repeating-linear-gradient(90deg,#ffb84b 0 15%,transparent 15% 19%); filter:drop-shadow(0 0 .6vmin #ff6d2f);
}
.rim-bolts.bottom { top:auto; bottom:3.6%; }
.bracket.bottom { top:auto; bottom:16%; transform:scaleY(-1) skewX(-36deg); }
.slits { left:4%; top:29%; bottom:29%; width:43%; transform:skewX(-9deg);
  background:repeating-linear-gradient(#080c13 0 5%,#3a4a59 5% 6%,#111d29 6.5% 10%);
  border:1.5vmin solid #172434; box-shadow:inset 0 1vh 2vh #000,0 0 3px #527184; }
.stanchion { inset:0 6.5% 0 auto; width:7%; display:flex; flex-direction:column;
  justify-content:space-evenly; align-items:center; background:linear-gradient(90deg,#000,#142536 17%,#354a5d,#091321 85%,black); }
.stanchion i { position:relative; height:9%; width:15%; background:#ccffff; box-shadow:0 0 1.3vh cyan,0 0 4vh #6adfff; }
.rib { width:2px; top:0; bottom:0; right:1%; background:var(--ice); box-shadow:0 0 1.3vmin #16ccf8; }
.hub { right:0; top:50%; width:44vmin; height:44vmin; transform:translate(50%,-50%);
  border-radius:50%; background:repeating-conic-gradient(#0b121e 0 2deg,#374757 2.5deg 6deg,#18222f 6deg 10deg);
  border:1vmin solid #111d2c; box-shadow:0 0 0 .45vmin #738190,0 0 0 1.4vmin #040a13,0 0 5vmin #000; }
.hub i,.hub b,.hub span { border-radius:50%; }
.hub i { inset:7%; background:radial-gradient(circle,#1c5e7a,#0c1520 62%,#05090c 68%,#304154);
  border:1.15vmin solid #091421; box-shadow:0 0 0 .24vmin var(--ice),0 0 2vmin #2dddef; }
.hub b { inset:18%; border:1.5vmin dashed var(--ice); filter:drop-shadow(0 0 .8vmin #51c2ed);
  animation:lock-rotor 2.4s linear infinite; }
.hub span { inset:28%; background:radial-gradient(circle,#edffff 4%,#5bdeff 9%,#0f799e 18%,#042033 46%,#205974 64%,#030a11 66%);
  border:.5vmin solid #7ce1ff; box-shadow:0 0 4vmin #50aaff,inset 0 0 2vmin #4fe7ff; }
.hub::after {
  content:""; position:absolute; inset:-8%; border-radius:50%; opacity:0;
  background:radial-gradient(circle,#e0ffff 1%,#42e1ff80 21%,transparent 65%);
  animation:latch .48s 1.69s ease-out both;
}
@keyframes latch { 25% { opacity:1; scale:1.12; } 100% { opacity:0; scale:1.5; } }
@keyframes lock-rotor { to{transform:rotate(90deg)} }
</style>
