import catalogs from './parts.json'
import { savePaint, loadPaint } from './materials'

export const factory = (model='V4-003') => ({ model, wings:model==='V4-002' ? 0 : 100, parts:{} })
export const groups = { A:'头部', B:'胸部', E:'左臂', F:'右臂', D:'腰部', G:'左腿', H:'右腿', C:'羽翼' }
export const surfaces = { factory:'原厂', matte:'哑光', gloss:'亮面', metal:'金属' }
export const themes = [
  ['原装', {}],
  ['深海', { white:'#b2f4ff', dark:'#0f3964', orange:'#00b5dd', steel:'#6dfde5', glass:'#0dded9' }],
  ['赤焰', { white:'#434660', shade:'#303449', dark:'#191d30', orange:'#d31947', steel:'#ff735e', light:'#ff374f' }],
  ['曜金', { white:'#eeebe2', shade:'#ada9a5', dark:'#26232c', orange:'#514033', steel:'#e1af54', light:'#ffc369' }],
]
export const pair = (look,p) => look.parts[p.id] || [p.color,'factory']
export function patch(look,changes) {
  const next = {...look.parts}
  for (const [p,color,finish] of changes) {
    if (color===p.color && finish==='factory') delete next[p.id]
    else next[p.id]=[color,finish]
  }
  return {...look,parts:next}
}

// Use the upstream version 1 palette schema, including its legacy finish mapping.
const catalog = parts => parts.map(p=>({ ...p, idCode:p.id }))
export function paintFile(look) {
  const parts=catalogs[look.model]
  return savePaint(look.model,catalog(parts),parts.map(p=>pair(look,p)))
}
export function readPaint(look,data) {
  const parts=catalogs[look.model]
  const state=loadPaint(look.model,catalog(parts),data)
  if (!state) throw Error('请选择当前机体的完整涂装 JSON。')
  return patch(look,parts.map((p,i)=>[p,...state[i]]))
}
