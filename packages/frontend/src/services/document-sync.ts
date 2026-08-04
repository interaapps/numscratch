import { replicateRxCollection, type RxReplicationState } from 'rxdb/plugins/replication'
import type { RxReplicationPullStreamItem, WithDeleted } from 'rxdb'
import { Subject, type Subscription } from 'rxjs'
import type { NumscratchCollection, NumscratchDocumentData } from '@/database/documents'
import { ApiError, apiRequest } from './api'

export interface SyncCheckpoint {
  sequence: number
}

export type SyncStatus = 'local' | 'connecting' | 'syncing' | 'synced' | 'offline' | 'error'

interface SyncCallbacks {
  onStatus(status: SyncStatus): void
  onUnauthorized(): void
}

export interface RunningSync {
  stop(): Promise<void>
  reSync(): void
}

export function startDocumentSync(
  collection: NumscratchCollection,
  ownerId: string,
  callbacks: SyncCallbacks,
): RunningSync {
  const pullStream = new Subject<
    RxReplicationPullStreamItem<NumscratchDocumentData, SyncCheckpoint>
  >()
  let eventSource: EventSource | undefined
  let sessionCheckTimer: number | undefined
  const subscriptions: Subscription[] = []
  let stopped = false

  const handleUnauthorized = (): void => {
    if (stopped) return
    callbacks.onUnauthorized()
    void stop()
  }

  const replication: RxReplicationState<NumscratchDocumentData, SyncCheckpoint> = replicateRxCollection<
    NumscratchDocumentData,
    SyncCheckpoint
  >({
    collection,
    replicationIdentifier: `numscratch-http-v2:${ownerId}`,
    deletedField: '_deleted',
    live: true,
    retryTime: 5_000,
    // Session state is initialized per tab. An inactive leader tab must not block another tab's sync.
    waitForLeadership: false,
    toggleOnDocumentVisible: false,
    pull: {
      batchSize: 50,
      stream$: pullStream.asObservable(),
      async handler(checkpoint, batchSize) {
        const parameters = new URLSearchParams({
          sequence: String(checkpoint?.sequence ?? 0),
          batchSize: String(batchSize),
        })
        try {
          return await apiRequest<{
            documents: WithDeleted<NumscratchDocumentData>[]
            checkpoint: SyncCheckpoint
          }>(`/sync/pull?${parameters}`)
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            handleUnauthorized()
          }
          throw error
        }
      },
    },
    push: {
      batchSize: 25,
      modifier(document) {
        return document.ownerId === ownerId ? document : null
      },
      async handler(rows) {
        try {
          return await apiRequest<WithDeleted<NumscratchDocumentData>[]>('/sync/push', {
            method: 'POST',
            body: JSON.stringify(rows),
          })
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            handleUnauthorized()
          }
          throw error
        }
      },
    },
  })

  const openEventStream = (): void => {
    if (stopped) return
    eventSource = new EventSource('/api/v1/sync/stream', { withCredentials: true })
    eventSource.onopen = () => pullStream.next('RESYNC')
    eventSource.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as { type?: string }
        if (message.type === 'RESYNC') pullStream.next('RESYNC')
      } catch {
        pullStream.next('RESYNC')
      }
    }
    eventSource.onerror = () => {
      callbacks.onStatus(navigator.onLine ? 'connecting' : 'offline')
      if (navigator.onLine && sessionCheckTimer === undefined) {
        sessionCheckTimer = window.setTimeout(() => {
          sessionCheckTimer = undefined
          void apiRequest<{ user: unknown | null }>('/auth/me')
            .then(({ user }) => {
              if (!user) handleUnauthorized()
            })
            .catch(() => undefined)
        }, 2_000)
      }
    }
  }

  let initialReplicationComplete = false
  subscriptions.push(
    replication.active$.subscribe((active) => {
      if (active) callbacks.onStatus('syncing')
      else if (initialReplicationComplete && navigator.onLine) callbacks.onStatus('synced')
    }),
    replication.error$.subscribe(() => {
      callbacks.onStatus(navigator.onLine ? 'error' : 'offline')
    }),
  )

  const handleOnline = (): void => {
    callbacks.onStatus('connecting')
    replication?.reSync()
  }
  const handleOffline = (): void => callbacks.onStatus('offline')
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  openEventStream()
  callbacks.onStatus(navigator.onLine ? 'connecting' : 'offline')
  void replication
    .awaitInitialReplication()
    .then(() => {
      if (stopped) return
      initialReplicationComplete = true
      callbacks.onStatus(navigator.onLine ? 'synced' : 'offline')
    })
    .catch(() => {
      if (!stopped) callbacks.onStatus(navigator.onLine ? 'error' : 'offline')
    })

  async function stop(): Promise<void> {
    if (stopped) return
    stopped = true
    eventSource?.close()
    if (sessionCheckTimer !== undefined) window.clearTimeout(sessionCheckTimer)
    pullStream.complete()
    subscriptions.forEach((subscription) => subscription.unsubscribe())
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    await replication?.cancel()
  }

  return {
    stop,
    reSync: () => replication?.reSync(),
  }
}
