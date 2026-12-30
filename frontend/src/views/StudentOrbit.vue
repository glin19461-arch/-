<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, ArrowUpRight, Search, Activity, Cable, ScanSearch, RefreshCw, LogOut, UserRound, X } from 'lucide-vue-next'
import { useVisibleRefresh } from '../stores/visibleRefresh'
import { endSession } from '../stores/session'
import { previewRole, previewLink } from '../preview'
import AdminReview from './AdminReview.vue'
import StudentProfile from '../components/StudentProfile.vue'
import OrbitSeal from '../components/OrbitSeal.vue'
import { isMachine, machines, still } from '../mecha/models'
import { listStudents, getAdminRequest } from '../api/adminRequests'
import { groups, groupOf, groupRoster, groupTarget, groupFlight } from '../orbit/groups'
import { dragDistance, projectCards, wrap } from '../orbit/helix'
import { createFlight, advanceFlight, springStep, wheelGoal } from '../orbit/flight'
import '../styles/orbit.css'
import '../styles/hologram.css'

const route = useRoute()
const router = useRouter()
const demoFocus = previewRole === 'admin' && route.query.focus === 'me'
const deepLink = computed(() => Number(route.query.request) || null)
const menu = ref(false)
const archive = ref(false)
const drawer = ref(null)
const cableView = ref(route.query.view === 'cable')
const detail = ref(0)
const searchInput = ref(null)
const requested = ref(null)
let initialized = false
const students = ref([])
const loading = ref(true)
const error = ref('')
const hangar = ref(null)
const grouped = computed(()=>groupRoster(students.value))
const search = ref('')
const position = ref(0)
const canvas = ref(null)
const stage = ref(null)
const cableUnavailable = ref(false)
const grabbing = ref(false)
const flipped = ref(false)
const profile = ref(null)
const prepared = ref(null)
const cardBounds = ref(null)
// The exhibition always starts playing. Space pauses both automatic
// sequences for this visit without changing browser preferences.
const paused = ref(false)
const motion = createFlight()
if (demoFocus || deepLink.value) motion.time = 1.65
const entrance = ref(paused.value || demoFocus || deepLink.value ? 0 : 1.35)
const projected = computed(() => visible.value.length > 1 ? position.value - entrance.value : Math.round(position.value))
const visible = computed(() => {
  const term = search.value.trim().toLowerCase()
  const list=grouped.value.ordered
  if (!term) return list
  return list.filter(person=>[person.display_name, person.account, person.class_name, person.college]
    .some(field => field?.toLowerCase().includes(term)))
})
const cards = computed(() => projectCards(visible.value, projected.value))
const focusedCard = computed(() => cards.value.find(card => card.current))
const index = computed(() => visible.value.length ? wrap(Math.round(projected.value), visible.value.length) : 0)
const current = computed(() => visible.value[index.value])
const category = computed(()=>groupOf(current.value))
const highlight = computed(()=>groups.findIndex(g=>g.key===category.value))
// Only prepare a settled card. Reuse the same canvas on entry so the
// first WebGL draw and shader link stay out of the transition.
watch([current,profile,paused,cableView], ([student,opened,still,wire],_,cleanup)=>{
  if (!window.WebGL2RenderingContext || wire || still || !isMachine(student?.avatar?.model)) {
    prepared.value=null
    return
  }
  if (opened) return
  const warm=setTimeout(()=>{prepared.value=student},850)
  cleanup(()=>clearTimeout(warm))
})
const pad = n => String(n).padStart(2, '0')
let target = 0, speed = 0, previous = 0, frame, drag = null
let jumping = null, direction = 1
let cruising = false, idle = 0, travelOrigin = 0, refreshOffset = 0
let suppressClick = false, lastWheel = -Infinity, disposed = false, cables, timer

const desktop = window.matchMedia?.('(min-width: 1024px)')
let wheeling = false
let projector
function project() {
  const unit = current.value?.avatar?.model
  if (cableView.value) return
  const host = stage.value?.querySelector('.identity-card.focused .holo-slot')
  const color = current.value?.pending_id ? '#bf8aff' : current.value?.active_id ? '#ff844c' : '#29e9e7'
  projector?.show(host, isMachine(unit) && unit !== 'V4-003' ? unit : null, color).catch(error => {
    if (import.meta.env.DEV) console.warn('Hologram unavailable', error)
  })
}
watch([() => current.value?.id, () => current.value?.avatar?.model,
  () => current.value?.active_id, () => current.value?.pending_id, error, cableView], project, { flush: 'post' })

