// Keep the selected DOM surface (including its current face and live canvas)
// in the scene until the camera passes into the tunnel. All layers share
// one timeline so Escape can reverse even an unfinished approach.
export function passage(dialog, trigger, origin, tunnel) {
  const duration=1930
  if (!origin?.width || !trigger?.isConnected || !dialog.animate) return
  const tracks = []
  function fly(el, frames) {
    const track=el.animate(frames,{duration,fill:'both',easing:'linear'})
    tracks.push(track)
    return track
  }
  const dx=origin.x+origin.width/2-innerWidth/2
  const dy=origin.y+origin.height/2-innerHeight/2
  const selector=s=>dialog.querySelector(s)
  const original=getComputedStyle(trigger).transform
  const stage=trigger.closest('.orbit-stage')
  // Elevate a side card above its neighbours just for the crossing.
  trigger.classList.add('crossing')
  const shift=(x,y,z,roll,tilt)=>'translate(-50%,-50%) perspective(105vw) translate3d('+x+'px,'+y+'px,'+z+'vw) rotateZ('+roll+'deg) rotateY('+tilt+'deg)'
  fly(trigger,[
    {transform:original},
    {transform:shift(dx*.36,dy*.42,18,-4,-15),offset:.17},
    {transform:shift(-innerWidth*.13,0,51,-6,-14),offset:.29},
    {transform:shift(-innerWidth*.19,0,84,3,-5),offset:.46},
    {transform:shift(-innerWidth*.19,0,91,4,0)},
  ])
  for (const face of trigger.querySelectorAll('.id-glass')) {
    fly(face,[{borderRadius:getComputedStyle(face).borderRadius},
      {borderRadius:'9% / 23%',boxShadow:'inset 0 0 3vw #bfeaff88, 0 0 2vw #939afe',offset:.28},
      {borderRadius:'15% / 42%'}])
  }
  fly(stage,[{filter:'brightness(1)'},{filter:'brightness(1.16)',offset:.3},{filter:'brightness(.24)'}])
  const portal=selector('.wormhole')
  portal.classList.toggle('no-gl',!tunnel)
  if (!tunnel) fly(portal,[
    {opacity:0,transform:'scale(.12)'},{opacity:0,offset:.155},
    {opacity:1,transform:'scale(1.12)',offset:.41},
    {opacity:1,transform:'scale(1.85)',offset:.53},
    {opacity:0,transform:'scale(5)',offset:.86},{opacity:0},
  ])
  fly(selector('.hangar-deck'),[
    {opacity:0,transform:'perspective(120vw) translateZ(18vw) rotateZ(-8deg)'},
    {opacity:0,offset:.42},
    {opacity:1,offset:.50,easing:'ease-out'},
    {opacity:1,transform:'none'},
  ])
  const arrival=fly(selector('.hangar-hud'),[
    {opacity:0,transform:'translateY(4vh)'},{opacity:0,offset:.78,easing:'ease-out'},
    {opacity:1,transform:'none'},
  ])
  let frame
  function draw() {
    if (!tunnel) return
    cancelAnimationFrame(frame)
    const t=arrival.currentTime/duration
    portal.style.opacity=t>.145 && t<.94 ? '1':'0'
    if (t>.145 && t<.94) tunnel.draw(t)
    frame=requestAnimationFrame(draw)
  }
  draw()
  const cleanup=()=>{
    cancelAnimationFrame(frame)
    portal.style.removeProperty('opacity')
    for (const track of tracks) track.cancel()
    trigger.classList.remove('crossing')
  }
  // Remove filled effects from the deck while it is idle. Avoid keeping
  // oversized off-screen layers alive during a long approval session.
  arrival.onfinish=cleanup
  return {
    cleanup,
    reverse(done) {
      const stamp=arrival.currentTime ?? duration
      trigger.classList.add('crossing')
      arrival.onfinish=()=>{cleanup();done()}
      for(const track of tracks) {
        track.currentTime=stamp
        track.playbackRate=-1.86
        track.play()
      }
      draw()
    },
  }
}
