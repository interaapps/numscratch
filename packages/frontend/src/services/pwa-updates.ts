import { readonly, ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'

const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1_000
const UPDATE_CHECK_THROTTLE_MS = 60 * 1_000
const UPDATE_ACTIVATION_WAIT_MS = 4_000

const updateAvailable = ref(false)
const offlineReady = ref(false)
const updating = ref(false)

let started = false
let registration: ServiceWorkerRegistration | undefined
let lastUpdateCheck = 0
let reloadStarted = false
let updateServiceWorker: (reloadPage?: boolean) => Promise<void> = async () => undefined

function reloadForUpdate(): void {
  updateAvailable.value = false
  offlineReady.value = false
  updating.value = false
  if (reloadStarted) return
  reloadStarted = true
  window.location.reload()
}

function waitForControllerChange(
  previousController: ServiceWorker | null,
  timeoutMs: number,
): Promise<boolean> {
  if (navigator.serviceWorker.controller !== previousController) return Promise.resolve(true)

  return new Promise((resolve) => {
    let settled = false
    const finish = (changed: boolean): void => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      navigator.serviceWorker.removeEventListener('controllerchange', handleChange)
      resolve(changed)
    }
    const handleChange = (): void => finish(true)
    const timeout = window.setTimeout(() => finish(false), timeoutMs)
    navigator.serviceWorker.addEventListener('controllerchange', handleChange)
  })
}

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
    onNeedReload: reloadForUpdate,
    onNeedRefresh: () => {
      updateAvailable.value = true
    },
    onOfflineReady: () => {
      offlineReady.value = true
    },
    onRegisteredSW: (_scriptUrl, serviceWorkerRegistration) => {
      registration = serviceWorkerRegistration
      if (serviceWorkerRegistration?.waiting) updateAvailable.value = true
    },
  })

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateAvailable.value || updating.value) reloadForUpdate()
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
    const currentRegistration =
      registration ?? (await navigator.serviceWorker.getRegistration()) ?? undefined
    registration = currentRegistration

    if (!currentRegistration) {
      updateAvailable.value = false
      return
    }

    // The prompt can outlive its worker when another tab already activated the
    // update. Clearing it prevents a stale button that can no longer do work.
    const waitingWorker = currentRegistration.waiting
    if (!waitingWorker) {
      updateAvailable.value = false
      return
    }

    const previousController = navigator.serviceWorker.controller
    const controllerChanged = waitForControllerChange(
      previousController,
      UPDATE_ACTIVATION_WAIT_MS,
    )
    waitingWorker.postMessage({ type: 'SKIP_WAITING' })
    await updateServiceWorker(false)

    if (await controllerChanged) return

    // A browser can miss the Workbox controlling event during a fast tab or
    // visibility transition. Reloading is safe here: either the new worker is
    // already active, or the next page will rediscover the still-waiting one.
    reloadForUpdate()
  } catch {
    // If activation raced with another tab or the worker became redundant,
    // reload into the browser's current controller instead of leaving a dead
    // update action on screen.
    reloadForUpdate()
  } finally {
    if (!reloadStarted) updating.value = false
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
