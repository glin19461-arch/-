<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, RefreshCw, RotateCw, Search, X } from 'lucide-vue-next'
import StatusBadge from '../components/StatusBadge.vue'
import { listAdminRequests } from '../api/adminRequests'
import { formatDate } from '../utils/format'

// Secondary search across archived applications. Every result opens the
// same hangar used by the student cards, with no second decision handler.
const emit = defineEmits(['review','close'])
const dialog = ref(null)
const filterStatus = ref('pending')
const keyword = ref('')
const page = ref(1)
const requests = ref([])
const revision = ref(0)
const loading = ref(true)
const listError = ref('')
const pagination = reactive({page:1,total:0,total_pages:0})
const selectedId = ref(null)
let ticket=0, opener
const emptyText = computed(()=>{
  if (keyword.value.trim()) return '没有找到符合条件的申请'
  return filterStatus.value==='pending' ? '当前没有待审批申请' : '这个筛选下没有申请'
})

async function load() {
  const sequence=++ticket
  loading.value=true
  listError.value=''
  try {
    const data=await listAdminRequests({
      status:filterStatus.value==='all' ? '' : filterStatus.value,
      keyword:keyword.value.trim(), page:page.value, page_size:5,
    })
    if (ticket!==sequence) return
    if (page.value>1 && !data.items.length) return changePage(page.value-1)
    revision.value++
    requests.value=data.items
    Object.assign(pagination,data.pagination)
  } catch(e) {
    if (ticket===sequence) listError.value=e.message
  } finally {
    if (ticket===sequence) loading.value=false
  }
}
function changePage(value) {
  page.value=value
  load()
}
function select(id,event) {
  selectedId.value=id
  opener=event.currentTarget
  emit('review',id)
}
function restore() {
  const target=opener?.isConnected ? opener : dialog.value.querySelector('input')
  target.focus({preventScroll:true})
}
defineExpose({load,restore})
onMounted(()=>{
  dialog.value.showModal()
  dialog.value.querySelector('input').focus()
  load()
})
</script>

<template>
  <dialog ref="dialog" class="archive" aria-label="申请检索" @cancel.prevent="$emit('close')" @click.self="$emit('close')">
    <div class="review-queue">
      <div class="queue-heading">
        <div><h2>申请检索</h2><span>{{ pagination.total }} 份</span></div>
        <button class="icon-button" aria-label="刷新列表" :disabled="loading" @click="load"><RefreshCw :size="16" /></button>
        <button class="icon-button" aria-label="关闭检索" @click="$emit('close')"><X :size="20" /></button>
      </div>
    <div class="queue-tools">
      <form class="queue-search admin-search" @submit.prevent="changePage(1)"><Search :size="15" /><input v-model="keyword" placeholder="搜索学生或申请" aria-label="搜索申请"><button type="submit" aria-label="执行搜索">搜索</button></form>
      <label class="queue-filter"><span class="sr-only">筛选状态</span><select v-model="filterStatus" aria-label="筛选状态" @change="changePage(1)"><option value="pending">待审批</option><option value="approved">已通过</option><option value="rejected">已驳回</option><option value="all">全部状态</option></select><ChevronDown :size="14" /></label>
    </div>
    <div class="queue-list" :aria-busy="loading">
      <div v-if="loading && !requests.length" class="admin-state" role="status"><span class="state-spinner" /><p>正在读取申请队列</p></div>
      <div v-else-if="listError" class="admin-state admin-state-error" role="alert"><p>队列加载失败</p><small>{{ listError }}</small><button class="button button-secondary admin-retry" type="button" @click="load()"><RotateCw :size="14" /> 重新加载</button></div>
      <template v-else>
        <button v-for="request in requests" :key="revision+'-'+request.id" :disabled="loading" class="queue-item request-row" :class="{ selected: selectedId === request.id }" type="button" :data-id="request.id" @click="select(request.id, $event)">
          <span class="student-avatar">{{ request.student.display_name.slice(0, 1) }}</span>
          <span class="queue-item-content"><span class="queue-item-top"><strong>{{ request.student.display_name }}</strong><time>{{ formatDate(request.created_at) }}</time></span><span class="queue-reason">{{ request.reason }}</span><span class="queue-item-bottom"><StatusBadge :status="request.status" /><small>#{{ request.id }} · {{ request.student.account }}</small></span></span>
        </button>
        <div v-if="!requests.length" class="queue-empty"><ClipboardCheck :size="28" /><p>{{ emptyText }}</p><button v-if="filterStatus !== 'all' || keyword" type="button" @click="filterStatus = 'all'; keyword = ''; page = 1; load()">查看全部</button></div>
      </template>
    </div>
    <div class="queue-footer"><span>第 {{ pagination.page }} / {{ pagination.total_pages || 1 }} 页</span><div class="queue-pagination"><button class="icon-button" type="button" aria-label="上一页" :disabled="page <= 1" @click="changePage(page - 1)"><ChevronLeft :size="13" /></button><button class="icon-button" type="button" aria-label="下一页" :disabled="!pagination.total_pages || page >= pagination.total_pages" @click="changePage(page + 1)"><ChevronRight :size="13" /></button></div></div>
    </div>
  </dialog>
