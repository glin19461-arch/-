import { onMounted, onUnmounted } from 'vue'
import { previewRole } from '../preview'

// One outstanding background read per view. A tab returning from sleep or
// a disconnected workstation should not wait an entire polling period.
export function useVisibleRefresh(read, interval = 10000) {
  if (previewRole) return
  let timer, disposed = false, running = false
  function schedule() {
    clearTimeout(timer)
    if (!disposed && !document.hidden) timer = setTimeout(poll, interval)
  }
  async function poll() {
    if (disposed || running || document.hidden) return
    running = true
    try { await read() }
    finally { running = false; schedule() }
  }
  function resume() {
    clearTimeout(timer)
    if (!document.hidden) poll()
  }
  onMounted(() => {
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    schedule()
  })
  onUnmounted(() => {
    disposed = true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('online', resume)
  })
}
