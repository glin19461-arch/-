import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, enableAutoUnmount, DOMWrapper } from '@vue/test-utils'
import StudentOrbit from './views/StudentOrbit.vue'
import AdminReview from './views/AdminReview.vue'
import { createAppRouter } from './router'
import { resetSession } from './stores/session'

enableAutoUnmount(afterEach)
vi.mock('./orbit/cables',()=>({mountCables:()=>null}))
const admin = { id: 2, account: 'admin', display_name: '示例管理员', role: 'admin' }
const pendingRequest = {
  id: 7,
  student_id: 1,
  reason: '因校外就医需要临时请假',
  start_at: '2026-11-12T09:00',
  end_at: '2026-11-12T18:00',
  status: 'pending',
  submit_at: '2026-11-05T10:00:00+00:00',
  reviewer_id: null,
  review_comment: null,
  reviewed_at: null,
  created_at: '2026-11-05T10:00:00+00:00',
  updated_at: '2026-11-05T10:00:00+00:00',
  student: {
    id: 1, account: 'student_demo', display_name: '示例学生',
    college: '示例学院', class_name: '软件工程示例班',
  },
  reviewer: null,
}
const approvedRequest = {
  ...pendingRequest,
  status: 'approved',
  reviewer_id: 2,
  review_comment: '同意，请按时返校。',
  reviewed_at: '2026-11-05T12:00:00+00:00',
  reviewer: { id: 2, account: 'admin', display_name: '示例管理员' },
}
const pagination = { page: 1, page_size: 5, total: 1, total_pages: 1 }
const counts = { all: 1, pending: 1, approved: 0, rejected: 0 }
const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status,
  headers: { 'Content-Type': 'application/json' },
})
const listData = (items = [pendingRequest], pageData = pagination, countData = counts) => ({
  items, pagination: pageData, counts: countData,
})

