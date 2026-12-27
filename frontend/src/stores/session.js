import { reactive } from 'vue'
import { getCurrentUser, login as loginRequest, logout as logoutRequest } from '../api/auth'

export const sessionState = reactive({
  user: null,
  initialized: false,
  busy: false,
  initializationError: '',
})

let initializationPromise = null

export async function initializeSession() {
  if (sessionState.initialized) return sessionState.user
  if (initializationPromise) return initializationPromise

  sessionState.busy = true
  sessionState.initializationError = ''
  initializationPromise = getCurrentUser()
    .then((user) => {
      sessionState.user = user
      sessionState.initialized = true
      return user
    })
    .catch((error) => {
      sessionState.user = null
      sessionState.initializationError = error.message
      return null
    })
    .finally(() => {
      sessionState.busy = false
      initializationPromise = null
    })
  return initializationPromise
}

export async function authenticate(account, password) {
  sessionState.busy = true
  try {
    const user = await loginRequest(account, password)
    sessionState.user = user
    sessionState.initialized = true
    sessionState.initializationError = ''
    return user
  } finally {
    sessionState.busy = false
  }
}

export async function endSession() {
  sessionState.busy = true
  try {
    await logoutRequest()
  } finally {
    sessionState.user = null
    sessionState.initialized = true
    sessionState.busy = false
  }
}

export function resetSession(user = null) {
  sessionState.user = user
  sessionState.initialized = true
  sessionState.busy = false
  sessionState.initializationError = ''
  initializationPromise = null
}

export function homeForRole(role) {
  return role === 'admin' ? '/admin/requests' : '/student/requests/new'
}
