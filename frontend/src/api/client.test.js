import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { apiFetch, ApiError, clearCsrfToken } from './client'
import { createStudentRequest, getStudentRequest, listStudentRequests } from './studentRequests'
import { decideAdminRequest, getAdminRequest, listAdminRequests } from './adminRequests'

const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status,
  headers: { 'Content-Type': 'application/json' },
})

beforeEach(() => clearCsrfToken())
afterEach(() => vi.unstubAllGlobals())

describe('API client', () => {
  it('sends cookies, serializes JSON and unwraps successful data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: { value: 42 } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch('/api/example', { method: 'POST', body: { reason: '测试' } }))
      .resolves.toEqual({ value: 42 })
    expect(fetchMock).toHaveBeenCalledWith('/api/example', expect.objectContaining({
      method: 'POST',
      credentials: 'same-origin',
      body: JSON.stringify({ reason: '测试' }),
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
    }))
  })

  it('preserves server status, error code and field errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      ok: false,
      error: { code: 'validation_error', message: '请检查', fields: { reason: '太短' } },
    }, 400)))

    const error = await apiFetch('/api/example').catch((value) => value)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 400,
      code: 'validation_error',
      fields: { reason: '太短' },
    })
  })

  it('normalizes network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(apiFetch('/api/example')).rejects.toMatchObject({
      status: 0,
      code: 'network_error',
    })
  })

  it('captures a CSRF token and sends it only on write requests', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(
      jsonResponse({ ok: true, data: { csrf_token: 'token-a' } }),
    ))
    vi.stubGlobal('fetch', fetchMock)

    await apiFetch('/api/auth/me')
    await apiFetch('/api/student/requests', { method: 'POST', body: { reason: '测试' } })
    await apiFetch('/api/example')

    expect(fetchMock.mock.calls[1][1].headers['X-CSRF-Token']).toBe('token-a')
    expect(fetchMock.mock.calls[2][1].headers).not.toHaveProperty('X-CSRF-Token')
  })

  it('uses the rotated token returned by a successful write', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: { csrf_token: 'token-a' } }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: { csrf_token: 'token-b' } }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: {} }))
    vi.stubGlobal('fetch', fetchMock)

    await apiFetch('/api/auth/me')
    await apiFetch('/api/auth/login', { method: 'POST', body: {} })
    await apiFetch('/api/auth/logout', { method: 'POST' })

    expect(fetchMock.mock.calls[1][1].headers['X-CSRF-Token']).toBe('token-a')
    expect(fetchMock.mock.calls[2][1].headers['X-CSRF-Token']).toBe('token-b')
  })
})

describe('student request API', () => {
  it('builds list queries and request detail paths', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse({ ok: true, data: {} })))
    vi.stubGlobal('fetch', fetchMock)

    await listStudentRequests({ status: 'pending', page: 2, page_size: 10 })
    await getStudentRequest(15)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/student/requests?status=pending&page=2&page_size=10')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/student/requests/15')
  })

  it('posts only the editable request fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: {} }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const payload = { reason: '因家庭事务需要请假回家', start_at: '2026-11-10T09:00', end_at: '2026-11-10T18:00' }

    await createStudentRequest({ ...payload, status: 'approved' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(payload)
  })
})

describe('administrator request API', () => {
  it('builds list and detail paths', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse({ ok: true, data: {} })))
    vi.stubGlobal('fetch', fetchMock)

    await listAdminRequests({ status: 'pending', keyword: '就医', page: 2, page_size: 5 })
    await getAdminRequest(7)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/requests?status=pending&keyword=%E5%B0%B1%E5%8C%BB&page=2&page_size=5')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/admin/requests/7')
  })

  it('posts only decision and trimmed comment, ignoring forged ownership fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: {} }))
    vi.stubGlobal('fetch', fetchMock)

    await decideAdminRequest(7, {
      decision: 'approved', comment: '  同意。  ', reviewer_id: 999, student_id: 123,
    })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      decision: 'approved', comment: '同意。',
    })
  })
})
