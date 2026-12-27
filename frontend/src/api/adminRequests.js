import { apiFetch } from './client'

export function listStudents(conditional) {
  return apiFetch('/api/admin/students', {conditional})
}

export function listAdminRequests(params = {}) {
  const query = new URLSearchParams()
  for (const key of ['status', 'keyword', 'page', 'page_size']) {
    if (params[key] !== undefined && params[key] !== '') query.set(key, params[key])
  }
  const suffix = query.toString() ? `?${query}` : ''
  return apiFetch(`/api/admin/requests${suffix}`)
}

export function getAdminRequest(id) {
  return apiFetch(`/api/admin/requests/${id}`)
}

export function decideAdminRequest(id, payload) {
  return apiFetch(`/api/admin/requests/${id}/decision`, {
    method: 'POST',
    body: {
      decision: payload.decision,
      comment: typeof payload.comment === 'string' ? payload.comment.trim() : '',
    },
  })
}
