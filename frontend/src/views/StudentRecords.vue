<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, ChevronRight, RotateCw, Search, X } from 'lucide-vue-next'
import { useVisibleRefresh } from '../stores/visibleRefresh'
import { previewRole, previewLink } from '../preview'
import { scenes } from '../character/catalog'
import RollingNumber from '../components/RollingNumber.vue'
import { getStudentRequest, listStudentRequests } from '../api/studentRequests'
import { sessionState } from '../stores/session'
import { campusDate, formatDate, formatRange, formatTime as formatDateTime } from '../utils/format'

function formatRequestId(id) {
  return `LR-${String(id).padStart(6, '0')}`
}

const emit=defineEmits(['pose'])
const route = useRoute()
const router = useRouter()
const activeFilter = ref('all')
const keyword = ref('')
const appliedKeyword = ref('')
const now = ref(Date.now())
const syncError = ref('')
const page = ref(1)
const pageSize = 5
const records = ref([])
const loading = ref(true)
const listError = ref('')
const pagination = reactive({ page: 1, page_size: pageSize, total: 0, total_pages: 0 })
const counts = reactive({ all: 0, pending: 0, approved: 0, rejected: 0 })
const selectedRequest = ref(null)
const detailLoading = ref(false)
const detailError = ref('')
let listSequence = 0
let detailSequence = 0

const filters = [
  { key: 'all', label: '全部申请' },
  { key: 'pending', label: '待审批' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '已驳回' },
]
const states={pending:'待审批',approved:'已通过',rejected:'已驳回'}
const active=computed(()=>selectedRequest.value || (route.params.id
  ? records.value.find(item=>item.id===route.params.id)
  : records.value[0]))
watch(()=>active.value?.scene,scene=>emit('pose',scene||'',false),{immediate:true})
function currentlyAway(item) {
  return item.status==='approved' && campusDate(item.startAt)<=now.value && now.value<campusDate(item.endAt)
}
const review = computed(() => {
  if (!selectedRequest.value || selectedRequest.value.status === 'pending') return null
  return {
    status: selectedRequest.value.status,
    comment: selectedRequest.value.reviewComment,
    reviewerName: selectedRequest.value.reviewer_name || '审批人',
    reviewedAt: selectedRequest.value.reviewedAt,
  }
})
const emptyTitle = computed(() => activeFilter.value === 'all' && !appliedKeyword.value
  ? '还没有请假记录'
  : '没有找到符合条件的申请')

function presentRequest(request) {
  return {
    ...request,
    id: String(request.id),
    studentName: sessionState.user?.display_name || '当前学生',
    studentAccount: sessionState.user?.account || '',
    startAt: request.start_at,
    endAt: request.end_at,
    submitAt: request.submit_at,
    reviewComment: request.review_comment,
    reviewedAt: request.reviewed_at,
  }
}

async function loadRecords(background = false) {
  const sequence = ++listSequence
  if(!background){
    loading.value = true
    listError.value = ''
  }
  try {
    const data = await listStudentRequests({
      status: activeFilter.value === 'all' ? '' : activeFilter.value,
      keyword: appliedKeyword.value,
      page: page.value,
      page_size: pageSize,
    })
    if (sequence !== listSequence) return
    listError.value = ''
    syncError.value = ''
    if (page.value > 1 && !data.items.length) {
      page.value = Math.max(1,data.pagination.total_pages)
      return loadRecords(background)
    }
    records.value = data.items.map(presentRequest)
    Object.assign(pagination, data.pagination)
    Object.assign(counts, data.counts || { all: data.pagination.total, pending: 0, approved: 0, rejected: 0 })
  } catch (error) {
    if (sequence !== listSequence) return
    if(background && records.value.length && ![401,403].includes(error.status)){
      syncError.value = '更新中断，当前显示上次结果。'
      return
    }
    records.value = []
    listError.value = error.message
  } finally {
    if (sequence === listSequence) loading.value = false
  }
}

function selectFilter(key) {
  if(route.params.id) closeDetail()
  activeFilter.value = key
  page.value = 1
  loadRecords()
}

function searchRecords() {
  if(route.params.id) closeDetail()
  appliedKeyword.value = keyword.value.trim()
  page.value = 1
  loadRecords()
}

function changePage(nextPage) {
  if (nextPage < 1 || (pagination.total_pages && nextPage > pagination.total_pages)) return
  if(route.params.id) closeDetail()
  page.value = nextPage
  loadRecords()
}

async function loadDetail(id, background = false) {
  const sequence = ++detailSequence
  if(!background){
    selectedRequest.value = null
    detailError.value = ''
    detailLoading.value = !!id
  }
  if (!id) return
  try {
    const data = await getStudentRequest(id)
    if (sequence !== detailSequence) return
    detailError.value = ''
    selectedRequest.value = presentRequest(data.request)
  } catch (error) {
    if(sequence!==detailSequence)return
    if(background && ![401,403,404].includes(error.status)){
      syncError.value='更新中断，当前显示上次结果。'
      return
    }
    selectedRequest.value = null
    detailError.value = error.message
  } finally {
    if (sequence === detailSequence) detailLoading.value = false
  }
}

let opener
const vDialog = {
  mounted(el) { el.querySelector('.drawer-close').focus({ preventScroll:true }) }
}

function restoreFocus() {
  if (route.params.id) return
  const target = opener?.isConnected ? opener : document.querySelector('.rail-heading h2')
  target?.focus({ preventScroll: true })
  opener = null
}

function openRequest(request, event) {
  opener = event.currentTarget
  router.push({ name: 'student-request-detail', params: { id: request.id } })
}

function closeDetail() {
  router.push({ name: 'student-records' })
}

