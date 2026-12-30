import { previewRole, hostedPreview } from '../preview'

export class ApiError extends Error {
  constructor(message, status, code, fields = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

let csrfToken = null

export function clearCsrfToken() {
  csrfToken = null
}

export async function apiFetch(path, options = {}) {
  if (hostedPreview && !previewRole) {
    if (path === '/api/auth/me') return { user: null }
    throw new ApiError('在线预览仅使用示例数据。', 403, 'preview_only')
  }
  if ((hostedPreview || import.meta.env.DEV || import.meta.env.MODE === 'showcase') && previewRole) {
    const { previewRequest } = await import('../data/previewApi')
    return previewRequest(previewRole, path, options)
  }
  const { body, headers = {}, conditional, ...rest } = options
  const method = (rest.method || 'GET').toUpperCase()
  const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method)
  let response
  try {
    response = await fetch(path, {
      ...rest,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(isWrite && csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        ...(conditional?.tag ? { 'If-None-Match': conditional.tag } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new ApiError('暂时无法连接服务，请稍后重试。', 0, 'network_error')
  }

  if (response.status === 304 && conditional?.tag) return conditional.data
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload?.ok) {
    throw new ApiError(
      payload?.error?.message || `请求失败（${response.status}）。`,
      response.status,
      payload?.error?.code || 'http_error',
      payload?.error?.fields || {},
    )
  }
  if (typeof payload.data?.csrf_token === 'string') {
    csrfToken = payload.data.csrf_token
  }
  if (conditional && method==='GET') {
    conditional.tag = response.headers?.get('ETag')
    conditional.data = payload.data
  }
  return payload.data
}