const rosterSnapshot = {}
let sequence = 0
useVisibleRefresh(()=>load(true))
async function load(silent = false) {
  if (silent && (drag || jumping || profile.value || document.hidden || loading.value)) return
  const ticket = ++sequence
  const conditional = {...rosterSnapshot}
  if (!silent) loading.value = true
  try {
    const { items } = await listStudents(conditional)
    if (disposed || ticket !== sequence || (silent && (drag || profile.value))) return
    Object.assign(rosterSnapshot, conditional)
    const id = current.value?.id
    students.value = items
    error.value = ''
    if (!initialized) {
      initialized = true
      if (deepLink.value) await openRequest(deepLink.value)
      else if (previewRole === 'admin' && route.query.view!=='queue') {
        const lead = visible.value.findIndex(s => s.account === (demoFocus ? 'student_demo' : '202600701042'))
        if (lead >= 0) target = position.value = lead
      }
      // Centre the preview on its chosen first card without a synthetic
      // vertical step for the lead student's index.
      travelOrigin=-position.value
    } else if (id !== current.value?.id) {
      // Reordering after an approval must not move the card under an
      // open dialog. Keep the same student and the same cable height.
      const slot=visible.value.findIndex(s=>s.id===id)
      if (slot<0) reset()
      else rebase(slot)
    }
  } catch (e) {
    if (ticket === sequence) error.value = e.message
  } finally {
    if (ticket === sequence) loading.value = false
  }
}

function rebase(slot) {
  travelOrigin+=position.value-slot
  position.value=target=slot
  jumping=null
  cruising=wheeling=false
  speed=0
}
function reset() {
  jumping=null
  // Keep the physical angle continuous when changing to a shorter roster.
  travelOrigin += position.value - refreshOffset
  refreshOffset = paused.value || motion.time < .35 ? 0 : .43
  travelOrigin += refreshOffset
  wheeling = false
  target = position.value = speed = idle = 0
  flipped.value = cruising = false
}
watch(search,()=>{
  reset()
  nextTick(()=>{
    for (const card of stage.value?.querySelectorAll('.float-card') || []) {
      card.animate?.([{opacity:0,scale:'.8',translate:'0 6vh'},{opacity:1,scale:'1',translate:'0 0'}],
        {duration:480,easing:'cubic-bezier(.16,.78,.24,1)'})
    }
  })
},{flush:'sync'})

function jumpTo(key) {
  const first=grouped.value.buckets[key][0]
  if (!first) return
  const previousId=current.value?.id
  if (search.value) {
    search.value=''
    const slot=visible.value.findIndex(s=>s.id===previousId)
    if (slot>=0) rebase(slot)
  }
  const start=projected.value
  const goal=groupTarget(start,visible.value.indexOf(first),visible.value.length,direction)
  restartIdle()
  select(goal)
  jumping=groupFlight(start,goal)
}