async function synchronise(){
  now.value=Date.now()
  if(loading.value || detailLoading.value || !sessionState.user)return
  const detailTicket=detailSequence
  await loadRecords(true)
  if(detailTicket===detailSequence && route.params.id && selectedRequest.value?.status==='pending'){
    await loadDetail(route.params.id,true)
  }
}

onMounted(()=>loadRecords())
useVisibleRefresh(synchronise)
onUnmounted(()=>{listSequence++;detailSequence++})
watch(() => route.params.id, (id,prev)=>{
  loadDetail(id)
  if(!id && prev) restoreFocus()
}, { immediate:true,flush:'post' })
</script>
<template>
  <section class="bay-records">
    <aside class="port">
      <div class="rail-heading"><small>ARCHIVE</small><h2 tabindex="-1">我的记录</h2></div>
      <form class="bay-search" @submit.prevent="searchRecords">
        <input type="search" placeholder="搜索事由或编号" v-model="keyword" aria-label="搜索请假记录">
        <button type="submit" aria-label="搜索"><Search/></button>
      </form>
      <div class="bay-filters" role="group" aria-label="按状态筛选">
        <button v-for="filter in filters" :key="filter.key" :aria-pressed="activeFilter===filter.key" @click="selectFilter(filter.key)">
          {{filter.label}} <strong><RollingNumber :value="counts[filter.key]"/></strong>
        </button>
      </div>
      <button v-if="syncError" type="button" class="sync-error" @click="synchronise">{{syncError}} 重试</button>
      <p v-if="loading" role="status">正在读取你的请假记录</p>
      <div v-else-if="listError" role="alert">{{listError}}<button class="secondary records-retry" @click="loadRecords()"><RotateCw/> 重新加载</button></div>
      <p v-else-if="!records.length">{{emptyTitle}}</p>
      <div v-else class="choices">
        <button v-for="(item,i) in records" :key="item.id" class="choice record" :data-status="item.status" :style="{'--order':i}"
          :aria-current="active?.id===item.id" @click="openRequest(item,$event)">
          <span><em>{{scenes[item.scene]?.name || item.reason}}</em><small>{{formatRequestId(item.id)}}</small></span><b>{{states[item.status]}}</b>
        </button>
      </div>
      <div v-if="pagination.total_pages>1" class="row">
        <button aria-label="上一页" :disabled="page<=1" @click="changePage(page-1)"><ChevronLeft/></button>
        {{page}} / {{pagination.total_pages}}
        <button aria-label="下一页" :disabled="page>=pagination.total_pages" @click="changePage(page+1)"><ChevronRight/></button>
      </div>
    </aside>
    <aside class="glass">
      <dialog v-if="route.params.id" open v-dialog class="pane" aria-label="请假申请详情" @cancel.prevent="closeDetail" @keydown.esc.prevent.stop="closeDetail">
        <div class="bar"><h2>申请详情</h2><button class="drawer-close" aria-label="关闭详情" @click="closeDetail"><X/></button></div>
        <p v-if="detailLoading">正在读取申请详情…</p>
        <div v-else-if="detailError" role="alert">{{detailError}}<button class="secondary" @click="loadDetail(route.params.id)">重新加载</button></div>
        <template v-else-if="selectedRequest">
          <div class="row">{{formatRequestId(selectedRequest.id)}} <small>{{selectedRequest.studentName}}</small></div>
          <p v-if="route.query.created && selectedRequest.status==='pending'" class="saved" role="status">申请已提交</p>
          <div class="line">请假时间 <small>北京时间</small></div>
          <p>{{formatRange(selectedRequest.startAt,selectedRequest.endAt)}}</p>
          <div class="line">请假事由 <small>{{scenes[selectedRequest.scene]?.name}}</small></div>
          <p class="prose">{{selectedRequest.reason}}</p>
          <div class="result" :key="selectedRequest.status" role="status" :data-status="selectedRequest.status">
            <strong>{{states[selectedRequest.status]}}{{currentlyAway(selectedRequest)?' · 请假中':''}}</strong>
            <p>{{selectedRequest.reviewComment || (review?'审批人未填写意见。':'申请已送达，等待管理员审批。')}}</p>
            <p v-if="review">{{review.reviewerName}} {{review.reviewedAt?formatDate(review.reviewedAt)+' '+formatDateTime(review.reviewedAt):''}}</p>
          </div>
          <div class="note">提交于 {{formatDate(selectedRequest.submitAt)}} {{formatDateTime(selectedRequest.submitAt)}}</div>
          <a v-if="previewRole && selectedRequest.status==='pending'" class="primary" :href="previewLink(route.query.created?'/admin/requests?focus=me':'/admin/requests?request='+selectedRequest.id)">在管理端定位我的卡片</a>
          <RouterLink class="secondary" to="/student/requests/new">返回请假申请</RouterLink>
        </template>
      </dialog>
      <div v-else class="pane">
        <div class="bar"><h2>最近申请</h2><small>共 {{pagination.total}} 条</small></div>
        <template v-if="active">
          <div class="line">{{formatRequestId(active.id)}}</div>
          <p>{{formatRange(active.startAt,active.endAt)}}</p>
          <div class="result" :data-status="active.status">
            <strong>{{states[active.status]}}{{currentlyAway(active)?' · 请假中':''}}</strong>
            <p class="prose">{{active.reason}}</p>
          </div>
          <button class="primary" @click="openRequest(active,$event)">查看详情<ChevronRight/></button>
        </template>
        <RouterLink to="/student/requests/new" class="secondary">新建请假申请</RouterLink>
      </div>
    </aside>
  </section>
</template>
