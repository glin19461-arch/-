<script setup>
import { computed, nextTick, onActivated, onDeactivated, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Wind, Thermometer, HeartPulse, Compass, MoonStar, PencilLine, RotateCcw, X } from 'lucide-vue-next'
import { previewRole } from '../preview'
import { scenes } from '../character/catalog'
import { tones } from '../mecha/studentSignals'
import RollingNumber from '../components/RollingNumber.vue'
import { createStudentRequest } from '../api/studentRequests'
import { campusDate, campusMinute, formatRange } from '../utils/format'
import { validateLeaveForm } from '../domain/leave'

const props=defineProps({ paused:Boolean, project:Function })
const emit=defineEmits(['pose','lock','review'])
const router=useRouter()
const reviewing=ref(false)
const reasons=[['cold',Wind],['fever',Thermometer],['stomach',HeartPulse],['travel',Compass],['overslept',MoonStar],['',PencilLine]]
const preview=ref(''), scene=ref('')
const displayedScene=computed(()=>preview.value||scene.value)
function inspect(key){
  preview.value=!reviewing.value && !props.paused && key!==scene.value ? key : ''
}
function pick(key){
  if (reviewing.value || submitting.value) return
  inspect('')
  const previous=scenes[scene.value]?.reason
  scene.value=key
  if (!form.reason.trim() || form.reason===previous) form.reason=scenes[key]?.reason||''
  clearError('reason')
  if(!key) requestForm.value?.querySelector('#reason')?.focus()
}
function sync(){emit('pose',displayedScene.value,!!preview.value)}
watch([scene,preview],sync)
watch(()=>props.paused,()=>inspect(''))
onActivated(sync)
onDeactivated(()=>{preview.value='';reviewing.value=false})
watch(reviewing,flag=>emit('review',flag))
defineExpose({pick,revise:()=>{reviewing.value=false}})
const initialForm = () => ({ startAt: '', endAt: '', reason: '' })
const form = reactive(initialForm())
const requestForm = ref(null)
const errors = reactive({})
const submitting = ref(false)
const formError = ref('')
const duration = computed(() => {
  if (!form.startAt || !form.endAt) return '—'
  const totalMinutes = Math.floor((campusDate(form.endAt) - campusDate(form.startAt)) / 60000)
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '—'
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  return [days && `${days} 天`, hours && `${hours} 小时`, minutes && `${minutes} 分钟`]
    .filter(Boolean).join(' ') || '不足 1 分钟'
})

const periods = [2, 4, 8, 24]
function setPeriod(hours) {
  const now = Date.now()
  let start = campusDate(form.startAt).getTime()
  if (!form.startAt || !Number.isFinite(start) || start <= now) {
    start = Math.ceil((now + 5 * 60000) / 900000) * 900000
    form.startAt = campusMinute(start)
  }
  form.endAt = campusMinute(start + hours * 3600000)
  clearError('startAt')
  clearError('endAt')
}

setPeriod(4)

function clearError(field) {
  delete errors[field]
  formError.value = ''
}

function resetForm() {
  if (!submitting.value) resetAfterSave()
}
function resetAfterSave() {
  reviewing.value=false
  scene.value = ''
  inspect('')
  Object.assign(form, initialForm())
  setPeriod(4)
  Object.keys(errors).forEach((key) => delete errors[key])
  formError.value = ''
}

async function submit() {
  if (submitting.value) return
  Object.keys(errors).forEach((key) => delete errors[key])
  formError.value = ''
  Object.assign(errors, validateLeaveForm(form))
  if (Object.keys(errors).length) {
    reviewing.value=false
    await nextTick()
    const first = errors.startAt ? 'startTime' : errors.endAt ? 'endTime' : 'reason'
    requestForm.value.querySelector('#' + first)?.focus()
    return
  }

  if (!reviewing.value) {
    inspect('')
    reviewing.value=true
    await nextTick()
    requestForm.value?.querySelector('.check-pane .primary')?.focus()
    return
  }
  submitting.value = true
  emit('lock',true)
  try {
    const data = await createStudentRequest({
      reason: form.reason.trim(),
      scene: scene.value,
      start_at: form.startAt,
      end_at: form.endAt,
    })
    // A rendering failure must never turn a successful POST into a retry.
    try {
      await props.project?.(data.request,duration.value)
    } catch (err) {
      if(import.meta.env.DEV) console.warn('回执动画未能完成',err)
    }
    resetAfterSave()
    await router.push({
      name: 'student-request-detail',
      params: { id: data.request.id },
      query: { created: '1' },
    })
  } catch (error) {
    reviewing.value=false
    const fieldMap = { reason: 'reason', start_at: 'startAt', end_at: 'endAt' }
    Object.entries(error.fields || {}).forEach(([field, message]) => {
      if (fieldMap[field]) errors[fieldMap[field]] = message
    })
    formError.value = error.message
  } finally {
    submitting.value = false
    emit('lock',false)
  }
}
</script>

