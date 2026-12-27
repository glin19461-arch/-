import { expect, it } from 'vitest'
import { factory, paintFile, readPaint, patch } from './paint'
import catalogs from './parts.json'
const parts=catalogs['V4-003']

it('preserves explicit finishes even when the MECHAIDOLL legacy default matches', () => {
  const base = factory()
  const overrides = parts.map((p,i)=>[p,'#cafeff',['metal','matte','gloss','factory'][i%4]])
  const next = patch(base,overrides)
  const file = paintFile(next)
  expect(file.model).toBe('V4-003')
  expect(Object.keys(file.parts)).toHaveLength(169)
  expect(file.finishOverrides.length).toBeGreaterThan(0)
  expect(readPaint(base,JSON.parse(JSON.stringify(file)))).toEqual(next)
  expect(base.parts).toEqual({})
})

it('rejects malformed or mismatched palettes and preserves the wing position', () => {
  const base={...factory(),wings:40}
  const file=paintFile(base)
  expect(readPaint(base,file)).toEqual(base)
  expect(()=>readPaint(base,{...file,model:'V4-001'})).toThrow()
  file.parts.A01[0]='invalid'
  expect(()=>readPaint(base,file)).toThrow()
  delete file.parts.A01
  expect(()=>readPaint(base,file)).toThrow()
})

it.each(Object.keys(catalogs))('round trips %s without accepting paints from another machine', model => {
  const look=factory(model)
  const file=paintFile(look)
  expect(Object.keys(file.parts)).toHaveLength(catalogs[model].length)
  expect(readPaint(look,file)).toEqual(look)
  for (const id of Object.keys(catalogs).filter(id=>id!==model)) {
    expect(()=>readPaint(factory(id),file)).toThrow()
  }
})

