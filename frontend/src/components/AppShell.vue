<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ArrowUpRight, ClipboardList, Database, FilePlus2, Leaf, LogOut, Menu, Orbit, X } from 'lucide-vue-next'
import { vPill } from '../motion'
import { previewRole, previewLink } from '../preview'
import { endSession } from '../stores/session'

const props = defineProps({
  role: { type: String, required: true },
  user: { type: Object, required: true },
})

const route = useRoute()
const router = useRouter()
const sidebarOpen = ref(false)
const isAdmin = computed(() => props.role === 'admin')
const avatar = computed(() => props.user.display_name?.slice(0, 1) || '用')
const roleLabel = computed(() => isAdmin.value ? '管理员' : '学生')

watch(() => route.fullPath, () => { sidebarOpen.value = false })

async function signOut() {
  if (previewRole) {
    window.location.assign(previewLink('/login'))
    return
  }
  await endSession()
  await router.push('/login')
}
</script>

<template>
  <div class="app-frame" :class="{ 'admin-frame': isAdmin, 'orbit-frame': isAdmin }">
    <button v-if="sidebarOpen" class="nav-scrim" aria-label="关闭导航" @click="sidebarOpen = false" />
    <aside v-if="!isAdmin" class="sidebar" :class="{ 'sidebar-open': sidebarOpen }">
      <RouterLink class="brand-lockup" :to="isAdmin ? '/admin/requests' : '/student/requests/new'" aria-label="假条首页">
        <Orbit :size="30" class="brand-orbit" /><div><strong>假条</strong><span>LEAVE NOTE</span></div>
      </RouterLink>
      <button class="icon-button sidebar-close" aria-label="关闭导航" @click="sidebarOpen = false"><X :size="18" /></button>

      <nav class="primary-nav" aria-label="学生导航">
        <p class="nav-caption">{{ isAdmin ? '审批工作台' : '学生工作区' }}</p>
        <RouterLink to="/student/requests/new" class="nav-link"><FilePlus2 :size="18" /><span>新建申请</span><ArrowUpRight class="nav-arrow" :size="14" /></RouterLink>
        <RouterLink to="/student/requests" class="nav-link"><ClipboardList :size="18" /><span>我的记录</span><ArrowUpRight class="nav-arrow" :size="14" /></RouterLink>
      </nav>

      <div class="sidebar-editorial"><span class="editorial-index">{{ isAdmin ? 'REVIEW / 01' : 'LEAVE / 01' }}</span><p>提交申请后，可以在「我的记录」中查看审批进度。</p></div>
      <div class="sidebar-bottom">
        <div class="profile-block"><span class="profile-avatar">{{ avatar }}</span><div><strong>{{ user.display_name }}</strong><span>{{ roleLabel }} · {{ user.account }}</span></div><button class="icon-button" aria-label="退出登录" @click="signOut"><LogOut :size="16" /></button></div>
        <p class="local-note"><Database :size="12" /> {{ previewRole ? '示例数据仅保存在当前标签页' : '数据保存于本地 SQLite' }}</p>
      </div>
    </aside>

    <div class="workspace">
      <header v-if="!isAdmin" class="topbar">
          <RouterLink class="orbit-brand student-brand" to="/student/requests/new" aria-label="假条首页">
            <Orbit :size="28" :stroke-width="1.45"/><strong>假条</strong><span>LEAVE NOTE</span>
          </RouterLink>
          <nav v-pill="route.name" class="admin-modes fluid-pill student-modes" aria-label="学生导航">
            <RouterLink to="/student/requests/new" :class="{ chosen: route.name === 'student-new' }"><FilePlus2 :size="16"/>新建申请</RouterLink>
            <RouterLink to="/student/requests" :class="{ chosen: route.name !== 'student-new' }"><ClipboardList :size="16"/>我的记录</RouterLink>
          </nav>
          <div class="topbar-context"><button class="icon-button menu-button" aria-label="打开导航" @click="sidebarOpen = true"><Menu :size="19" /></button><span>{{ isAdmin ? '管理员' : '学生' }}工作区</span><span class="breadcrumb-divider">/</span><strong>{{ isAdmin ? '审批管理' : '请假申请与记录' }}</strong></div>
        <div v-if="previewRole" class="preview-controls preview-bar">
          <span class="prototype-tag">预览中</span>
          <a class="button button-quiet switch-preview" :href="previewLink(isAdmin ? '/student/requests/new' : '/admin/requests')">
            切换到{{ isAdmin ? '学生' : '管理员' }}
          </a>
          <button class="icon-button" aria-label="退出预览" title="退出预览" @click="signOut"><LogOut :size="16" /></button>
        </div>
        <div v-else class="preview-controls"><span class="prototype-tag"><Leaf :size="11" /> 本地服务已连接</span><span class="demo-data-label">同源会话 · 持久化保存</span><button class="icon-button logout-link" aria-label="退出当前账号" @click="signOut"><LogOut :size="16" /></button></div>
      </header>
      <main id="main-content" class="main-content" tabindex="-1"><slot /></main>
      <footer v-if="!isAdmin" class="status-footer"><span><i class="live-dot" /> 本地开发环境</span><span>{{ previewRole ? '本地预览 · 示例数据' : 'FLASK / SQLITE' }}</span><span>LEAVE NOTE · 2026</span></footer>
    </div>
  </div>
</template>

<style scoped>
.preview-bar { flex-shrink: 0; }
.preview-bar .prototype-tag { font-size: 12px; }
.switch-preview { min-height: 34px; padding: 0 12px; font-size: 12px; }
@media (max-width: 480px) {
  .topbar:has(.preview-bar) { padding-inline: 12px; gap: 5px; }
  .topbar:has(.preview-bar) .topbar-context strong { display: none; }
}
</style>
