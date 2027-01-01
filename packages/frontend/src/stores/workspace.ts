import { computed, reactive, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type { Subscription } from 'rxjs'
import { DEFAULT_CURRENCY_RATES_PER_USD } from '@numscratch/math-engine'
import {
  getDocumentDatabase,
  type Organization,
  type NumscratchCollection,
  type NumscratchDocumentData,
} from '@/database/documents'
import { DEFAULT_DOCUMENT_CONTENT } from '@/database/default-document'
import { apiRequest } from '@/services/api'
import { startDocumentSync, type RunningSync, type SyncStatus } from '@/services/document-sync'
import { fetchExchangeRates, readCachedExchangeRates } from '@/services/exchange-rates'

const LOCAL_OWNER = 'local'
const ACTIVE_DOCUMENT_KEY = 'numscratch.activeDocumentId'
const EXCHANGE_RATE_REFRESH_MS = 60 * 60 * 1_000

export interface AccountUser {
  id: string
  name: string
  displayName: string
  avatarUrl: string | null
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const initialized = ref(false)
  const user = shallowRef<AccountUser | null>(null)
  const allDocuments = shallowRef<NumscratchDocumentData[]>([])
  const activeDocumentId = ref(localStorage.getItem(ACTIVE_DOCUMENT_KEY) ?? '')
  const syncStatus = ref<SyncStatus>('local')
  const migrationPromptVisible = ref(false)
  const migrationDocumentCount = ref(0)
  const errorMessage = ref('')
  const currencyRates = shallowRef<Readonly<Record<string, number>>>(readCachedExchangeRates())

  let collection: NumscratchCollection | undefined
  let documentSubscription: Subscription | undefined
  let runningSync: RunningSync | undefined
  let syncGeneration = 0
  let syncTransition: Promise<void> = Promise.resolve()
  let exchangeRateTimer: number | undefined
  const pendingContent = reactive(new Map<string, string>())
  const saveTimers = new Map<string, number>()
  const saveQueues = new Map<string, Promise<void>>()

  const visibleDocuments = computed(() => {
    const owners = new Set([LOCAL_OWNER, ...(user.value ? [user.value.id] : [])])
    return allDocuments.value
      .filter((document) => owners.has(document.ownerId))
      .map(document => pendingContent.has(document.id) ? { ...document, content: pendingContent.get(document.id)! } : document)
      .sort((left, right) => Number(!!right.organization?.pinned) - Number(!!left.organization?.pinned) ||
        right.updatedAt - left.updatedAt || left.title.localeCompare(right.title))
  })

  const activeDocument = computed(() => {
    const document =
      visibleDocuments.value.find((candidate) => candidate.id === activeDocumentId.value) ??
      visibleDocuments.value[0] ??
      null
    return document
  })

  async function initialize(): Promise<void> {
    if (initialized.value) return
    try {
      const database = await getDocumentDatabase()
      collection = database.documents
      documentSubscription = collection.find().$.subscribe((documents) => {
        const storedDocuments = documents.map((document) => document.toJSON())
        allDocuments.value = storedDocuments
        for (const [id, draft] of pendingContent) {
          if (storedDocuments.find((document) => document.id === id)?.content === draft) {
            pendingContent.delete(id)
          }
        }
        ensureActiveDocument()
      })
      if ((await collection.count().exec()) === 0) {
        await insertDocument(DEFAULT_DOCUMENT_CONTENT, 'Welcome to Numscratch', LOCAL_OWNER)
      }
      startExchangeRateUpdates()
      await loadSession()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : 'Failed to initialize local storage'
    } finally {
      initialized.value = true
    }
  }

  async function loadSession(): Promise<void> {
    try {
      const response = await apiRequest<{ user: AccountUser | null }>('/auth/me')
      user.value = response.user
      if (response.user) await prepareSync(response.user)
      else syncStatus.value = 'local'
    } catch {
      user.value = null
      syncStatus.value = 'local'
    }
  }

  function startExchangeRateUpdates(): void {
    if (exchangeRateTimer !== undefined) return
    const refresh = (): void => {
      void fetchExchangeRates()
        .then((rates) => {
          currencyRates.value = rates
        })
        .catch(() => {
          if (Object.keys(currencyRates.value).length === 0) {
            currencyRates.value = DEFAULT_CURRENCY_RATES_PER_USD
          }
        })
    }
    refresh()
    exchangeRateTimer = window.setInterval(refresh, EXCHANGE_RATE_REFRESH_MS)
  }

  function login(): void {
    window.location.assign('/api/v1/auth/login')
  }

  async function logout(): Promise<void> {
    await stopSync()
    try {
      await apiRequest<{ success: true }>('/auth/logout', { method: 'POST' })
    } finally {
      user.value = null
      syncStatus.value = 'local'
      migrationPromptVisible.value = false
      ensureActiveDocument()
    }
  }

  async function prepareSync(account: AccountUser): Promise<void> {
    if (!collection) return
    syncStatus.value = 'connecting'
    try {
      const summary = await apiRequest<{ documentCount: number }>('/sync/summary')
      const localDocuments = allDocuments.value.filter((document) => document.ownerId === LOCAL_OWNER)
      if (summary.documentCount === 0 && localDocuments.length > 0) {
        migrationDocumentCount.value = localDocuments.length
        migrationPromptVisible.value = true
        return
      }
      startSync(account.id)
    } catch (error) {
      syncStatus.value = navigator.onLine ? 'error' : 'offline'
      errorMessage.value = error instanceof Error ? error.message : 'Cloud connection failed'
    }
  }

  async function acceptMigration(): Promise<void> {
    if (!collection || !user.value) return
    migrationPromptVisible.value = false
    const localDocuments = await collection.find({ selector: { ownerId: LOCAL_OWNER } }).exec()
    await Promise.all(
      localDocuments.map((document) =>
        document.incrementalPatch({
          ownerId: user.value!.id,
          updatedAt: Date.now(),
          revision: crypto.randomUUID(),
        }),
      ),
    )
    startSync(user.value.id)
  }

  function declineMigration(): void {
    migrationPromptVisible.value = false
    if (user.value) startSync(user.value.id)
  }

  function startSync(ownerId: string): void {
    if (!collection) return
    const generation = ++syncGeneration
    syncTransition = syncTransition
      .catch(() => undefined)
      .then(async () => {
        await stopRunningSync()
        if (!collection || user.value?.id !== ownerId || generation !== syncGeneration) return
        runningSync = startDocumentSync(collection, ownerId, {
          onStatus: (status) => {
            if (generation === syncGeneration) syncStatus.value = status
          },
          onUnauthorized: () => {
            if (generation !== syncGeneration) return
            syncGeneration += 1
            user.value = null
            syncStatus.value = 'local'
            ensureActiveDocument()
          },
        })
      })
  }

  async function stopSync(): Promise<void> {
    syncGeneration += 1
    syncTransition = syncTransition.catch(() => undefined).then(stopRunningSync)
    await syncTransition
  }

  async function stopRunningSync(): Promise<void> {
    const sync = runningSync
    runningSync = undefined
    await sync?.stop()
  }

  async function createDocument(): Promise<string> {
    const document = await insertDocument(`# Untitled

a = 1
b = 2
a + b

100€ to USD
10km to miles

download = 20 GB
speed = 100 Mbps
download / speed

round(10 kg to pounds)

today - 30days

f(x) = x^2 # click on the result to see a chart

# See more examples in the book
`, 'Untitled', user.value?.id ?? LOCAL_OWNER)
    selectDocument(document.id)
    return document.id
  }

  async function insertDocument(
    content: string,
    title: string,
    ownerId: string,
    organization?: Organization,
  ): Promise<NumscratchDocumentData> {
    if (!collection) throw new Error('Local database is not ready')
    const now = Date.now()
    const document: NumscratchDocumentData = {
      id: crypto.randomUUID(),
      ...(organization ? { organization } : {}),
      ownerId,
      title,
      content,
      createdAt: now,
      updatedAt: now,
      revision: crypto.randomUUID(),
    }
    await collection.insert(document)
    return document
  }

  async function duplicateDocument(id: string): Promise<string | undefined> {
    const original = visibleDocuments.value.find(item => item.id === id)
    if (!original) return
    const copy = await insertDocument(original.content, original.title.slice(0, 248) + ' (copy)',
      original.ownerId, original.organization && { ...original.organization, pinned: false, favorite: false })
    selectDocument(copy.id)
    return copy.id
  }

  async function organizeDocument(id: string, organization: Organization): Promise<void> {
    if (!visibleDocuments.value.some(item => item.id === id)) return
    const document = await collection?.findOne(id).exec()
    if (!document) return
    await document.incrementalPatch({ organization, updatedAt: Date.now(), revision: crypto.randomUUID() })
  }

  async function deleteDocument(id: string): Promise<void> {
    if (!collection) return
    await flushDocument(id)
    const document = await collection.findOne(id).exec()
    if (document) await document.remove()
    pendingContent.delete(id)
    const timer = saveTimers.get(id)
    if (timer) window.clearTimeout(timer)
    saveTimers.delete(id)
    saveQueues.delete(id)
    if (activeDocumentId.value === id) {
      activeDocumentId.value = ''
      ensureActiveDocument()
    }
  }

  function selectDocument(id: string): void {
    if (activeDocumentId.value === id) return
    const previousDocumentId = activeDocumentId.value
    activeDocumentId.value = id
    localStorage.setItem(ACTIVE_DOCUMENT_KEY, id)
    if (previousDocumentId) void flushDocument(previousDocumentId)
  }

  function queueDocumentContent(id: string, content: string): void {
    pendingContent.set(id, content)
    const existingTimer = saveTimers.get(id)
    if (existingTimer) window.clearTimeout(existingTimer)
    saveTimers.set(
      id,
      window.setTimeout(() => {
        void flushDocument(id)
      }, 200),
    )
  }

  async function flushDocument(id: string): Promise<void> {
    const content = pendingContent.get(id)
    if (content === undefined || !collection) return
    const timer = saveTimers.get(id)
    if (timer) window.clearTimeout(timer)
    saveTimers.delete(id)

    const previous = saveQueues.get(id) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(async () => {
      const document = await collection?.findOne(id).exec()
      if (!document) return
      if (document.content === content) {
        if (pendingContent.get(id) === content) pendingContent.delete(id)
        return
      }
      const updatedDocument = await document.incrementalPatch({
        content,
        title: deriveTitle(content),
        updatedAt: Date.now(),
        revision: crypto.randomUUID(),
      })
      if (pendingContent.get(id) === content) {
        allDocuments.value = allDocuments.value.map((storedDocument) =>
          storedDocument.id === id ? updatedDocument.toJSON() : storedDocument,
        )
        pendingContent.delete(id)
      }
    })
    saveQueues.set(id, next)
    try {
      await next
    } finally {
      if (saveQueues.get(id) === next) saveQueues.delete(id)
    }
  }

  function ensureActiveDocument(): void {
    if (visibleDocuments.value.length === 0) {
      activeDocumentId.value = ''
      localStorage.removeItem(ACTIVE_DOCUMENT_KEY)
      return
    }
    if (!visibleDocuments.value.some((document) => document.id === activeDocumentId.value)) {
      activeDocumentId.value = visibleDocuments.value[0]!.id
      localStorage.setItem(ACTIVE_DOCUMENT_KEY, activeDocumentId.value)
    }
  }

  function dispose(): void {
    documentSubscription?.unsubscribe()
    void stopSync()
    for (const id of pendingContent.keys()) void flushDocument(id)
    if (exchangeRateTimer !== undefined) window.clearInterval(exchangeRateTimer)
    exchangeRateTimer = undefined
  }

  return {
    initialized,
    user,
    visibleDocuments,
    activeDocument,
    activeDocumentId,
    syncStatus,
    migrationPromptVisible,
    migrationDocumentCount,
    errorMessage,
    currencyRates,
    initialize,
    login,
    logout,
    acceptMigration,
    declineMigration,
    createDocument,
    duplicateDocument,
    organizeDocument,
    deleteDocument,
    selectDocument,
    queueDocumentContent,
    flushDocument,
    dispose,
  }
})

function deriveTitle(content: string): string {
  const firstLine = content
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  if (!firstLine) return 'Untitled'
  return firstLine.replace(/^#+\s*/, '').slice(0, 48) || 'Untitled'
}
