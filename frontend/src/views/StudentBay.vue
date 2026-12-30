<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter, onBeforeRouteUpdate } from 'vue-router'
import { Activity, Box, History, LogOut, Rotate3D, ArrowLeft, X } from 'lucide-vue-next'
import { apiFetch } from '../api/client'
import { scenes } from '../character/catalog'
import { machines, still, isMachine } from '../mecha/models'
import { factory } from '../mecha/paint'
import { tones } from '../mecha/studentSignals'
import { sessionState, endSession } from '../stores/session'
import { previewRole, previewLink } from '../preview'
import StudentStage from '../components/StudentStage.vue'
import BayDoors from '../components/BayDoors.vue'
import MechaStudio from '../components/MechaStudio.vue'
import CharacterEditor from '../components/CharacterEditor.vue'
import StudentApply from './StudentApply.vue'
import StudentRecords from './StudentRecords.vue'
import '../styles/studentBay.css'

const props=defineProps({register:Boolean,binding:Boolean,busy:Boolean})
const emit=defineEmits(['bind'])
const route=useRoute(), router=useRouter()
const user=computed(()=>sessionState.user)
const tabs=[['apply','student-new','请假申请',Activity],['studio','student-studio','机甲工坊',Box],['records','student-records','我的记录',History]]
const studioId=to=>isMachine(to.query.studio)?to.query.studio:null
const mode=computed(()=>props.register ? (props.binding?'account':'studio') :
  route.name==='student-studio'||studioId(route)?'studio':route.name==='student-new'?'apply':'records')
