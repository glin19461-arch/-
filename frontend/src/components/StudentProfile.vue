<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check } from 'lucide-vue-next'
import { getAdminRequest, decideAdminRequest } from '../api/adminRequests'
import { formatDate, formatRange, formatTime } from '../utils/format'
import { scenes } from '../character/catalog'
import { machines } from '../mecha/models'
import { createTunnel } from '../orbit/tunnel'
import { passage } from '../orbit/passage'
import BayDoors from './BayDoors.vue'
import CharacterStage from './CharacterStage.vue'
import '../styles/hangar.css'

const props = defineProps({
  student: { type:Object, required:true }, roster:Array, requested:Number,
  opened:Boolean, origin:Object, trigger:Object, motion:Boolean,
})
const emit = defineEmits(['close','review','refresh'])
const dialog = ref(null)
const doors=ref(null)
const changing=ref(false)
const covered=ref(false)
let pendingData, dismissed=false
const selected = computed(()=>props.requested || props.student.active_id || props.student.pending_id)
const request = ref(null)
const error = ref('')
const mode = ref('')
const comment = ref('')
const note = ref(null)
const saving = ref(false)
const feedback = ref('')
const cinematic = ref(false)
const model = computed(()=>machines[props.student.avatar?.model])
const pending = computed(()=>request.value?.status==='pending')
const state = computed(()=>pending.value || selected.value===props.student.active_id ? request.value?.scene || '' : '')
const status = computed(()=>{
  if (pending.value) return '待审批'
  if (request.value?.status==='rejected') return '已驳回'
  if (request.value?.status==='approved') return selected.value===props.student.active_id ? '请假中' : '已通过'
  return '未请假'
})
const queue = computed(()=>props.roster.flatMap(s=>s.pending_ids || (s.pending_id ? [s.pending_id] : [])))
const index = computed(()=>queue.value.indexOf(selected.value))
const pad = n=>String(n).padStart(2,'0')
const detail = computed(()=>props.requested && props.requested===request.value?.id)
const showNext = computed(()=>queue.value.length>(index.value===-1 ? 0 : 1))
const canTour = computed(()=>props.opened && props.motion && model.value && !mode.value &&
  !saving.value && !changing.value && !error.value && (!selected.value || !!request.value))
let idle, flight, tunnel, closing=false, sequence=0
function wake() {
  cinematic.value=false
  clearTimeout(idle)
  if (canTour.value && !closing) idle=setTimeout(()=>{cinematic.value=true},4800)
}
watch(canTour,enabled=>{
  // Pausing on the rear view must preserve the turntable angle.
  if (!props.motion && props.opened) clearTimeout(idle)
  else if (!enabled || !cinematic.value) wake()
})
function enter() {
  if (!props.opened) return
  closing=false
  dialog.value.showModal()
  dialog.value.querySelector('.return-orbit').focus({preventScroll:true})
  flight=passage(dialog.value,props.trigger,props.origin,tunnel)
  if (!flight) dialog.value.animate?.([{opacity:0,scale:'.87',filter:'blur(14px)'},{opacity:1,scale:'1',filter:'blur(0)'}],
    {duration:580,easing:'cubic-bezier(.18,.85,.27,1)'})
  wake()
}
onMounted(()=>{
  tunnel=createTunnel(dialog.value.querySelector('.wormhole'))
  enter()
})
watch(()=>props.opened,open=>{
  if (open) enter()
  else {
    flight?.cleanup()
    flight=null
    dialog.value.close()
  }
},{flush:'post'})
onUnmounted(()=>{dismissed=true;clearTimeout(idle); flight?.cleanup(); tunnel?.dispose(); sequence++})
function dismiss() {
  if (closing || saving.value || changing.value) return
  if (mode.value) return cancel()
  closing=true
  wake()
  const finish=()=>emit('close')
  if (!flight || !props.trigger?.isConnected) {
    const retreat=dialog.value.animate?.([{opacity:1,scale:'1'},{opacity:0,scale:'.9',filter:'blur(8px)'}],
      {duration:390,easing:'ease-in',fill:'forwards'})
    if (retreat) retreat.finished.then(finish,finish)
    else finish()
    return
  }
  flight.reverse(finish)
}
let scroll=0, lastWheel=0
function wheel(event) {
  if (event.ctrlKey || !event.target.closest('.spirit') || event.buttons || mode.value) return
  event.preventDefault()
  if (event.timeStamp-lastWheel>220) scroll=0
  lastWheel=event.timeStamp
  scroll+=event.deltaY*(event.deltaMode ? 40 : 1)
  if (Math.abs(scroll)>=75) dismiss()
}

