import { apiFetch } from './client'

export function listStudentRequests(params = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value))
    }
  })
  const suffix = query.size ? `?${query.toString()}` : ''
  return apiFetch(`/api/student/requests${suffix}`)
}

export function createStudentRequest(payload) {
  return apiFetch('/api/student/requests', {
    method: 'POST',
    body: {
      reason: payload.reason,
      start_at: payload.start_at,
      end_at: payload.end_at,
      ...(payload.scene ? { scene: payload.scene } : {}),
    },
  })
}

export function getStudentRequest(requestId) {
  return apiFetch(`/api/student/requests/${encodeURIComponent(requestId)}`)
}