</template>

<style scoped>
.archive {
  position:fixed; inset:3dvh 2vw 3dvh auto; height:94dvh; max-height:none;
  width:min(460px,96vw); margin:0; padding:0; color:#f1eeff; border-radius:28px;
  border:1px solid #d4def04f; background:linear-gradient(145deg,#111128e8,#0a1a29dd);
  backdrop-filter:blur(20px); box-shadow:0 18px 70px #0008,inset 0 1px 1px #ffffff38;
}
.archive::backdrop { background:#01030a66; }
.archive .review-queue { background:none; border:0; padding:24px; display:flex; flex-direction:column; height:100%; }
.archive .queue-heading { justify-content:flex-start; gap:12px; }
.archive .queue-heading>div { margin-right:auto; }
.archive .queue-list { max-height:none; overflow:auto; flex:1; }
.archive .queue-item { text-align:left; padding:15px 10px; border-radius:14px; }
.archive .queue-item.selected { border-color:#b9f9f583; }
.archive .queue-reason { font-size:14px; }
.archive :is(.queue-search,.queue-filter) { border-radius:23px; }
.archive {
  background:linear-gradient(148deg,#122834ec,#0a1322f0 60%,#0a1d29ed);
  border-radius:22px 7px 22px 22px;
  border-color:#b5eef94d;
}
.archive .queue-heading h2 { letter-spacing:.11em; }
.archive-slide-enter-active,.archive-slide-leave-active {
  transition:transform .5s cubic-bezier(.19,.85,.25,1),opacity .39s;
  transform-origin:100% 5%;
}
.archive-slide-leave-active { transition-duration:.35s; pointer-events:none; }
.archive-slide-enter-from,.archive-slide-leave-to { transform:perspective(850px) translateX(108%) rotateY(-21deg) scale(.9); opacity:0; }
.archive-slide-enter-active::backdrop,.archive-slide-leave-active::backdrop { transition:opacity .39s; }
.archive-slide-enter-from::backdrop,.archive-slide-leave-to::backdrop { opacity:0; }
.archive .queue-list { transition:opacity .23s; }
.archive .queue-list[aria-busy=true] { opacity:.57; }
.archive :is(.queue-item,.queue-empty,.admin-state) { animation:queue-in .43s cubic-bezier(.15,.82,.24,1) backwards; }
.queue-item:nth-child(2) { animation-delay:50ms; }
.queue-item:nth-child(3) { animation-delay:100ms; }
.queue-item:nth-child(4) { animation-delay:150ms; }
.queue-item:nth-child(5) { animation-delay:200ms; }
@keyframes queue-in { from { opacity:0; translate:24px 9px; } }
</style>