async function load(id) {
  const ticket=++sequence
  request.value=null
  error.value=feedback.value=mode.value=comment.value=''
  wake()
  if (!id) return
  try {
    const data=await getAdminRequest(id)
    if (ticket!==sequence) return
    if (data.request.student.account!==props.student.account) throw Error('学员信息已变更，请刷新名单。')
    request.value=data.request
  } catch(e) {
    if (ticket===sequence) error.value=e.message
  }
}
watch([selected,()=>props.student.id,()=>props.opened],([id])=>{
  pendingData=load(props.opened ? id : null)
},{immediate:true})

function waitForModel() {
  // The new viewer marks its first completed WebGL draw. Leave the
  // interlock closed until then, including on an uncached model change.
  const deck=dialog.value?.querySelector('.hangar-deck')
  if (!deck?.querySelector('.machine')) return
  return new Promise(resolve=>{
    const ready=()=>deck.querySelector('.fallback,canvas[data-ready]')
    if (ready()) return resolve()
    const observer=new MutationObserver(()=>{if(ready()) finish()})
    function finish() {
      clearTimeout(timeout)
      observer.disconnect()
      resolve()
    }
    const timeout=setTimeout(finish,2800)
    observer.observe(deck,{subtree:true,childList:true,attributes:true,attributeFilter:['data-ready']})
  })
}
async function switchTo(swap) {
  if (!dialog.value?.animate) return swap()
  if (changing.value || closing || saving.value) return
  changing.value=true
  const restoreFocus=dialog.value.querySelector('.next-application')===document.activeElement
  wake()
  try {
    await nextTick()
    await doors.value?.move(false)
    if (dismissed || !props.opened) return
    swap()
    await nextTick()
    const lock=new Promise(done=>setTimeout(done,210))
    // An unresponsive API must not trap the operator behind the doors.
    const timeout=new Promise(done=>setTimeout(done,3000))
    await Promise.all([lock,waitForModel(),Promise.race([pendingData,timeout])])
    if (dismissed || !props.opened) return
    await doors.value?.move(true)
  } finally {
    covered.value=false
    changing.value=false
    if (!dismissed) {
      wake()
      await nextTick()
      if (restoreFocus) {
        const next=dialog.value?.querySelector('.next-application') || dialog.value?.querySelector('.return-orbit')
        next?.focus({preventScroll:true})
      }
    }
  }
}
defineExpose({switchTo})
function open(id) {
  if (!changing.value && !saving.value && !mode.value && !closing) emit('review',id)
}
// Move the existing text from its old screen position when the form
// expands underneath it. Keep the controls themselves immediately usable.
function shiftPanel(update) {
  const panel=dialog.value?.querySelector('.manifest')
  if (!panel?.animate) return update()
  const top=panel.getBoundingClientRect().top
  update()
  nextTick(()=>{
    if (!panel.isConnected) return
    const dy=top-panel.getBoundingClientRect().top
    if (Math.abs(dy)>1) panel.animate([{translate:'0 '+dy+'px'},{translate:'0 0'}],
      {duration:420,easing:'cubic-bezier(.2,.84,.25,1)'})
  })
}
function startDecision(decision) {
  if (changing.value || !pending.value || saving.value || closing) return
  shiftPanel(()=>{mode.value=decision})
  error.value=''
  nextTick(()=>note.value?.focus())
}
function cancel() {
  if (saving.value) return
  shiftPanel(()=>{mode.value=error.value=comment.value=''})
}
async function confirm() {
  if (saving.value || !pending.value || !mode.value || closing) return
  if (mode.value==='rejected' && !comment.value.trim()) {
    error.value='驳回申请时必须填写审批意见。'
    note.value?.focus()
    return
  }
  const ticket=sequence
  const id=selected.value
  saving.value=true
  error.value=''
  try {
    const data=await decideAdminRequest(id,{decision:mode.value,comment:comment.value})
    emit('refresh')
    if (ticket!==sequence) return
    shiftPanel(()=>{
      request.value=data.request
      mode.value=comment.value=''
      feedback.value='审批结果已保存'
    })
  } catch(e) {
    if (ticket!==sequence) return
    if (e.status===409) {
      emit('refresh')
      await load(id)
    }
    if (selected.value===id) error.value=e.fields?.comment || e.message
  } finally { saving.value=false }
}
</script>