<template>
  <section class="bay-application" :data-scene="displayedScene">
    <aside class="port" :inert="reviewing">
      <div class="rail-heading"><small>REASON</small><h2>请假原因</h2></div>
      <div class="choices">
        <button v-for="([key,icon],i) in reasons" :key="key" class="choice" :class="key" :data-id="key||'free'"
          :style="{'--tone':tones[key]||tones.rest,'--order':i}" :aria-pressed="scene===key"
          @pointerenter="inspect(key)" @pointerleave="inspect('')" @focus="inspect(key)" @blur="inspect('')" @click="pick(key)">
          <component :is="icon"/>{{ scenes[key]?.name || '自行填写' }}<small v-if="key">0{{ i+1 }}</small>
        </button>
      </div>
    </aside>
    <form class="glass request-form" ref="requestForm" novalidate :aria-busy="submitting" @submit.prevent="submit">
      <div v-show="!reviewing" class="pane">
        <div class="bar"><h2>请假信息</h2><span class="meta">北京时间</span></div>
        <div class="dates">
          <label><span>开始</span><input id="startTime" v-model="form.startAt" type="datetime-local" :min="campusMinute()" required :disabled="submitting" @input="clearError('startAt')"></label>
          <label><span>结束</span><input id="endTime" v-model="form.endAt" type="datetime-local" :min="form.startAt || campusMinute()" required :disabled="submitting" @input="clearError('endAt')"></label>
        </div>
        <div class="duration"><span>请假时长</span><output>{{duration}}</output></div>
        <div class="segments" role="group" aria-label="快捷时长">
          <button type="button" v-for="h in periods" :key="h" @click="setPeriod(h)"
            :aria-pressed="campusDate(form.endAt)-campusDate(form.startAt)===h*3600000">{{h===24?'1 天':h+' 小时'}}</button>
        </div>
        <label class="line" for="reason">请假事由 <small><RollingNumber :value="form.reason.length"/> / 500</small></label>
        <textarea id="reason" v-model="form.reason" maxlength="500" required placeholder="选择左侧原因，或直接填写事由" :disabled="submitting" @input="clearError('reason')"/>
        <div v-if="scene" class="linked note">{{scenes[scene].name}} · 管理员可见 <button type="button" @click="pick('')">取消关联 <X/></button></div>
        <div v-else class="note">点击机体选症状，或自行填写 5–500 字。</div>
        <p class="note warn" role="alert" v-if="formError || Object.keys(errors).length">{{ Object.values(errors)[0] || formError }}</p>
        <button type="submit" class="primary" :disabled="submitting">核对申请<ArrowRight/></button>
        <button type="button" class="secondary" @click="resetForm"><RotateCcw/> 重新填写</button>
      </div>
      <div v-if="reviewing" class="pane check-pane">
        <div class="bar"><h2>核对申请</h2><strong>{{duration}}</strong></div>
        <div class="line">请假时间 <small>北京时间</small></div>
        <p>{{formatRange(form.startAt,form.endAt)}}</p>
        <div class="line">请假事由 <small>{{scenes[scene]?.name || '自行填写'}}</small></div>
        <p class="prose">{{ form.reason }}</p>
        <p class="gold">{{previewRole?'预览申请仅保存在当前标签页。':'提交后无法修改或撤回，请确认信息无误。'}}</p>
        <button type="submit" class="primary" :disabled="submitting">{{ submitting?'正在保存…':'确认并提交申请' }}<ArrowRight/></button>
        <button type="button" class="secondary" :disabled="submitting" @click="reviewing=false">返回修改</button>
      </div>
    </form>
  </section>
</template>