async function mountAt(path = '/admin/requests') {
  const router = createAppRouter()
  await router.push(path)
  await router.isReady()
  const fetchLocal = window.fetch
  vi.stubGlobal('fetch',vi.fn((url,options)=>{
    if (url==='/api/admin/students') return Promise.resolve(jsonResponse({ok:true,data:{items:[
      {...pendingRequest.student,pending_id:7,pending_ids:[7],latest_id:7},
    ]}}))
    return fetchLocal(url,options)
  }))
  const wrapper = mount(StudentOrbit, {
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  if (!router.currentRoute.value.query.request) {
    await wrapper.get('.pulse').trigger('click')
    await wrapper.get('.orbit-menu button').trigger('click')
    await flushPromises()
  }
  return { wrapper: new DOMWrapper(document.body), router }
}

function mockQueue() {
  const fetchMock = vi.fn().mockImplementation((url, options = {}) => {
    if (options.method === 'POST') {
      return Promise.resolve(jsonResponse({ ok: true, data: { request: approvedRequest } }))
    }
    if (url === '/api/admin/requests/7') {
      return Promise.resolve(jsonResponse({ ok: true, data: { request: pendingRequest } }))
    }
    return Promise.resolve(jsonResponse({ ok: true, data: listData() }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  document.body.innerHTML = ''
  Object.assign(pendingRequest, {
    status: 'pending', reviewer_id: null, review_comment: null, reviewed_at: null, reviewer: null,
  })
  HTMLDialogElement.prototype.showModal = function(){ this.open=true }
  resetSession(admin)
})
afterEach(() => { delete HTMLDialogElement.prototype.showModal; vi.unstubAllGlobals() })

describe('real administrator queue', () => {
  it('loads pending requests by default and opens a real detail URL', async () => {
    const fetchMock = mockQueue()
    const { wrapper, router } = await mountAt()

    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/requests?status=pending&page=1&page_size=5')
    expect(wrapper.text()).toContain(pendingRequest.reason)
    expect(wrapper.text()).toContain('student_demo')
    expect(wrapper.text()).not.toContain('本地演示')

    await wrapper.get('.request-row').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.request).toBe('7')
    expect(wrapper.get('.hangar').classes()).toContain('needs-review')
    expect(wrapper.get('.manifest').text()).toContain('示例学院')
    expect(wrapper.get('.manifest').text()).toContain(pendingRequest.reason)

    await wrapper.get('.return-orbit').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.request).toBeUndefined()
  })

  it('omits the status parameter when displaying all requests', async () => {
    const fetchMock = mockQueue()
    const { wrapper } = await mountAt()
    await wrapper.get('.queue-filter select').setValue('all')
    await flushPromises()
    expect(fetchMock.mock.calls.at(-1)[0]).toBe('/api/admin/requests?page=1&page_size=5')
  })

  it('moves keyboard focus into the review and back to the selected row', async () => {
    mockQueue()
    const { wrapper } = await mountAt()
    const row = wrapper.get('.request-row')
    await row.trigger('click')
    await flushPromises()
    const panel = wrapper.get('.return-orbit')
    expect(document.activeElement).toBe(panel.element)
    await wrapper.get('.hangar').trigger('cancel')
    await flushPromises()
    expect(document.activeElement).toBe(row.element)
  })

  it('delegates filters, search and pagination to the server', async () => {
    const fetchMock = mockQueue()
    const { wrapper } = await mountAt()
    await wrapper.get('.queue-filter select').setValue('approved')
    await flushPromises()
    expect(fetchMock.mock.calls.at(-1)[0]).toContain('status=approved')

    await wrapper.get('.admin-search input').setValue('就医')
    await wrapper.get('.admin-search').trigger('submit')
    await flushPromises()
    expect(fetchMock.mock.calls.at(-1)[0]).toContain('keyword=%E5%B0%B1%E5%8C%BB')
    expect(fetchMock.mock.calls.at(-1)[0]).toContain('page=1')
  })

  it('shows loading, request failure and a real empty result', async () => {
    let resolveList
    const fetchMock = vi.fn().mockImplementation(() => new Promise(resolve => { resolveList = resolve }))
    vi.stubGlobal('fetch', fetchMock)
    const router = createAppRouter()
    await router.push('/admin/requests')
    await router.isReady()
    const wrapper = mount(AdminReview, { global: { plugins: [router] } })
    expect(wrapper.text()).toContain('正在读取申请队列')
    resolveList(jsonResponse({ ok: false, error: { code: 'server_error', message: '数据库暂时不可用。' } }, 500))
    await flushPromises()
    expect(wrapper.text()).toContain('队列加载失败')
    expect(wrapper.text()).toContain('数据库暂时不可用。')

    fetchMock.mockResolvedValue(jsonResponse({ ok: true, data: listData([], {
      page: 1, page_size: 5, total: 0, total_pages: 0,
    }, { all: 0, pending: 0, approved: 0, rejected: 0 }) }))
    await wrapper.get('.admin-retry').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('当前没有待审批申请')
  })
})

describe('administrator decision', () => {
  it('requires a rejection comment without sending an API request', async () => {
    const fetchMock = mockQueue()
    const { wrapper } = await mountAt('/admin/requests?request=7')

    await wrapper.get('.reject').trigger('click')
    await wrapper.get('.decision-form .negative').trigger('click')
    expect(wrapper.text()).toContain('驳回申请时必须填写审批意见。')
    expect(fetchMock.mock.calls.some(call => call[1]?.method === 'POST')).toBe(false)
  })

  it('locks duplicate submission and renders the returned reviewer and result', async () => {
    let resolveDecision
    const fetchMock = vi.fn().mockImplementation((url, options = {}) => {
      if (options.method === 'POST') {
        return new Promise(resolve => { resolveDecision = resolve })
      }
      if (url === '/api/admin/requests/7') {
        return Promise.resolve(jsonResponse({ ok: true, data: { request: pendingRequest } }))
      }
      return Promise.resolve(jsonResponse({ ok: true, data: listData() }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper } = await mountAt('/admin/requests?request=7')
    await wrapper.get('.approve').trigger('click')
    await wrapper.get('#approval-note').setValue('同意，请按时返校。')

    const approveButton = wrapper.get('.decision-form .approve')
    await approveButton.trigger('click')
    expect(approveButton.attributes('disabled')).toBeDefined()
    await approveButton.trigger('click')
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(1)
    const decisionCall = fetchMock.mock.calls.find(call => call[1]?.method === 'POST')
    expect(JSON.parse(decisionCall[1].body)).toEqual({
      decision: 'approved', comment: '同意，请按时返校。',
    })

    resolveDecision(jsonResponse({ ok: true, data: { request: approvedRequest } }))
    await flushPromises()
    expect(wrapper.text()).toContain('审批结果已保存')
    expect(wrapper.get('.decision-note').text()).toContain('示例管理员')
    expect(wrapper.get('.decision-note').text()).toContain('同意，请按时返校。')
    expect(window.fetch.mock.calls.filter(call => call[0]==='/api/admin/students')).toHaveLength(2)
  })

  it('preserves the comment on a 400 field error', async () => {
    const fetchMock = mockQueue()
    fetchMock.mockImplementation((url, options = {}) => {
      if (options.method === 'POST') {
        return Promise.resolve(jsonResponse({ ok: false, error: {
          code: 'validation_error', message: '请检查审批意见。', fields: { comment: '请补充具体驳回原因。' },
        } }, 400))
      }
      if (url === '/api/admin/requests/7') {
        return Promise.resolve(jsonResponse({ ok: true, data: { request: pendingRequest } }))
      }
      return Promise.resolve(jsonResponse({ ok: true, data: listData() }))
    })
    const { wrapper } = await mountAt('/admin/requests?request=7')
    await wrapper.get('.reject').trigger('click')
    await wrapper.get('#approval-note').setValue('信息不完整')
    await wrapper.get('.decision-form .negative').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('请补充具体驳回原因。')
    expect(wrapper.get('#approval-note').element.value).toBe('信息不完整')
  })

  it('shows a 409 conflict and refreshes instead of overwriting the first result', async () => {
    let conflicted = false
    const fetchMock = vi.fn().mockImplementation((url, options = {}) => {
      if (options.method === 'POST') {
        conflicted = true
        return Promise.resolve(jsonResponse({ ok: false, error: {
          code: 'invalid_state', message: '该申请已处理，请刷新后查看最新状态。',
        } }, 409))
      }
      if (url === '/api/admin/requests/7') {
        return Promise.resolve(jsonResponse({ ok: true, data: { request: conflicted ? approvedRequest : pendingRequest } }))
      }
      return Promise.resolve(jsonResponse({ ok: true, data: listData([approvedRequest], pagination, {
        all: 1, pending: 0, approved: 1, rejected: 0,
      }) }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper } = await mountAt('/admin/requests?request=7')
    await wrapper.get('.approve').trigger('click')
    await wrapper.get('.decision-form .approve').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('该申请已处理，请刷新后查看最新状态。')
    expect(wrapper.get('.decision-note').text()).toContain('同意，请按时返校。')
    expect(fetchMock.mock.calls.filter(call => call[0] === '/api/admin/requests/7').length).toBe(2)
  })
})
