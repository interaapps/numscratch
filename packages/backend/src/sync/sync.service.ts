import { BadRequestException, Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, gt } from 'drizzle-orm'
import { Observable, Subject } from 'rxjs'
import { DatabaseService } from '../database/database.service'
import { documents, syncChanges, type StoredDocument } from '../database/schema'
import { parseOrganization, syncDocumentsEqual } from './sync-document'
import type { SyncCheckpoint, SyncDocument, SyncPushRow } from './sync.types'

const MAX_BATCH_SIZE = 100
const MAX_CONTENT_LENGTH = 1_000_000

@Injectable()
export class SyncService {
  private readonly changeStreams = new Map<
    string,
    { subject: Subject<'RESYNC'>; subscribers: number }
  >()
  private readonly userQueues = new Map<string, Promise<void>>()

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async summary(ownerId: string): Promise<{ documentCount: number }> {
    const [result] = await this.database.db
      .select({ value: count() })
      .from(documents)
      .where(and(eq(documents.ownerId, ownerId), eq(documents.deleted, false)))
    return { documentCount: result?.value ?? 0 }
  }

  async pull(
    ownerId: string,
    checkpoint: SyncCheckpoint | null,
    requestedBatchSize: number,
  ): Promise<{ documents: SyncDocument[]; checkpoint: SyncCheckpoint }> {
    const batchSize = Math.max(1, Math.min(MAX_BATCH_SIZE, requestedBatchSize || 50))
    const sequence = checkpoint?.sequence ?? 0
    const rows = await this.database.db
      .select()
      .from(documents)
      .where(and(eq(documents.ownerId, ownerId), gt(documents.serverSequence, sequence)))
      .orderBy(asc(documents.serverSequence))
      .limit(batchSize)
    return {
      documents: rows.map((row) => this.toSyncDocument(row)),
      checkpoint: { sequence: rows.at(-1)?.serverSequence ?? sequence },
    }
  }

  async push(ownerId: string, unsafeRows: unknown): Promise<SyncDocument[]> {
    if (!Array.isArray(unsafeRows) || unsafeRows.length > MAX_BATCH_SIZE) {
      throw new BadRequestException(`Push requests must contain at most ${MAX_BATCH_SIZE} rows`)
    }
    const rows = unsafeRows.map((row) => this.parsePushRow(row, ownerId))
    return this.withUserLock(ownerId, async () => {
      const conflicts: SyncDocument[] = []
      let wroteDocument = false

      await this.database.db.transaction(async (transaction) => {
        for (const row of rows) {
          const [stored] = await transaction
            .select()
            .from(documents)
            .where(and(eq(documents.ownerId, ownerId), eq(documents.id, row.newDocumentState.id)))
            .limit(1)

          const master = stored ? this.toSyncDocument(stored) : null
          if (master && syncDocumentsEqual(master, row.newDocumentState)) continue

          const assumed = row.assumedMasterState ?? null
          if ((master === null) !== (assumed === null) || (master && assumed && !syncDocumentsEqual(master, assumed))) {
            if (master) conflicts.push(master)
            continue
          }

          const insertResult = await transaction.insert(syncChanges).values({
            ownerId,
            documentId: row.newDocumentState.id,
            createdAt: Date.now(),
          })
          const sequence = Number(insertResult[0].insertId)
          const value = row.newDocumentState
          await transaction
            .insert(documents)
            .values({
              ownerId,
              id: value.id,
              title: value.title,
              content: value.content,
              organization: JSON.stringify(value.organization) ?? null,
              createdAt: value.createdAt,
              updatedAt: value.updatedAt,
              revision: value.revision,
              deleted: value._deleted,
              serverSequence: sequence,
            })
            .onDuplicateKeyUpdate({
              set: {
                title: value.title,
                content: value.content,
                organization: JSON.stringify(value.organization) ?? null,
                createdAt: value.createdAt,
                updatedAt: value.updatedAt,
                revision: value.revision,
                deleted: value._deleted,
                serverSequence: sequence,
              },
            })
          await transaction.delete(syncChanges).where(eq(syncChanges.sequence, sequence))
          wroteDocument = true
        }
      })

      if (wroteDocument) this.changeStreams.get(ownerId)?.subject.next('RESYNC')
      return conflicts
    })
  }

  streamChanges(ownerId: string): Observable<'RESYNC'> {
    return new Observable((subscriber) => {
      let stream = this.changeStreams.get(ownerId)
      if (!stream) {
        stream = { subject: new Subject<'RESYNC'>(), subscribers: 0 }
        this.changeStreams.set(ownerId, stream)
      }
      stream.subscribers += 1
      const subscription = stream.subject.subscribe(subscriber)
      return () => {
        subscription.unsubscribe()
        stream.subscribers -= 1
        if (stream.subscribers === 0 && this.changeStreams.get(ownerId) === stream) {
          this.changeStreams.delete(ownerId)
          stream.subject.complete()
        }
      }
    })
  }

  private parsePushRow(value: unknown, ownerId: string): SyncPushRow {
    if (!value || typeof value !== 'object') throw new BadRequestException('Invalid push row')
    const row = value as Record<string, unknown>
    return {
      assumedMasterState:
        row.assumedMasterState == null
          ? null
          : this.parseDocument(row.assumedMasterState, ownerId),
      newDocumentState: this.parseDocument(row.newDocumentState, ownerId),
    }
  }

  private parseDocument(value: unknown, ownerId: string): SyncDocument {
    if (!value || typeof value !== 'object') throw new BadRequestException('Invalid document')
    const document = value as Record<string, unknown>
    const parsed: SyncDocument = {
      id: this.stringField(document.id, 'id', 64),
      ownerId: this.stringField(document.ownerId, 'ownerId', 128),
      organization: parseOrganization(document.organization),
      title: this.stringField(document.title, 'title', 255, true),
      content: this.stringField(document.content, 'content', MAX_CONTENT_LENGTH, true),
      createdAt: this.numberField(document.createdAt, 'createdAt'),
      updatedAt: this.numberField(document.updatedAt, 'updatedAt'),
      revision: this.stringField(document.revision, 'revision', 64),
      _deleted: document._deleted === true,
    }
    if (parsed.ownerId !== ownerId) throw new BadRequestException('Document owner does not match the account')
    if (!/^[A-Za-z0-9_-]+$/.test(parsed.id)) throw new BadRequestException('Invalid document id')
    return parsed
  }

  private stringField(value: unknown, field: string, maxLength: number, allowEmpty = false): string {
    if (typeof value !== 'string' || value.length > maxLength || (!allowEmpty && value.length === 0)) {
      throw new BadRequestException(`Invalid ${field}`)
    }
    return value
  }

  private numberField(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new BadRequestException(`Invalid ${field}`)
    }
    return value
  }

  private toSyncDocument(row: StoredDocument): SyncDocument {
    return {
      id: row.id,
      ownerId: row.ownerId,
      ...(row.organization ? { organization: parseOrganization(JSON.parse(row.organization)) } : {}),
      title: row.title,
      content: row.content,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      revision: row.revision,
      _deleted: row.deleted,
    }
  }

  private async withUserLock<T>(ownerId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.userQueues.get(ownerId) ?? Promise.resolve()
    let release: () => void = () => undefined
    const current = new Promise<void>((resolve) => {
      release = resolve
    })
    const queueTail = previous.then(() => current)
    this.userQueues.set(ownerId, queueTail)
    await previous
    try {
      return await operation()
    } finally {
      release()
      if (this.userQueues.get(ownerId) === queueTail) this.userQueues.delete(ownerId)
    }
  }
}