function restartIdle() {
  idle=0
}
function togglePlayback() {
  paused.value=!paused.value
  // Keep the fractional slot, spring speed and remaining dwell time.
  previous=0
}
function tick(now) {
  frame = requestAnimationFrame(tick)
  const dt = previous ? Math.min((now - previous) / 1000, .15) : 0
  previous = now
  if (document.hidden || profile.value) return

  if (wheeling && now - lastWheel > 136) {
    target = Math.round(target)
    wheeling = false
  }
  if (drag && grabbing.value) {
    // Low-pass sparse pointer events without sacrificing direct control.
    const mix = paused.value ? 1 : 1 - Math.exp(-29 * dt)
    if (Math.abs(drag.goal-position.value)>.002) direction=Math.sign(drag.goal-position.value)
    position.value += (drag.goal - position.value) * mix
    speed = (drag.goal - position.value) * 22
  } else if (jumping) {
    const move=jumping(dt)
    position.value=move.slot+entrance.value
    speed=move.speed
    if (move.done) {
      position.value=target
      jumping=null
    }
  } else if (!(paused.value && cruising) && (position.value !== target || speed)) {
    const next = paused.value ? [target, 0] : springStep(position.value, speed, target, dt, cruising)
    position.value = next[0]
    speed = next[1]
  } else if (!paused.value && !archive.value && !drag && !flipped.value && !error.value &&
             visible.value.length > 1 && !document.activeElement?.matches('.orbit-search input')) {
    if (!cableView.value && !menu.value) idle += dt
    if (idle >= 5.4 && !cableView.value && !menu.value) {
      idle = 0
      direction=1
      cruising = true
      target++
    }
  }

  if (loading.value && !students.value.length) return
  if (!paused.value) refreshOffset *= Math.exp(-6 * dt)
  if (refreshOffset < .0006) refreshOffset = 0
  advanceFlight(motion, travelOrigin + position.value - refreshOffset, speed, dt, paused.value)
  entrance.value = 1.35 * motion.intro + refreshOffset
  const style = stage.value.style
  style.setProperty('--aim-x', motion.x.toFixed(3))
  style.setProperty('--aim-y', motion.y.toFixed(3))
  style.setProperty('--drift', motion.drift.toFixed(4))
  style.setProperty('--sway', motion.sway.toFixed(4))
  style.setProperty('--zoom', motion.zoom.toFixed(4))
  style.setProperty('--bank', motion.bank.toFixed(4))
  style.setProperty('--energy', motion.energy.toFixed(3))
  style.setProperty('--light', Math.sin(motion.angle * 1.5 + motion.flow * .95).toFixed(3))
  cables?.render(now,detail.value,cableView.value)
  if (!flipped.value && !cableView.value) projector?.render(now)
}
function select(slot) {
  jumping=null
  flipped.value = cruising = false
  wheeling = false
  target = slot
}
function step(sign) {
  direction=sign
  restartIdle()
  if ((visible.value.length || cableView.value) && !drag) select(Math.round(cruising || jumping ? position.value : target) + sign)
}
function leave(e) {
  motion.aimX = motion.aimY = 0
  if (!grabbing.value) release(e)
}
function press(e) {
  if (e.button !== 0 || !e.isPrimary || drag || e.target.closest('[data-control]')) return
  suppressClick = false
  restartIdle()
  if (!visible.value.length && !cableView.value) return
  if (!e.target.closest('.identity-card,.inspect-zone')) stage.value.setPointerCapture(e.pointerId)
  if (wheeling) select(Math.round(target))
  drag = { goal: position.value, velocity: 0, id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, origin: position.value, width: stage.value.clientWidth }
}
function move(e) {
  if (e.target.closest('.identity-card')) idle = 0
  if (!paused.value && e.pointerType !== 'touch') {
    motion.aimX = e.clientX / innerWidth - .5
    motion.aimY = .5 - e.clientY / innerHeight
  }
  if (!drag || drag.id !== e.pointerId) return
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  if (!grabbing.value && Math.hypot(dx, dy) < 5) return
  if (!grabbing.value) {
    stage.value.setPointerCapture(e.pointerId)
    jumping=null
    drag.origin = drag.goal = position.value
    flipped.value = false
    grabbing.value = suppressClick = true
    speed = 0
  }
  const next = drag.origin + dragDistance(dx, dy, drag.width)
  const dt = Math.max(8, e.timeStamp - drag.time)
  drag.velocity = .55 * drag.velocity + .45 * (next - drag.goal) * 1000 / dt
  drag.time = e.timeStamp
  drag.goal = next
}
function release(e) {
  if (!drag || drag.id !== e.pointerId) return
  if (e.type === 'lostpointercapture' && e.target !== stage.value) return
  if (grabbing.value) {
    speed = e.timeStamp - drag.time > 90 || e.type !== 'pointerup' ? 0 : Math.max(-7, Math.min(drag.velocity, 7))
    const distance = drag.goal - drag.origin
    const momentum = speed * .085
    const change = Math.round(drag.goal + momentum)
    const start = Math.round(drag.origin)
    select(change === start && Math.abs(distance) > .2 ? start + Math.sign(distance) : change)
  }
  grabbing.value = false
  drag = null
}
function wheel(e) {
  if (e.ctrlKey || profile.value || e.target.closest('[data-control]')) return
  e.preventDefault()
  const dy = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
  if (!dy || drag || (!cableView.value && visible.value.length < 2)) return
  const now = performance.now()
  if (paused.value || !desktop?.matches) {
    if (Math.abs(dy) < 3 || now - lastWheel < 280) return
    lastWheel = now
    step(Math.sign(dy))
    return
  }
  restartIdle()
  if (cruising) target = Math.round(position.value)
  direction=Math.sign(dy)
  select(wheelGoal(jumping ? position.value : target, position.value, dy, e.deltaMode))
  lastWheel = now
  wheeling = true
}
function showArchive() {
  restartIdle()
  menu.value=false
  cardBounds.value=null
  trigger=null
  archive.value=true
}
function showCable() {
  detail.value=0
  menu.value=false
  idle=0
  cableView.value=!cableView.value
  stage.value.focus({preventScroll:true})
}
function keys(e) {
  if (archive.value && !profile.value) return
  if (e.target.closest?.('input,textarea,select,[contenteditable=true]') || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.code==='Space' || e.key===' ') {
    e.preventDefault()
    if (!e.repeat) togglePlayback()
    return
  }
  if (profile.value) return
  if (e.key.toLowerCase()==='c' && !e.repeat) return showCable()
  if (cableView.value) {
    if (e.key==='Escape') {
      if (detail.value) detail.value=0
      else showCable()
    }
    return
  }
  if (e.key === '/' && !e.shiftKey) {
    e.preventDefault()
    searchInput.value.focus()
    return
  }
  if (e.key === 'Escape') menu.value = false
  if (e.key.toLowerCase() === 'f') turnCard(focusedCard.value)
  if (e.key === 'Escape') flipped.value = false
  if (e.target === stage.value && e.key === 'Enter') stage.value.querySelector('.focused')?.click()
  if (!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)) return
  e.preventDefault()
  if (e.target.closest?.('.identity-card')) stage.value.focus({ preventScroll: true })
  step(['ArrowLeft','ArrowUp'].includes(e.key) ? -1 : 1)
}
function turnCard(card) {
  if (!card || grabbing.value) return
  restartIdle()
  const wasBack = flipped.value === card.student.id
  select(card.slot)
  flipped.value = wasBack ? false : card.student.id
}
function activate(e, card) {
  if (suppressClick && e.detail) return
  restartIdle()
  // Animate from the floating pane rather than its stationary hit box.
  cardBounds.value = e.currentTarget.querySelector('.float-card').getBoundingClientRect()
  trigger = e.currentTarget
  requested.value = card.student.pending_id || card.student.pending_ids?.[0] || null
  profile.value = card.student
}
// Keep the orbit mounted, including the original scroll and reverse face.
let linkSequence = 0, trigger
async function openRequest(id) {
  const ticket=++linkSequence
  restartIdle()
  cableView.value=false
  try {
    let student=students.value.find(s=>s.pending_id===id || s.active_id===id || s.latest_id===id || s.pending_ids?.includes(id))
    if (!student) {
      const { request } = await getAdminRequest(id)
      if (ticket!==linkSequence || disposed) return
      student=students.value.find(s=>s.account===request.student.account)
    }
    if (!student) throw Error('没有找到对应的学员。')
    if (!profile.value && !archive.value) {
      const slot = visible.value.findIndex(s=>s.id===student.id)
      if (slot >= 0) target = position.value = slot
    }
    const swap=()=>{
      if (ticket!==linkSequence || disposed) return
      requested.value=id
      profile.value=student
    }
    if (profile.value && hangar.value && (profile.value.id!==student.id || (requested.value || profile.value.active_id)!==id)) {
      await hangar.value.switchTo(swap)
    } else swap()
  } catch(e) {
    if (ticket===linkSequence) error.value=e.message
  }
}
watch(deepLink, id=>{
  if (!initialized) return
  if (id) openRequest(id)
  else { linkSequence++; profile.value=null; requested.value=null }
})
function review(id) {
  router.replace({ name:'admin-requests', query:{ request:id, from:'orbit' } })
}
async function close() {
  ++linkSequence
  prepared.value=null
  profile.value=null
  requested.value=null
  if (route.query.request) await router.replace({name:'admin-requests'})
  await nextTick()
  trigger=null
  cardBounds.value=null
  if (archive.value) drawer.value?.restore()
  else stage.value?.focus({preventScroll:true})
}
async function fadeOut() {
  const fade=stage.value.animate?.([{opacity:1},{opacity:0,filter:'blur(12px)',scale:'1.06'}],
    {duration:340,fill:'forwards',easing:'ease-in'})
  await fade?.finished.catch(()=>{})
  if (fade) window.addEventListener('pageshow',()=>fade.cancel(),{once:true})
}
async function leavePreview(e) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return
  e.preventDefault()
  const url=e.currentTarget.href
  await fadeOut()
  window.location.assign(url)
}
async function signOut() {
  await fadeOut()
  if (previewRole) return window.location.assign(previewLink('/login'))
  await endSession()
  router.push('/login')
}
function refresh() {
  drawer.value?.load()
  menu.value=false
  load()
}
onMounted(async () => {
  load()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', keys)
  if (previewRole) timer = setInterval(() => load(true), 60000)
  try {
    const { mountCables } = await import('../orbit/cables')
    if (!disposed) {
      cables = mountCables(canvas.value, motion, paused)
      cableUnavailable.value = !cables
    }
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Cable scene unavailable', error)
    cableUnavailable.value = true
  }
  try {
    if (!disposed && window.WebGL2RenderingContext) {
      const { createProjector } = await import('../orbit/projector')
      if (!disposed) {
        // The lead card has an art portrait. Cache its 3D assembly too,
        // so opening it doesn't wait for the first GLB transfer.
        if (students.value.some(s=>s.avatar?.model==='V4-003')) {
          import('../mecha/viewer').then(m=>m.loadMecha('V4-003')).catch(()=>{})
        }
        projector = createProjector(motion, paused)
        project()
      }
    }
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Using still hologram', error)
  }
})
onUnmounted(() => {
  disposed = true
  clearInterval(timer)
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', keys)
  cables?.dispose()
  projector?.dispose()
})
</script>

