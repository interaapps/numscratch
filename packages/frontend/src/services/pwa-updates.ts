import { readonly, ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'

const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1_000
const UPDATE_CHECK_THROTTLE_MS = 60 * 1_000

const updateAvailable = ref(false)
const offlineReady = ref(false)
const updating = ref(false)

let started = false
let registration: ServiceWorkerRegistration | undefined
let lastUpdateCheck = 0
let updateServiceWorker: (reloadPage?: boolean) => Promise<void> = async () => undefined

async function checkForUpdate(force = false): Promise<void> {
  if (!registration || !navigator.onLine) return
  const now = Date.now()
  if (!force && now - lastUpdateCheck < UPDATE_CHECK_THROTTLE_MS) return
  lastUpdateCheck = now
  try {
    await registration.update()
  } catch {
    // A later online/focus/interval event will retry without interrupting local work.
  }
}

export function startPwaUpdateChecks(): void {
  if (started || !('serviceWorker' in navigator)) return
  started = true

  updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh: () => {
      updateAvailable.value = true
    },
    onOfflineReady: () => {
      offlineReady.value = true
    },
    onRegisteredSW: (_scriptUrl, serviceWorkerRegistration) => {
      registration = serviceWorkerRegistration
    },
  })

  window.addEventListener('online', () => void checkForUpdate(true))
  window.addEventListener('focus', () => void checkForUpdate())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate()
  })
  window.setInterval(() => void checkForUpdate(true), UPDATE_CHECK_INTERVAL_MS)
}

export async function activatePwaUpdate(): Promise<void> {
  if (updating.value) return
  updating.value = true
  try {
    await updateServiceWorker(true)
  } finally {
    updating.value = false
  }
}

export function dismissOfflineReady(): void {
  offlineReady.value = false
}

export function usePwaUpdateState() {
  return {
    offlineReady: readonly(offlineReady),
    updateAvailable: readonly(updateAvailable),
    updating: readonly(updating),
  }
}
