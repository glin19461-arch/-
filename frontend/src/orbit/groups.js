import { wrap } from './helix'

export const groups = [
  { key:'pending', title:'待审批' },
  { key:'away', title:'请假中' },
  { key:'here', title:'未请假' },
]

// A person has one position in the orbit. Keep an existing leave visible
// on the card even when a newer submission takes priority in navigation.
export function groupOf(person) {
  if (!person) return null
  if (person.pending_id || person.pending_ids?.length) return 'pending'
  return person.active_id ? 'away' : 'here'
}

export function groupRoster(students) {
  const buckets={pending:[],away:[],here:[]}
  for (const student of students) buckets[groupOf(student)].push(student)
  return { ordered:groups.flatMap(g=>buckets[g.key]), buckets }
}

// Pick the next occurrence in the direction of travel, including across
// the last/first seam. A click on the centred leader stays put.
export function groupTarget(position,first,count,direction) {
  if (!count || first<0) return position
  if (wrap(Math.round(position),count)===first) return Math.round(position)
  return Math.round(position+direction*wrap(direction*(first-position),count))
}

export function groupFlight(start,goal) {
  const distance=goal-start
  const seconds=Math.min(2.55,.54+.45*Math.sqrt(Math.abs(distance)))
  let elapsed=0
  return dt=>{
    elapsed+=dt
    const u=Math.min(1,elapsed/seconds)
    const offset=u*u*u*(10+u*(6*u-15))
    return {
      slot:u===1 ? goal : start+distance*offset,
      speed:distance*30*u*u*(1-u)*(1-u)/seconds,
      done:u===1,
    }
  }
}