<template>
  <section ref="stage" tabindex="-1" class="orbit-stage" :data-tone="category" :class="{ 'cable-view': cableView, grabbing, 'motion-on': !paused }" aria-label="学员螺旋视图"
    @pointerdown="press" @pointermove="move" @pointerleave="leave" @pointerup="release" @pointercancel="release"
    @lostpointercapture="release" @wheel="wheel">
    <div v-if="cableUnavailable" class="cable-fallback" aria-hidden="true" />
    <canvas ref="canvas" class="power-bundle" aria-hidden="true"
      @webglcontextlost="cableUnavailable=true" @webglcontextrestored="cableUnavailable=false" />
    <template v-if="cableView && !cableUnavailable">
      <button v-if="detail" aria-label="返回电缆全景" class="inspect-zone close-up" @click="detail=0" />
      <template v-else>
        <button aria-label="放大上方破口" class="inspect-zone upper" @click="detail=1" />
        <button aria-label="放大下方破口" class="inspect-zone lower" @click="detail=-1" />
      </template>
    </template>
    <Transition name="roster-back">
      <button v-if="cableView" class="restore-roster" data-control @click="showCable"><ArrowRight :size="15" /> 学员管理</button>
    </Transition>
    <div class="orbit-heading" data-control :inert="cableView">
      <h1>学员管理</h1>
      <div class="roster-filters" role="group" aria-label="学员分类" :style="{ '--group-index':highlight }">
        <i v-show="highlight>=0" class="category-marker" aria-hidden="true"/>
        <button v-for="rule in groups" :key="rule.key" :data-group="rule.key"
          :aria-pressed="category===rule.key" :disabled="!grouped.buckets[rule.key].length"
          @click="jumpTo(rule.key)">
          <ArrowRight :size="16" />{{ rule.title }}<span>{{ pad(grouped.buckets[rule.key].length) }}</span>
        </button>
      </div>
      <label class="orbit-search"><Search :size="16" />
        <input ref="searchInput" v-model="search" @focus="restartIdle" type="search" aria-label="搜索学员" placeholder="搜索学员" />
        <kbd v-if="!search">/</kbd>
      </label>
    </div>
    <div class="orbit-actions" :inert="cableView" data-control @focusout="!$event.currentTarget.contains($event.relatedTarget) && (menu=false)">
      <button class="pulse" :title="menu?'收起操作菜单':'显示操作菜单'" :aria-label="menu?'收起操作菜单':'显示操作菜单'"
        aria-controls="orbit-menu" :aria-expanded="menu" @click="restartIdle(); menu=!menu">
        <Activity :size="32" /><X class="pulse-close" :size="24" />
      </button>
      <Transition name="unfold">
        <nav v-if="menu" id="orbit-menu" class="orbit-menu" aria-label="更多操作">
          <button @click="showArchive"><ScanSearch/>申请检索</button>
          <button @click="showCable"><Cable/>电缆特写<kbd>C</kbd></button>
          <button :disabled="loading" @click="refresh"><RefreshCw/>刷新学员</button>
          <a v-if="previewRole" :href="previewLink('/student/requests/new')" @click="leavePreview"><UserRound/>切换到学生</a>
          <button @click="signOut"><LogOut/>{{ previewRole ? '退出预览' : '退出登录' }}</button>
          <small>空格{{ paused ? "继续" : "暂停" }}巡游 · 右键翻面</small>
        </nav>
      </Transition>
    </div>
    <div v-if="!cableView && (error || !current)" class="orbit-empty" data-control role="status">
      <p>{{ error || (loading ? '正在加载学员…' : students.length ? '没有匹配的学员' : '暂无学员') }}</p>
      <button v-if="error" class="button button-quiet" @click="load()">重试</button>
      <button v-else-if="!loading && students.length" class="button button-quiet" @click="search = ''">清除筛选</button>
    </div>
    <template v-else-if="!error && current">
      <button v-for="card in cards" :key="card.student.id" class="identity-card" :inert="cableView"
        :class="{ focused: card.current, rear:card.rear, away: card.student.active_id, pending: card.student.pending_id, reverse: card.student.id === flipped }"
        :style="card.style" :tabindex="card.current ? 0 : -1" :aria-hidden="!card.current"
        @contextmenu.prevent.stop="turnCard(card)" @click.left="activate($event, card)">
        <span class="float-card"><span class="card-hinge"
          @transitionstart.self="$event.currentTarget.parentNode.classList.add('flipping')"
          @transitionend.self="$event.currentTarget.parentNode.classList.remove('flipping')"
          @transitioncancel.self="$event.currentTarget.parentNode.classList.remove('flipping')">
        <span class="id-glass" :aria-hidden="card.student.id === flipped">
          <span class="holo-display" aria-hidden="true">
            <span v-if="isMachine(card.student.avatar?.model)" class="holo-slot">
              <img v-if="card.student.avatar.model==='V4-003'" class="hero-art" src="/orbit/portrait.png" alt="" draggable="false" />
              <img class="unit-still" :src="still(card.student.avatar.model)" alt="" draggable="false" />
            </span>
            <OrbitSeal v-else :seed="card.student.id" />
          </span>
          <span class="card-line">
            <span class="leave-lamp"><i />{{ card.student.pending_id ? '待审批' : card.student.active_id ? '请假中' : '未请假' }}</span>
            <span v-if="card.student.pending_id && card.student.active_id">请假中</span>
          </span>
          <strong class="id-name" :class="{long:card.student.display_name.length>4}">{{ card.student.display_name }}</strong>
          <span class="id-code">{{ card.student.account.replace(/(\d{4})(?=\d)/g, '$1 ') }}</span>
          <span class="card-base">
            <span>{{ card.student.class_name || card.student.college || '未设置班级' }}</span>
            <b v-if="isMachine(card.student.avatar?.model)">{{ machines[card.student.avatar.model].name }}　{{ card.student.avatar.model }}</b>
          </span>
        </span>
        <span class="id-glass card-back" :aria-hidden="card.student.id !== flipped">
          <span class="holo-display" aria-hidden="true"><OrbitSeal :seed="card.student.id" /></span>
          <span class="card-line"><span class="leave-lamp"><i />{{ card.student.display_name }}</span><span class="card-index">{{ card.student.account }}</span></span>
          <span class="id-label" aria-hidden="true"><i/> ACADEMIC INFO</span>
          <strong>{{ card.student.college || '未设置学院' }}</strong>
          <span class="id-class">{{ card.student.class_name || '未设置班级' }}</span>
          <span class="card-base">
            <span>{{ card.student.active_id ? '请假中' : '未请假' }} · {{ card.student.pending_id ? '有待审批申请' : card.student.latest_id ? '有申请记录' : '暂无请假记录' }}</span>
            <b>进入形象<ArrowUpRight :size="16" /></b>
          </span>
        </span>
        </span></span>
      </button>
    </template>
    <Teleport to="body">
      <Transition name="archive-slide">
        <AdminReview v-if="archive" ref="drawer" @close="archive=false" @review="review" />
      </Transition>
      <StudentProfile ref="hangar" v-if="profile || prepared" :opened="!!profile" :student="profile || prepared" :roster="students" :requested="requested" :origin="cardBounds" :trigger="trigger"
        :motion="!paused" @close="close" @review="review" @refresh="refresh" />
    </Teleport>
  </section>
</template>
