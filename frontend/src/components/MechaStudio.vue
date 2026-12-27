<script setup>
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { Box, Boxes, Check, ChevronRight, Download, Focus, Minus, Plus, Redo2, RotateCcw, Undo2, Upload, X, Link2, Orbit } from 'lucide-vue-next'
import catalogs from '../mecha/parts.json'
import { machines, isMachine, still } from '../mecha/models'
import { factory, groups, surfaces, themes, pair, patch, paintFile, readPaint } from '../mecha/paint'
import '../styles/mecha.css'

const props = defineProps({ initial:Object, busy:Boolean, register:Boolean })
const emit=defineEmits(['save','classic','draft','switch','preview','zoom','reset'])
const look=shallowRef(isMachine(props.initial?.model) ? props.initial : factory())
const model=look.value.model
const spec=machines[model]
const parts=catalogs[model]
const selected=ref(spec.selected), open=ref(''), linked=ref(false), explode=ref(0)
const picker=ref(), tree=ref(), error=ref('')
const undo=shallowRef([]), redo=shallowRef([])
const swatches=['#ecf3ff','#a5b2cc','#667089','#3d4e79','#252d43','#101a2b','#ff425d','#ff813b','#ffcb59','#87dc92','#12b9ad','#40eaf7','#58bcff','#356cc4','#6656ec','#ae73ff','#ff91c2','#ae7052']
const index=Object.fromEntries(parts.map(p=>[p.id,p]))
const sections=Object.keys(groups).map(key=>({key,name:key==='C'?spec.pack:groups[key],list:parts.filter(p=>p.id[0]===key)}))
const part=computed(()=>index[selected.value])
const paint=computed(()=>pair(look.value,part.value))
watch([look,selected,explode],()=>emit('preview',look.value,selected.value,explode.value/100),{immediate:true})
defineExpose({select})
function select(id,reveal=false) {
  selected.value=id
  if (!reveal) return
  open.value=id[0]
  nextTick(()=>{
    const row=tree.value?.querySelector('[aria-current=true]')
    if (row) tree.value.scrollTop=row.offsetTop-tree.value.clientHeight/2
  })
}
function change(next) {
  if (JSON.stringify(look.value)===JSON.stringify(next)) return
  undo.value=[...undo.value.slice(-29),look.value]
  redo.value=[]
  look.value=next
}
// Dragging the wing control is a single undoable change.
let wingBefore
function previewWings(event) {
  wingBefore ??= look.value
  look.value={...look.value,wings:Number(event.target.value)}
}
function commitWings() {
  if (!wingBefore) return
  const next=look.value
  look.value=wingBefore
  wingBefore=null
  change(next)
}
function replay(from,to) {
  if (!from.value.length) return
  to.value=[...to.value,look.value]
  look.value=from.value.at(-1)
  from.value=from.value.slice(0,-1)
}
function apply(color,finish) {
  const set=linked.value ? parts.filter(p=>p.key===part.value.key) : [part.value]
  change(patch(look.value,set.map(p=>{
    const [oldColor,oldFinish]=pair(look.value,p)
    return [p,color??oldColor,finish??oldFinish]
  })))
}
function theme(colors) {
  change(patch(look.value,parts.map(p=>[p,colors[p.key]||p.color,'factory'])))
}
function download() {
  const url=URL.createObjectURL(new Blob([JSON.stringify(paintFile(look.value),null,2)],{type:'application/json'}))
  const a=document.createElement('a')
  a.download=model+'-paint.json'
  a.href=url
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
async function upload() {
  const file=picker.value.files[0]
  if (!file) return
  picker.value.value=''
  try {
    if (file.size>100000) throw Error()
    change(readPaint(look.value,JSON.parse(await file.text())))
    error.value=''
  } catch { error.value='请选择'+spec.name+' '+model+' 的涂装 JSON。' }
}
function back(){ replay(undo,redo) }
function forward(){ replay(redo,undo) }
</script>
<template>
  <section class="mech" aria-label="机甲工坊">

    <nav class="hangar" aria-label="选择机体">
      <button v-for="(item,id) in machines" :key="id" :disabled="busy" :aria-pressed="id===model"
        @click="if(id!==model){emit('draft',look);emit('switch',id)}">
        <img :src="still(id)" alt=""/><span>{{item.name}}<small>{{id}}</small></span>
      </button>
    </nav>
    <div class="mech-work">
      <aside class="mech-tree">
        <h3>组件 <small>{{parts.length}} 件</small></h3>
        <div ref="tree" class="mech-parts">
          <div v-for="s in sections" :key="s.key">
            <button :class="{active:selected[0]===s.key}" :aria-expanded="open===s.key"
              @click="open=open===s.key?'':s.key; if(selected[0]!==s.key) select(s.list[0].id)">
              <span>{{s.key}}</span>{{s.name}}<small>{{s.list.length}}</small><ChevronRight/>
            </button>
            <template v-if="open===s.key">
              <button v-for="p in s.list" :key="p.id" class="mech-row" :aria-current="selected===p.id" @click="select(p.id)">
                <i :style="{background:pair(look,p)[0]}"/>{{p.label}}
              </button>
            </template>
          </div>
        </div>
        <select aria-label="选择零件" v-model="selected">
          <optgroup v-for="s in sections" :key="s.key" :label="s.name">
            <option v-for="p in s.list" :key="p.id" :value="p.id">{{p.id}} · {{p.label}}</option>
          </optgroup>
        </select>
        <button class="legacy" :disabled="busy" @click="emit('draft',look);emit('classic')">切换经典形象</button>
        <p>MECHAIDOLL · vv4k3r<br/><a href="/mecha/credit.txt" target="_blank" rel="noopener">CC BY 4.0 ↗</a></p>
      </aside>
      <div class="mech-bay">
        <div class="mech-tools">
          <div>
            <button class="split-control" :aria-pressed="explode>0" @click="explode=explode?0:80"><component :is="explode?Box:Boxes"/>{{explode?'装配':'拆解'}}</button><label> <input v-model.number="explode" type="range" min="0" max="100" aria-label="拆解程度"/></label>
            <button title="缩小" aria-label="缩小" @click="emit('zoom',.85)"><Minus/></button>
            <button title="放大" aria-label="放大" @click="emit('zoom',1/.85)"><Plus/></button>
            <button title="重置视角" aria-label="重置视角" @click="emit('reset')"><Focus/></button>
          </div>
          <span><Orbit/>拖动旋转 · 滚轮缩放 · 点击零件</span>
        </div>
      </div>
      <aside class="mech-paint">
        <h3>零件涂装
          <button title="撤销" aria-label="撤销" :disabled="!undo.length" @click="back"><Undo2/></button>
          <button title="重做" aria-label="重做" :disabled="!redo.length" @click="forward"><Redo2/></button>
          <button title="恢复原装" aria-label="恢复原装" @click="change(factory(model))"><RotateCcw/></button>
        </h3>
        <div class="mech-current"><i :style="{'--paint':paint[0]}"/><div><strong>{{part.label}}</strong><small>{{selected[0]==='C'?spec.pack:groups[selected[0]]}} &nbsp; / &nbsp; {{selected}}</small></div></div>
        <div class="mech-caption">颜色<button :aria-pressed="linked" title="同步修改使用相同原厂色的所有零件" @click="linked=!linked"><Link2/>同色联动</button></div>
        <div class="mech-colors"><button v-for="color in swatches" :key="color" :style="{background:color}" :aria-label="color" :aria-pressed="paint[0]===color" @click="apply(color)"/></div>
        <label class="mech-hex"><input type="color" aria-label="自定义颜色" :value="paint[0]" @change="apply($event.target.value)"/>{{paint[0].toUpperCase()}}</label>
        <div class="mech-caption">表面处理</div>
        <div class="mech-finishes">
          <button v-for="(name,key) in surfaces" :key="key" :aria-pressed="paint[1]===key" @click="apply(null,key)">
            <i :class="key" :style="{'--paint':paint[0]}"/>{{name}}
          </button>
        </div>
        <div class="mech-caption">整机配色</div>
        <div class="mech-themes">
          <button v-for="[name,colors] in themes" :key="name" @click="theme(colors)">
            <i :style="{background:'linear-gradient(118deg,'+(colors.white||'#eaf0f7')+' 34%,'+(colors.dark||'#3d4e79')+' 35% 65%,'+(colors.orange||'#356cc4')+' 66%)'}"/>{{name}}
          </button>
        </div>
        <label v-if="spec.control" class="mech-wing">{{spec.control}}<input type="range" :aria-label="spec.control+'收展'" min="0" max="100" :value="look.wings" @input="previewWings" @change="commitWings"/><small>{{look.wings}}%</small></label>
        <p v-if="error" role="alert">{{error}}<button aria-label="清除提示" @click="error=''"><X/></button></p>
        <slot/>
        <div class="mech-actions">
          <button @click="picker.click()" title="导入涂装 JSON" aria-label="导入涂装"><Upload/></button>
          <input hidden type="file" accept=".json,application/json" ref="picker" @change="upload"/>
          <button @click="download" title="导出涂装 JSON" aria-label="导出涂装"><Download/></button>
          <button class="save-look" :disabled="busy" @click="emit('save',look)"><Check/>{{register?'下一步，填写账号':'保存形象'}}</button>
        </div>
      </aside>
    </div>
  </section>
</template>
