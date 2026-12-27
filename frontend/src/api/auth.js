import { apiFetch } from './client'

export async function getCurrentUser() {
  const data = await apiFetch('/api/auth/me')
  return data.user
}

export async function login(account, password) {
  const data = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { account, password },
  })
  return data.user
}

export async function logout() {
  await apiFetch('/api/auth/logout', { method: 'POST' })
}
