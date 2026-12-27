// Forward and return strokes share mechanical landmarks. Impacts, however,
// always decay forward in real time, including during release.
export const strokeMs = { close:2080, open:1690 }
export const stops = { lift:.32, slide:.605, mesh:.696, seat:.902 }

// At low frame rates an entire first oscillation can fall between two
// draws. Land the next frame near its crest instead of missing the hit.
const contacts=Object.values(stops)
export function advanceStroke(elapsed,dt,opening) {
  const duration=opening ? strokeMs.open : strokeMs.close
  let next=Math.min(duration,elapsed+Math.min(52,dt))
  if (dt>30) {
    for(const stop of contacts) {
      const hit=duration*(opening ? 1-stop : stop)
      if (elapsed<hit+10 && next>hit+30) next=hit+26
    }
  }
  return next
}

export function drive(time,start,end,opening) {
  const u=Math.min(1,Math.max(0,(time-start)/(end-start)))
  const smooth=u*u*u*(10+u*(6*u-15))
  // The hydraulic brake slows the load without eliminating the final
  // contact velocity. On release both ends of the stroke are eased.
  return opening ? smooth : .66*smooth+.34*u*u*(2-u)
}

function impulse(age,period,decay) {
  if (age<=0 || age>=decay) return 0
  const u=age/decay
  return 1.65*Math.sin(2*Math.PI*age/period)*Math.exp(-3.8*u)*(1-u*u)**2
}

// x and y are fractions of the screen height. The quick torsional kick
// of a pinion has a shorter period than the vertical shield striking home.
export function impactAt(t,opening) {
  const { lift,slide,mesh,seat }=stops
  const age=event=>opening ? (event-t)*strokeMs.open : (t-event)*strokeMs.close
  const vertical=impulse(age(lift),151,285)*(opening ? -.47 : 1)
  const horizontal=impulse(age(slide),136,244)*(opening ? -.52 : 1)
  const teeth=impulse(age(mesh),104,166)*(opening ? -.68 : 1)
  const lock=impulse(age(seat),125,189)*(opening ? -.71 : 1)
  return {
    x:.0048*horizontal-.001*vertical+.0026*teeth-.0012*lock,
    y:.0055*vertical-.0015*horizontal-.0012*teeth+.003*lock,
    depth:.0048*vertical+.0065*horizontal+.003*teeth+.009*lock,
    roll:.001*vertical-.0017*horizontal+.00245*teeth-.0018*lock,
    twist:teeth,
    compression:lock,
  }
}
