// node frontend/scripts/import-mecha.mjs <MECHAIDOLL checkout> (Node 24)
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

if (!process.argv[2]) throw Error('Provide the MECHAIDOLL root directory')
const src = resolve(process.argv[2])
const kit = join(src, 'source/src')
const frontend = resolve(import.meta.dirname, '..')
const dir = join(frontend, 'src/mecha')
const assets = join(frontend, 'public/mecha')
const all = {}
for (const id of ['V4-001','V4-002','V4-003','V4-004']) {
const model = id==='V4-001' ? kit : join(src,'models',id)
const stage = await mkdtemp(join(frontend, '.mecha-'))

try {
  await mkdir(join(stage, 'motion'))
  for (const name of await readdir(model)) {
    if (id==='V4-001' && !['machine.json','geometry.js','helmet.js','body.js','arms.js','legs.js','offsets.js'].includes(name)) continue
    if (name.endsWith('.js') || ['layout.json','machine.json'].includes(name)) {
      await copyFile(join(model,name), join(stage,name))
    }
  }
  for (const name of ['model.js','kit.js','materials.js','motion/mechanism.js']) {
    await copyFile(join(kit,name),join(stage,name))
  }
  const load = name => import(pathToFileURL(join(stage,name)).href)
  const { setup, glb, measurements } = await load('model.js')
  const { parts, mechanical, colors, root } = await load('kit.js')
  const {default: spec} = await import(pathToFileURL(join(stage,'machine.json')).href,{with:{type:'json'}})
  const { default: layout } = (await readdir(stage)).includes("layout.json") ? await import(pathToFileURL(join(stage,'layout.json')).href,{with:{type:'json'}})
    : {default:{}}
  setup(layout)
  assert.ok(parts.length>80)
  assert.equal(new Set(parts.map(p => p.idCode)).size,parts.length)
  const { min, max } = measurements()
  const size = max.map((x,i)=>+(x-min[i]).toFixed(2))
  console.log(id,size,mechanical.controls, [...'ABCDEFGH'].map(k=>parts.filter(p=>p.idCode.startsWith(k)).length))
  assert.ok(Math.abs(size[1]-160)<0.1)
  const catalog = parts.map(p=>({ id:p.idCode, label:p.label, key:p.key, color:colors[p.key] }))
  const autoPoint = role => parts.find(p=>p.binding?.role===role && p.binding.point)?.binding.point.toArray()
  const motion = spec.motion==='auto'
    ? {height:160,pivots:{head:autoPoint('head'),shoulder:autoPoint('upper'),elbow:autoPoint('fore')},
       bindings:Object.fromEntries(['fore','hand'].map(role=>[role,parts.filter(p=>p.binding?.role===role).map(p=>p.idCode)]))}
    : spec.motion
  assert.ok(motion.pivots.head && motion.pivots.shoulder && motion.pivots.elbow)
  root.userData = { model:id, motion, credit:id+' '+spec.latin+' © 2026 vv4k3r / MECHAIDOLL / CC BY 4.0 https://creativecommons.org/licenses/by/4.0/', mechanical:{controls:mechanical.controls,links:mechanical.links} }
  for (const p of parts) {
    p.paint.userData.primary=p.idCode
    p.paint.userData.environment=p.paint.envMapIntensity
  }
  // GLTFExporter uses the async FileReader API for binary buffers.
  globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer()
      this.onloadend()
    }
  }
  const binary = await glb()
  for (const name of ['materials.js','motion/mechanism.js']) {
    await copyFile(join(kit,name),join(dir,name.split('/').pop()))
  }
  await copyFile(join(src,'LICENSE'),join(assets,'MIT.txt'))
  await copyFile(join(src,'ASSETS.md'),join(assets,'ASSETS.md'))
  all[id]=catalog
  await writeFile(join(assets,id+'.glb'),new Uint8Array(binary))
  console.log('Exported',parts.length,'parts,',binary.byteLength,'bytes')
} finally {
  // Only remove the private staging directory allocated above.
  await rm(stage,{ recursive:true, force:true })
}
}
await writeFile(join(dir,'parts.json'),JSON.stringify(all,null,1)+'\n')
