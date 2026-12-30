<script setup>
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref
} from 'vue'
import {
  useRoute,
  useRouter
} from 'vue-router'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound
} from 'lucide-vue-next'
import {
  canPreview, showcase, hostedPreview, previewLink
} from '../preview'
import {
  authenticate,
  endSession,
  homeForRole,
  sessionState
} from '../stores/session'

const router = useRouter(),
  route = useRoute()
const identities = [
  {
    key: 'student',
    name: '学生',
    label: 'STUDENT',
    target: '个人机库',
    color: '#8cfff1'
  },
  {
    key: 'admin',
    name: '管理员',
    label: 'ADMIN',
    target: '学员管理',
    color: '#ffbb73'
  },
]
const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
const requested = showcase ? -1 : identities.findIndex(({
  key
}) => redirect.startsWith('/' + key + '/'))
const preview = ref(canPreview && requested < 0)
const canvas = ref(),
  overlay = ref(),
  menu = ref(),
  cover = ref(),
  account = ref()
const phase = ref('idle'),
  ready = ref(false),
  fallback = ref(false)
const hover = ref(-1),
  selected = ref(0)
const role = computed(() => identities[selected.value])
const error = ref(''),
  showPassword = ref(false),
  submitting = ref(false)
const form = reactive({
  account: '',
  password: ''
})
const hint = computed(() => {
  if (hover.value < 0) return preview.value ? '' : '选择身份，使用账号登录'
  return (preview.value ? '免登录预览' : '账号登录') + '　/　' + identities[hover.value].target
})
let rig, disposed = false,
  transition = 0

function focus(i) {
  if (phase.value !== 'idle') return
  hover.value = i
  rig?.hover(i)
}

function changeMode() {
  preview.value = !preview.value
  focus(-1)
}

function showForm() {
  phase.value = 'account'
  nextTick(() => account.value?.focus({
    preventScroll: true
  }))
}
async function move(i, target) {
  const token = ++transition
  if (rig) await rig.move(i, target)
  return !disposed && token === transition
}
async function choose(i) {
  if (phase.value !== 'idle') return
  selected.value = i
  focus(i)
  error.value = ''
  phase.value = preview.value ? 'travel' : 'focus'
  if (!await move(i, preview.value ? 1 : .655)) return
  if (preview.value) window.location.assign(previewLink(homeForRole(role.value.key)))
  else showForm()
}
async function back() {
  if (submitting.value || ['idle', 'return'].includes(phase.value)) return
  phase.value = 'return'
  form.password = ''
  showPassword.value = false
  error.value = ''
  if (!await move(selected.value, 0)) return
  phase.value = 'idle'
  focus(-1)
  await nextTick()
  menu.value?.focus({
    preventScroll: true
  })
}
async function submit() {
  if (submitting.value || phase.value !== 'account') return
  error.value = ''
  if (!form.account.trim() || !form.password) {
    error.value = '请输入账号和密码。'
    return
  }
  submitting.value = true
  try {
    const user = await authenticate(form.account.trim(), form.password)
    if (user.role !== role.value.key) {
      await endSession()
      throw new Error(`该账号不是${role.value.name}账号，请切换身份后重试。`)
    }
    phase.value = 'travel'
    if (!await move(selected.value, 1)) return
    await router.push(redirect.startsWith('/' + user.role + '/') ? redirect : homeForRole(user.role))
  } catch (err) {
    phase.value = 'account'
    error.value = err.message
  } finally {
    submitting.value = false
  }
}

function keyboard(e) {
  if (e.key === 'Escape') {
    back();
    return
  }
  if (phase.value !== 'idle' || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    menu.value?.querySelectorAll('.optic')[Number(e.key === 'ArrowRight')]?.focus()
  } else if (e.code === 'Space' && !e.target.closest?.('button,a')) {
    e.preventDefault()
    if (!e.repeat) rig?.pause()
  }
}

function resetPage(e) {
  if (!e.persisted) return
  transition++
  phase.value = 'idle'
  rig?.move(-1, 0)
  focus(-1)
  cover.value.style.opacity = '0'
}