<template>
  <dialog ref="dialog" class="profile hangar" :aria-busy="changing" :class="{ cinematic, changing, 'needs-review':pending, 'animated-profile':motion }"
    :data-scene="state" aria-labelledby="profile-title" @cancel.prevent="dismiss"
    @pointermove="wake" @pointerdown="wake" @keydown="($event.code!=='Space') && wake()" @wheel="wheel">
    <div class="hangar-deck">
      <div class="hangar-light" aria-hidden="true"/>
      <CharacterStage hide-angle :key="student.avatar?.model || student.id" :owner="student.id"
        :avatar="student.avatar" :state="state" :paused="!motion || !opened || covered" />
    </div>
    <div v-if="opened" class="hangar-hud">
      <button class="return-orbit" :disabled="saving" aria-label="关闭学员形象" @click="dismiss">
        <ArrowLeft :size="20" />{{ mode ? '取消审批' : '学员管理' }}
      </button>
      <button v-if="showNext" class="next-application" :disabled="changing || !!mode || saving"
        @click="open(queue[(index+1)%queue.length])">
        <span v-if="index>=0">{{ pad(index+1) }} / {{ pad(queue.length) }}</span>
        下一份申请 <ArrowRight :size="19" />
      </button>
      <article :key="student.id+'-'+requested" class="manifest" @focusin="wake" @wheel.passive="wake">
        <p class="flight-status" :class="{pending,away:status==='请假中'}" aria-live="polite">
          <i/>{{ selected && !request && !error ? '正在读取申请' : status }}
          <span v-if="state">{{ scenes[state]?.name }}</span>
        </p>
        <h1 id="profile-title">{{ student.display_name }}</h1>
        <p class="enrolment">{{ [student.account,student.college,student.class_name].filter(Boolean).join('　') }}</p>
        <template v-if="request">
          <time>{{ formatRange(request.start_at,request.end_at) }}</time>
          <p class="leave-reason">{{ request.reason }}</p>
          <p v-if="request.review_comment" class="decision-note">{{ request.reviewer?.display_name || '审批意见' }}　{{ request.review_comment }}</p>
          <p v-if="detail" class="file-stamp">申请 #{{ request.id }}　提交于 {{ formatDate(request.created_at) }} {{ formatTime(request.created_at) }}</p>
        </template>
        <p v-else-if="!selected" class="leave-reason">{{ student.latest_id ? '当前没有生效中的请假。' : '暂无请假记录' }}</p>
        <p v-if="error" class="flight-error" role="alert">{{ error }} <button v-if="!request" @click="load(selected)">重试</button></p>
        <p v-if="feedback" role="status" class="file-feedback"><Check :size="16"/>{{ feedback }}</p>
        <div v-if="pending && !mode" class="decisions">
          <button class="approve" @click="startDecision('approved')">通过申请 <ArrowUpRight :size="19" /></button>
          <button class="reject" @click="startDecision('rejected')">驳回</button>
        </div>
        <form v-if="mode" class="decision-form" @submit.prevent="confirm">
          <label for="approval-note">{{ mode==='approved' ? '通过申请 · 审批意见（选填）' : '驳回原因（必填）' }}</label>
          <textarea ref="note" v-model="comment" id="approval-note" rows="3" maxlength="500" :disabled="saving" />
          <div class="decisions">
            <button :disabled="saving" class="approve" :class="{negative:mode==='rejected'}">{{ saving ? '保存中…' : mode==='approved' ? '确认通过' : '确认驳回' }}</button>
            <button type="button" :disabled="saving" @click="cancel">取消</button>
          </div>
        </form>
        <div v-else class="file-links">
          <button v-if="student.active_id && selected!==student.active_id" @click="open(student.active_id)">当前请假</button>
          <button v-if="student.pending_id && selected!==student.pending_id && queue.includes(student.pending_id)" @click="open(student.pending_id)">待审批申请</button>
          <button v-if="!pending && !detail && (selected || student.latest_id)" class="review-link" @click="open(selected || student.latest_id)">
            {{ selected ? '申请详情' : '查看最近申请' }} <ArrowUpRight :size="14"/>
          </button>
        </div>
      </article>
      <p v-if="model" class="unit-call">{{ model.name }}　{{ student.avatar.model }}</p>
    </div>
    <canvas class="wormhole" aria-hidden="true" />
    <BayDoors v-if="opened" ref="doors" :active="changing" @cover="covered=$event" />
  </dialog>
</template>