const rails=ref(), stage=ref(), studio=ref(), apply=ref(), doors=ref(), classic=ref()
const accountAvatar=computed(()=>user.value?.avatar || factory())
const drafts=new Map()
const current=shallowRef(accountAvatar.value)
const id=studioId(route)
if((id && current.value.model!==id)||(!current.value.model && mode.value==='studio'))current.value=factory(id||undefined)
const spec=computed(()=>machines[current.value?.model])
const layout=shallowRef({room:.5,shift:.04})
const paused=ref(false), touring=ref(false), editingClassic=ref(false)
const saving=ref(false), switching=ref(false), covered=ref(false), sending=ref(false)
const locked=computed(()=>props.busy||saving.value||switching.value||sending.value)
const review=ref(false), error=ref(''), online=ref(true)
const state=ref(''), preview=ref(false), ticket=ref(0), selected=ref(''), spread=ref(0)
const receipt=ref(), dispatch=ref(null), destination=ref(), portrait=ref(), projected=ref(false)
const label=computed(()=>{
  if(!online.value) return '静态参考 · 3D 不可用'
  if(mode.value==='studio')return spread.value?'零件拆解':'整机装配'
  if(!state.value)return spec.value?.idle||'日常待机'
  return (preview.value?'预览 · ':mode.value==='records'?'记录 · ':'')+scenes[state.value].name
})
let timer,release,disposed=false
function fit(){
  const left=rails.value?.querySelector('.port,.mech-tree')?.getBoundingClientRect().right||innerWidth*.2
  const right=rails.value?.querySelector('.glass,.mech-paint')?.getBoundingClientRect().left||innerWidth*.72
  layout.value={room:Math.max(.36,(right-left)/innerWidth),shift:(1-(left+right)/innerWidth)/2}
}
function wake(){
  clearTimeout(timer)
  touring.value=false
  if(paused.value || locked.value || !spec.value)return
  timer=setTimeout(()=>{
    if(review.value||preview.value||editingClassic.value||spread.value||
      document.activeElement?.matches('input,textarea,select'))return
    touring.value=true
  },7200)
}
function keyboard(e){
  if(locked.value || editingClassic.value)return
  if(e.key==='Escape'){
    if(review.value)apply.value?.revise()
    else if(mode.value==='records' && route.params.id)router.push({name:'student-records'})
    return
  }
  if(e.code!=='Space' || e.target.closest('input,textarea,select,[contenteditable]'))return
  e.preventDefault()
  if(!e.repeat){paused.value=!paused.value;wake()}
}
function pose(key,peek=false){
  state.value=Object.hasOwn(scenes,key)?key:''
  preview.value=peek
  wake()
}
function ready(ok){
  online.value=ok
  release?.()
  release=null
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function swap(next){
  if(current.value.model===next.model){current.value=next;return}
  switching.value=true
  online.value=true
  try{
    await nextTick()
    await doors.value?.move(false)
    if(disposed)return
    const assembled=new Promise(resolve=>{release=resolve})
    selected.value=''
    spread.value=0
    current.value=next
    await Promise.all([wait(210),Promise.race([assembled,wait(3400)])])
    release=null
    if(!disposed)await doors.value?.move(true)
  }finally{
    covered.value=false
    switching.value=false
    wake()
  }
}
async function changeModel(model){
  if(locked.value || !isMachine(model))return
  error.value=''
  await swap(drafts.get(model)||factory(model))
}
function edit(look,part,explode){
  current.value=look
  selected.value=part
  spread.value=explode
  wake()
}
function editClassic(){
  editingClassic.value=true
  classic.value.showModal()
}
async function save(look){
  if(locked.value)return
  error.value=''
  saving.value=true
  try{
    if(!props.register){
      const data=await apiFetch('/api/auth/avatar',{method:'POST',body:{avatar:look}})
      sessionState.user=data.user
    }
    if(editingClassic.value)classic.value.close()
    if(look.model)drafts.set(look.model,look)
    await swap(look)
    if(props.register)emit('bind',look)
    else await router.push({name:'student-new'})
  }catch(e){error.value=e.fields?.avatar || e.message}
  finally{saving.value=false;wake()}
}
async function logout(){
  if(previewRole)return location.assign(previewLink('/login'))
  await endSession()
  await router.push('/login')
}
async function project(request,duration){
  if(!Element.prototype.animate)return
  projected.value=false
  dispatch.value={id:request.id,reason:scenes[request.scene]?.name||'自行填写',duration}
  ticket.value++
  try{
    await nextTick()
    if(portrait.value)projected.value=stage.value?.project(portrait.value)
    const goal=destination.value.querySelector('[data-page="records"]').getBoundingClientRect()
    const box=rails.value.querySelector('.glass').getBoundingClientRect()
    const dx=goal.x+goal.width/2-innerWidth/2,dy=goal.y+goal.height/2-innerHeight/2
    const target='translate('+dx+'px,'+dy+'px)'
    await receipt.value.animate([
      {opacity:0,transform:'translateX('+(box.x+box.width/2-innerWidth/2)+'px) scale(.32) rotateY(-68deg)',filter:'blur(6px) brightness(3)',easing:'cubic-bezier(.14,.82,.18,1)'},
      {opacity:1,transform:'scale(1.04) rotateY(-8deg)',filter:'blur(0) brightness(1.14)',offset:.31},
      {opacity:1,transform:'scale(1) rotateY(5deg)',filter:'blur(0) brightness(1)',offset:.7,easing:'cubic-bezier(.63,0,.95,.43)'},
      {opacity:.95,transform:target+' scale(.055) rotateY(58deg)',filter:'blur(4px) brightness(3)',offset:.985},
      {opacity:0,transform:target+' scale(.01)'}
    ],{duration:1740}).finished
  }finally{dispatch.value=null}
}
onBeforeRouteUpdate(async to=>{
  if(switching.value || (sending.value && to.query.created!=='1'))return false
  if(props.register || !user.value)return
  if(mode.value==='studio' && current.value.model)drafts.set(current.value.model,current.value)
  const model=studioId(to) || accountAvatar.value.model || 'V4-003'
  const workshop=studioId(to)||to.name==='student-studio'
  const next=workshop ? drafts.get(model)||(model===accountAvatar.value.model?accountAvatar.value:factory(model)):accountAvatar.value
  if(mode.value==='studio' || workshop)await swap(next)
})
watch(mode,(next)=>{
  if(next==='studio' && !current.value.model)current.value=drafts.get('V4-003')||factory()
  spread.value=0
  review.value=false
  error.value=''
  pose('')
  nextTick(fit)
})
watch(locked,wake)
onMounted(()=>{
  fit()
  wake()
  window.addEventListener('resize',fit)
  window.addEventListener('keydown',keyboard)
})
onUnmounted(()=>{
  disposed=true
  release?.()
  clearTimeout(timer)
  window.removeEventListener('resize',fit)
  window.removeEventListener('keydown',keyboard)
})
</script>

<template>
  <main class="student-bay" id="main-content" :data-mode="mode"
    :style="{'--accent':tones[state]||tones.rest,'--center':(50-layout.shift*100)+'%'}"
    @pointerdown="wake" @focusin="wake" @focusout="wake" @pointerup="wake">
    <StudentStage :key="current.model||'classic'" ref="stage" :layout="layout" :avatar="current"
      :mode="mode" :paused="paused||covered||editingClassic" :tour="touring" :state="state" :ticket="ticket"
      :review="review" :selected="selected" :spread="spread" @activity="wake" @ready="ready"
      @part="studio?.select($event,true)" @pick="apply?.pick($event)" />
    <div class="vignette"/>
    <header class="bay-header" :inert="locked">
      <div class="brand">
        <svg viewBox="0 0 52 42"><path fill="#f4fffe" d="m0 4 21 7 4 10-17-7zm52 0-21 7-4 10 17-7z"/><path fill="#57ffe6" d="m10 20 13 5 3 14-6-7zm32 0-13 5-3 14 6-7z"/></svg>
        假条 <em>{{register?'学生注册':'学生端'}}</em>
      </div>
      <template v-if="register">
        <div class="steps">{{binding?'02　绑定账号':'01　选择机甲'}}</div>
        <RouterLink to="/login"><ArrowLeft/> 返回登录</RouterLink>
      </template>
      <template v-else>
        <nav aria-label="学生导航" ref="destination">
          <button v-for="([key,name,text,icon]) in tabs" :key="key" :data-page="key" :aria-current="mode===key"
            @click="router.push({name})"><component :is="icon"/>{{text}}</button>
        </nav>
        <div class="user">
          <i class="dot"/><span :title="user.account">{{user.display_name}}</span>
          <a v-if="previewRole" class="role-link" :href="previewLink('/admin/requests')"><Activity/>切换到管理员</a>
          <button class="logout-link" :aria-label="previewRole?'退出预览':'退出登录'" @click="logout"><LogOut/></button>
        </div>
      </template>
    </header>
    <div class="rails" ref="rails" :class="{sending:dispatch}" :inert="switching||sending||saving">
      <KeepAlive>
        <StudentApply v-if="mode==='apply'" ref="apply" :paused="paused" :project="project" @pose="pose" @lock="sending=$event" @review="review=$event"/>
      </KeepAlive>
      <StudentRecords v-if="mode==='records'" @pose="pose"/>
      <MechaStudio v-if="mode==='studio' && spec" ref="studio" :key="current.model" :initial="current" :register="register"
        :busy="locked" @preview="edit" @draft="drafts.set($event.model,$event)" @classic="editClassic"
        @save="save" @switch="changeModel" @zoom="stage.zoom($event)" @reset="stage.reset()">
        <p role="alert" v-if="error">{{error}}</p>
        <p v-if="!online">3D 不可用 · 仅展示原装参考图</p>
      </MechaStudio>
      <slot v-if="mode==='account'" name="account"/>
    </div>
    <section class="identity" v-if="mode!=='studio'">
      <div class="serial"><i/>{{current.model||'PILOT'}}</div><h1>{{spec?.name||'经典形象'}}</h1><small>{{spec?.latin}}</small>
    </section>
    <div class="readout" v-if="mode!=='studio'">
      <div class="live"><span/><b>{{label}}</b><span/></div>
      <div class="help" v-if="online"><template v-if="spec"><Rotate3D/>拖动旋转 <s/></template><kbd>SPACE</kbd>{{paused?'继续待机':'暂停待机'}}</div>
    </div>
    <div class="endmark" v-if="previewRole && mode!=='studio'">预览中　/　仅保存到当前标签页</div>
    <div v-if="dispatch" ref="receipt" class="projection" role="status">
      <div class="material">
        <div class="receipt">
          <small>▰▰　LR-{{String(dispatch.id).padStart(6,'0')}}</small>
          <h2>{{user.display_name}}</h2><div class="signal">●　待审批</div>
          <p>{{dispatch.reason}}　/　{{dispatch.duration}}</p>
        </div>
        <template v-if="spec"><div class="ink">{{spec.name}}　{{current.model}}</div>
          <canvas ref="portrait" v-show="projected" aria-hidden="true"/>
          <img v-if="!projected" :src="still(current.model)" alt=""/>
        </template>
      </div>
    </div>
    <BayDoors v-if="mode==='studio'||switching" :active="switching" ref="doors" @cover="covered=$event"/>
    <dialog class="star-dialog" ref="classic" aria-label="经典形象" @close="editingClassic=false" @cancel="saving && $event.preventDefault()">
      <button class="star-close" :disabled="saving" aria-label="关闭装扮" @click="classic.close()"><X/></button>
      <CharacterEditor v-if="editingClassic" :initial="accountAvatar.model?undefined:accountAvatar" :register="register"
        :busy="saving" @save="save" @back="classic.close()"><p v-if="error" role="alert">{{error}}</p></CharacterEditor>
    </dialog>
  </main>
</template>
