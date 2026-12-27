import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import App from './App.vue'
import { createAppRouter } from './router'
import { resetSession } from './stores/session'

const student = { id: 1, account: 'student_demo', display_name: '示例学生', role: 'student' }
const baseRequest = {
  id: 9,
  student_id: 1,
  reason: '因家庭事务需要请假回家处理',
  start_at: '2026-11-10T09:00',
  end_at: '2026-11-10T18:00',
  status: 'pending',
  submit_at: '2026-11-05T10:00:00+00:00',
  reviewer_id: null,
  review_comment: null,
  reviewed_at: null,
  created_at: '2026-11-05T10:00:00+00:00',
  updated_at: '2026-11-05T10:00:00+00:00',
}
const listData = (items = [baseRequest]) => ({
  items,
  pagination: { page: 1, page_size: 5, total: items.length, total_pages: 1 },
  counts: { all: items.length, pending: items.length, approved: 0, rejected: 0 },
})
const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status,
  headers: { 'Content-Type': 'application/json' },
})

async function mountRecords(path = '/student/requests') {
  const router = createAppRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  document.body.innerHTML = ''
  resetSession(student)
})

afterEach(() => vi.unstubAllGlobals())

describe('real student records', () => {
  it('does not refetch protected records when the session ends', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true, data: listData() }))
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper, router } = await mountRecords()
    await wrapper.get('.logout-link').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(fetchMock.mock.calls.map(([url]) => url.split('?')[0])).toEqual([
      '/api/student/requests', '/api/auth/logout',
    ])
  })

  it('focuses the dialog, supports Escape and retains the selected filter', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => jsonResponse({
      ok: true, data: url.endsWith('/9') ? { request: baseRequest } : listData(),
    })))
    const { wrapper, router } = await mountRecords()
    await wrapper.get('.bay-filters button:nth-child(2)').trigger('click')
    await flushPromises()
    await wrapper.get('.choice.record').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('.drawer-close').element)
    await wrapper.get('dialog').trigger('cancel')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('student-records')
    expect(wrapper.get('[aria-pressed="true"]').text()).toContain('待审批')
  })

  it('shows loading then renders API records and server counts', async () => {
    let resolveList
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise((resolve) => {
      resolveList = () => resolve(jsonResponse({ ok: true, data: listData() }))
    })))
    const router = createAppRouter()
    await router.push('/student/requests')
    const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })

    expect(wrapper.text()).toContain('正在读取')
    resolveList()
    await flushPromises()
    expect(wrapper.text()).toContain('因家庭事务需要请假回家处理')
    expect(wrapper.find('.bay-filters strong').text()).toBe('1')
    expect(wrapper.text()).not.toContain('演示数据')
  })

  it('sends status, keyword and page parameters to the server', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse({ ok: true, data: listData() })))
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper } = await mountRecords()
    fetchMock.mockClear()

    await wrapper.findAll('.bay-filters button')[1].trigger('click')
    await wrapper.get('.bay-search input').setValue('家庭')
    await wrapper.get('.bay-search').trigger('submit')
    await flushPromises()

    expect(fetchMock.mock.calls.at(-1)[0]).toContain('status=pending')
    expect(fetchMock.mock.calls.at(-1)[0]).toContain('keyword=%E5%AE%B6%E5%BA%AD')
    expect(fetchMock.mock.calls.at(-1)[0]).toContain('page=1')
  })

  it('opens a real detail URL and fetches that owned request', async () => {
    const detail = { ...baseRequest, review_comment: '等待审批处理。' }
    const fetchMock = vi.fn().mockImplementation((url) => {
      if (url === '/api/student/requests/9') {
        return Promise.resolve(jsonResponse({ ok: true, data: { request: detail } }))
      }
      return Promise.resolve(jsonResponse({ ok: true, data: listData() }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper, router } = await mountRecords()

    await wrapper.get('.choice.record').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/requests/9')
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/student/requests/9')).toBe(true)
    expect(wrapper.text()).toContain('等待审批处理。')

    await wrapper.get('.drawer-close').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/requests')
  })

  it('shows a request failure and retries without demo fallback', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: listData() }))
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper } = await mountRecords()

    expect(wrapper.text()).toContain('暂时无法连接服务')
    expect(wrapper.text()).toContain('重新加载')
    await wrapper.get('.records-retry').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('因家庭事务需要请假回家处理')
  })

  it('renders an empty result state and supports direct detail loading', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url) => {
      if (url === '/api/student/requests/9') {
        return Promise.resolve(jsonResponse({ ok: true, data: { request: baseRequest } }))
      }
      return Promise.resolve(jsonResponse({ ok: true, data: listData([]) }))
    }))
    const { wrapper } = await mountRecords('/student/requests/9')

    expect(wrapper.text()).toContain('还没有请假记录')
    expect(wrapper.text()).toContain(baseRequest.reason)
  })
})
