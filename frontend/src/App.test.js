import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import App from './App.vue'
import { createAppRouter } from './router'
import { resetSession } from './stores/session'

const student = {
  id: 1,
  account: 'student_demo',
  display_name: '示例学生',
  role: 'student',
}

const future = new Date(Date.now() + 48 * 60 * 60 * 1000)
const toInput = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date).reduce((result, part) => ({ ...result, [part.type]: part.value }), {})
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`
}

const leaveRequest = {
  id: 9,
  student_id: 1,
  reason: '因家庭事务需要请假回家处理',
  start_at: toInput(future),
  end_at: toInput(new Date(future.getTime() + 8 * 60 * 60 * 1000)),
  status: 'pending',
  submit_at: '2026-11-05T10:00:00+00:00',
  reviewer_id: null,
  review_comment: null,
  reviewed_at: null,
  created_at: '2026-11-05T10:00:00+00:00',
  updated_at: '2026-11-05T10:00:00+00:00',
}

const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status,
  headers: { 'Content-Type': 'application/json' },
})

async function mountAt(path) {
  const router = createAppRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, {
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  document.body.innerHTML = ''
  resetSession(student)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function chooseAccount(wrapper, role = 'student') {
  const mode = wrapper.find('.gate-mode')
  if (mode.exists() && mode.text().includes('账号登录')) await mode.trigger('click')
  await wrapper.get(`.optic[data-role="${role}"]`).trigger('click')
  await flushPromises()
}

describe('real authentication and role routing', () => {
  it('shows the two eyes at the anonymous root without prefilling either role', async () => {
    resetSession(null)
    const { wrapper, router } = await mountAt('/')
    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(wrapper.findAll('.optic').map(el => el.attributes('data-role'))).toEqual(['student','admin'])
    expect(wrapper.find('.gate-auth').exists()).toBe(false)
    wrapper.unmount()
  })

  it('redirects an anonymous visitor to login with a safe return path', async () => {
    resetSession(null)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: { user: null } })))
    const { router } = await mountAt('/student/requests')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/student/requests')
  })

  it('logs in through the API and displays the authenticated student', async () => {
    resetSession(null)
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: { user: student } }))
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper, router } = await mountAt('/login')
    await chooseAccount(wrapper)

    await wrapper.get('input[type="text"]').setValue('student_demo')
    await wrapper.get('input[type="password"]').setValue('local-secret')
    await wrapper.get('button[type="submit"]').trigger('submit')
    await flushPromises()

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      account: 'student_demo', password: 'local-secret',
    })
    expect(router.currentRoute.value.path).toBe('/student/requests/new')
    expect(wrapper.text()).toContain('示例学生')
    expect(wrapper.text()).not.toContain('本地演示 · 不会实际保存')
  })

  it('shows the server login error without clearing entered credentials', async () => {
    resetSession(null)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      ok: false,
      error: { code: 'invalid_credentials', message: '账号或密码不正确。' },
    }, 401)))
    const { wrapper, router } = await mountAt('/login')
    await chooseAccount(wrapper)

    await wrapper.get('input[type="text"]').setValue('student_demo')
    await wrapper.get('input[type="password"]').setValue('wrong-password')
    await wrapper.get('button[type="submit"]').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('账号或密码不正确。')
    expect(wrapper.get('input[type="text"]').element.value).toBe('student_demo')
    expect(wrapper.get('input[type="password"]').element.value).toBe('wrong-password')
    expect(router.currentRoute.value.name).toBe('login')
  })

  it('gates both eyes without WebGL and closes the login before switching role', async () => {
    resetSession(null)
    const { wrapper } = await mountAt('/login')
    expect(wrapper.findAll('.optic')).toHaveLength(2)
    expect(wrapper.find('.gate-auth').exists()).toBe(false)
    await chooseAccount(wrapper, 'admin')
    expect(wrapper.get('#gate-title').text()).toBe('管理员登录')
    await wrapper.get('[autocomplete=current-password]').setValue('never-transfer')
    await wrapper.get('.gate-back').trigger('click')
    await flushPromises()
    await chooseAccount(wrapper)
    expect(wrapper.get('#gate-title').text()).toBe('学生登录')
    expect(wrapper.get('[autocomplete=current-password]').element.value).toBe('')
    wrapper.unmount()
  })

  it('opens the correct account panel for a protected URL and refuses mismatched roles', async () => {
    resetSession(null)
    const fetchMock=vi.fn(async url=>jsonResponse({ok:true,data:{user:url.endsWith('/login')?student:null}}))
    vi.stubGlobal('fetch',fetchMock)
    const { wrapper,router }=await mountAt('/login?redirect=%2Fadmin%2Frequests')
    expect(wrapper.get('#gate-title').text()).toBe('管理员登录')
    await wrapper.get('[autocomplete=username]').setValue(student.account)
    await wrapper.get('[autocomplete=current-password]').setValue('mock-only')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fetchMock.mock.calls.at(-1)[0]).toBe('/api/auth/logout')
    expect(wrapper.get('[role=alert]').text()).toContain('不是管理员账号')
    expect(router.currentRoute.value.name).toBe('login')
    wrapper.unmount()
  })

  it('prevents a student from opening the admin workspace', async () => {
    const { router } = await mountAt('/admin/requests')
    expect(router.currentRoute.value.path).toBe('/student/requests/new')
  })

  it('logs out through the API and returns to login', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: { user: null } }))
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper, router } = await mountAt('/student/requests/new')

    await wrapper.find('.logout-link').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }))
    expect(router.currentRoute.value.name).toBe('login')
  })
})

describe('real student submission', () => {
  function mockSuccessfulSubmission() {
    const fetchMock = vi.fn().mockImplementation((url, options = {}) => {
      if (url === '/api/student/requests' && options.method === 'POST') {
        return Promise.resolve(jsonResponse({ ok: true, data: { request: leaveRequest } }, 201))
      }
      if (url === '/api/student/requests/9') {
        return Promise.resolve(jsonResponse({ ok: true, data: { request: leaveRequest } }))
      }
      return Promise.resolve(jsonResponse({ ok: true, data: {
        items: [leaveRequest],
        pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
        counts: { all: 1, pending: 1, approved: 0, rejected: 0 },
      } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  async function fillValidForm(wrapper) {
    await wrapper.get('#startTime').setValue(leaveRequest.start_at)
    await wrapper.get('#endTime').setValue(leaveRequest.end_at)
    await wrapper.get('#reason').setValue(leaveRequest.reason)
    await wrapper.get('.request-form').trigger('submit')
    expect(wrapper.get('.check-pane').text()).toContain('确认并提交申请')
    expect(fetch).not.toHaveBeenCalled()
  }

  it('persists a pending request and navigates to its real detail URL', async () => {
    const fetchMock = mockSuccessfulSubmission()
    const { wrapper, router } = await mountAt('/student/requests/new')
    await fillValidForm(wrapper)
    await wrapper.get('.request-form').trigger('submit')
    await flushPromises()

    const createCall = fetchMock.mock.calls.find(([url, options]) => url === '/api/student/requests' && options?.method === 'POST')
    expect(JSON.parse(createCall[1].body)).toEqual({
      reason: leaveRequest.reason,
      start_at: leaveRequest.start_at,
      end_at: leaveRequest.end_at,
    })
    expect(router.currentRoute.value.path).toBe('/student/requests/9')
    expect(wrapper.text()).toContain('因家庭事务需要请假回家处理')
    expect(wrapper.text()).toContain('待审批')
  })

  it('maps server field errors and preserves the entire form', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      ok: false,
      error: {
        code: 'validation_error', message: '请检查提交的信息。',
        fields: { reason: '请假事由需为 5～500 个字符。' },
      },
    }, 400)))
    const { wrapper, router } = await mountAt('/student/requests/new')
    await fillValidForm(wrapper)
    await wrapper.get('.request-form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('请假事由需为 5～500 个字符。')
    expect(wrapper.get('#reason').element.value).toBe(leaveRequest.reason)
    expect(wrapper.get('#startTime').element.value).toBe(leaveRequest.start_at)
    expect(router.currentRoute.value.path).toBe('/student/requests/new')
  })

  it('locks the form and prevents duplicate submissions while saving', async () => {
    let resolveCreate
    const fetchMock = vi.fn().mockImplementation(() => new Promise((resolve) => {
      resolveCreate = () => resolve(jsonResponse({ ok: true, data: { request: leaveRequest } }, 201))
    }))
    vi.stubGlobal('fetch', fetchMock)
    const { wrapper } = await mountAt('/student/requests/new')
    await fillValidForm(wrapper)

    await wrapper.get('.request-form').trigger('submit')
    await wrapper.get('.request-form').trigger('submit')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(wrapper.get('#reason').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.check-pane .primary').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('正在保存')
    resolveCreate()
    await flushPromises()
  })
})
