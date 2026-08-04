import assert from 'node:assert/strict'
import test from 'node:test'
import { Subject } from 'rxjs'
import type { DatabaseService } from '../database/database.service'
import type { StoredDocumentShare } from '../database/schema'
import type { SyncService } from '../sync/sync.service'
import { SharesService } from './shares.service'
import type { SharedDocument, ShareStreamEvent } from './shares.types'

test('shared document stream publishes the initial snapshot and live sync changes', async () => {
  const changes = new Subject<'RESYNC'>()
  const syncService = {
    streamChanges: () => changes.asObservable(),
  } as Pick<SyncService, 'streamChanges'> as SyncService
  const service = new SharesService({} as DatabaseService, syncService)
  const internals = service as unknown as {
    findShare(token: string): Promise<StoredDocumentShare>
    readPublicDocument(token: string): Promise<SharedDocument | null>
    shareChanges: Map<string, Subject<void>>
  }
  const share: StoredDocumentShare = {
    token: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    ownerId: 'owner-1',
    documentId: 'document-1',
    createdAt: 1,
  }
  const firstDocument: SharedDocument = {
    id: 'document-1',
    title: 'First version',
    content: 'a = 10',
    updatedAt: 1,
    revision: 'revision-1',
  }
  const liveDocument: SharedDocument = {
    ...firstDocument,
    title: 'Live version',
    revision: 'revision-2',
    updatedAt: 2,
  }
  let document: SharedDocument | null = firstDocument
  internals.findShare = async () => share
  internals.readPublicDocument = async () => document

  const events = await new Promise<ShareStreamEvent[]>((resolve, reject) => {
    const received: ShareStreamEvent[] = []
    const subscription = service.streamPublicDocument(share.token).subscribe({
      next(event) {
        received.push(event)
        if (received.length === 1) {
          document = liveDocument
          queueMicrotask(() => changes.next('RESYNC'))
        } else if (received.length === 2) {
          document = null
          queueMicrotask(() => internals.shareChanges.get(share.token)?.next())
        } else {
          subscription.unsubscribe()
          resolve(received)
        }
      },
      error: reject,
    })
  })

  assert.deepEqual(events, [
    { type: 'DOCUMENT', document: firstDocument },
    { type: 'DOCUMENT', document: liveDocument },
    { type: 'UNAVAILABLE' },
  ])
})

test('share streams reject malformed tokens before querying the database', () => {
  const service = new SharesService({} as DatabaseService, {} as SyncService)
  assert.throws(() => service.streamPublicDocument('not-a-token'), /Shared document not found/)
})