function fail() {
  fallback.value = true
  rig?.dispose()
  rig = null
  cover.value.style.opacity = '0'
}
onMounted(async () => {
  window.addEventListener('keydown', keyboard)
  window.addEventListener('pageshow', resetPage)
  if (window.WebGL2RenderingContext) {
    try {
      const {
        mountSentinel
      } = await import('../sentinel/controller')
      if (disposed) return
      rig = mountSentinel(canvas.value, {
        entry: menu.value.querySelectorAll('.optic'),
        lines: overlay.value.querySelectorAll('g'),
        cover: cover.value,
        choose,
        focus,
        fail,
      })
      rig?.hover(hover.value)
    } catch (err) {
      if (import.meta.env.DEV) console.warn('双目场景无法启动', err)
    }
  }
  if (!rig) fail()
  ready.value = true
  if (requested >= 0 && phase.value === 'idle') choose(requested)
})
onUnmounted(() => {
  disposed = true
  transition++
  rig?.dispose()
  window.removeEventListener('keydown', keyboard)
  window.removeEventListener('pageshow', resetPage)
})
</script>

<template>
  <main class="sentinel" :class="{ready,fallback}" :data-phase="phase" :style="{'--tone':role.color}">
    <canvas ref="canvas" aria-hidden="true" />
    <div class="falloff"></div>
    <div class="entry-layer" ref="menu" tabindex="-1" :inert="phase!=='idle'">
      <header>
        <div class="gate-wordmark">
          <svg viewBox="0 0 64 30" fill="currentColor" aria-hidden="true"><path d="M0 0l28 12 1 6L8 12zm64 0L36 12l-1 6 21-6zM10 15l19 6v8L17 22zm44 0-19 6v8l12-7z"/></svg>假条
        </div>
        <button v-if="canPreview && !showcase" class="gate-mode" @click="changeMode">{{preview?'账号登录':'免登录预览'}} <ArrowUpRight/></button>
      </header>
      <svg ref="overlay" class="wires" aria-hidden="true">
        <g v-for="(identity,i) in identities" :key="identity.key" :style="{color:hover===i?identity.color:'#fafcff'}"><path/><circle r="3.6"/></g>
      </svg>
      <div class="fallback-heading" v-if="fallback">选择登录身份</div>
      <button v-for="(identity,i) in identities" :key="identity.key" class="optic" :data-role="identity.key"
        :class="{engaged:hover===i}" :style="{'--eye':identity.color}"
        :aria-label="identity.name+(preview?'预览':'登录')" @focus="focus(i)" @blur="focus(-1)"
        @pointerenter="focus(i)" @pointerleave="focus(-1)" @click="choose(i)">
        <strong>{{identity.name}}端</strong><span>{{identity.label}}</span>
      </button>
      <footer>
        <p class="gate-hint" :class="{show:hint}" aria-live="polite">{{hint}}</p>
        <small v-if="showcase">{{ hostedPreview ? '免登录预览　/　请使用示例信息' : '本机演示　/　数据仅保留在当前标签页' }}</small>
        <RouterLink v-else to="/register">注册学生账号 <ArrowUpRight/></RouterLink>
      </footer>
    </div>
    <Transition name="gate-panel">
      <div v-if="phase==='account'" class="gate-auth">
        <form @submit.prevent="submit" :aria-busy="submitting" aria-labelledby="gate-title">
          <button class="gate-back" type="button" :disabled="submitting" @click="back"><ArrowLeft/> 切换身份</button>
          <p class="gate-type">{{role.label}}</p>
          <h1 id="gate-title">{{role.name}}登录</h1>
          <label>
            {{role.name}}账号
            <span><UserRound/><input ref="account" v-model="form.account" type="text" autocomplete="username" :disabled="submitting" :placeholder="role.key==='student'?'请输入学号':'请输入管理员账号'"></span>
          </label>
          <label>密码
            <span><LockKeyhole/><input v-model="form.password" :type="showPassword?'text':'password'" autocomplete="current-password" :disabled="submitting" placeholder="请输入密码">
            <button type="button" :aria-label="showPassword?'隐藏密码':'显示密码'" @click="showPassword=!showPassword"><EyeOff v-if="showPassword"/><Eye v-else/></button></span>
          </label>
          <p v-if="error||sessionState.initializationError" role="alert">{{error||sessionState.initializationError}}</p>
          <button class="gate-submit" :disabled="submitting" type="submit">{{submitting?'正在验证…':'以'+role.name+'身份进入'}} <ArrowRight/></button>
          <RouterLink v-if="role.key==='student'" to="/register">注册学生账号 <ArrowUpRight/></RouterLink>
        </form>
      </div>
    </Transition>
    <div class="eclipse" ref="cover"></div>
  </main>
</template>
