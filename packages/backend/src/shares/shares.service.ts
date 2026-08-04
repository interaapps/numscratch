import { randomBytes } from 'node:crypto'
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, eq } from 'drizzle-orm'
import { concat, exhaustMap, from, map, merge, Observable, Subject } from 'rxjs'
import { DatabaseService } from '../database/database.service'
import { documentShares, documents, type StoredDocumentShare } from '../database/schema'
import { SyncService } from '../sync/sync.service'
import type { DocumentShare, SharedDocument, ShareStreamEvent } from './shares.types'

@Injectable()
export class SharesService {
  private readonly shareChanges = new Map<string, Subject<void>>()

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(SyncService) private readonly syncService: SyncService,
  ) {}

  async findForDocument(ownerId: string, documentId: string): Promise<DocumentShare | null> {
    this.validateDocumentId(documentId)
    const [share] = await this.database.db
      .select()
      .from(documentShares)
      .where(and(eq(documentShares.ownerId, ownerId), eq(documentShares.documentId, documentId)))
      .limit(1)
    return share ? this.toDocumentShare(share) : null
  }

  async create(ownerId: string, unsafeDocumentId: unknown): Promise<DocumentShare> {
    if (typeof unsafeDocumentId !== 'string') throw new BadRequestException('Invalid documentId')
    this.validateDocumentId(unsafeDocumentId)

    const [document] = await this.database.db
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          eq(documents.ownerId, ownerId),
          eq(documents.id, unsafeDocumentId),
          eq(documents.deleted, false),
        ),
      )
      .limit(1)
    if (!document) throw new NotFoundException('The document is not available in the cloud yet')

    const existing = await this.findForDocument(ownerId, unsafeDocumentId)
    if (existing) return existing

    const share: DocumentShare = {
      token: randomBytes(24).toString('base64url'),
      documentId: unsafeDocumentId,
      createdAt: Date.now(),
    }
    try {
      await this.database.db.insert(documentShares).values({ ...share, ownerId })
      return share
    } catch (error) {
      // The unique owner/document index makes concurrent create requests
      // idempotent across tabs and backend workers.
      const concurrentShare = await this.findForDocument(ownerId, unsafeDocumentId)
      if (concurrentShare) return concurrentShare
      throw error
    }
  }

  async revoke(ownerId: string, token: string): Promise<void> {
    this.validateToken(token)
    const result = await this.database.db
      .delete(documentShares)
      .where(and(eq(documentShares.token, token), eq(documentShares.ownerId, ownerId)))
    if (result[0].affectedRows === 0) throw new NotFoundException('Share link not found')
    this.shareChanges.get(token)?.next()
  }

  async getPublicDocument(token: string): Promise<SharedDocument> {
    this.validateToken(token)
    const document = await this.readPublicDocument(token)
    if (!document) throw new NotFoundException('Shared document not found')
    return document
  }

  streamPublicDocument(token: string): Observable<ShareStreamEvent> {
    this.validateToken(token)
    return from(this.findShare(token)).pipe(
      exhaustMap((share) => {
        const shareChanges = this.changeStream(token)
        const changes = merge(this.syncService.streamChanges(share.ownerId), shareChanges)
        return concat(
          from(this.readPublicDocument(token)),
          changes.pipe(exhaustMap(() => from(this.readPublicDocument(token)))),
        ).pipe(
          map((document): ShareStreamEvent =>
            document ? { type: 'DOCUMENT', document } : { type: 'UNAVAILABLE' },
          ),
        )
      }),
    )
  }

  private async findShare(token: string): Promise<StoredDocumentShare> {
    const [share] = await this.database.db
      .select()
      .from(documentShares)
      .where(eq(documentShares.token, token))
      .limit(1)
    if (!share) throw new NotFoundException('Shared document not found')
    return share
  }

  private async readPublicDocument(token: string): Promise<SharedDocument | null> {
    const [row] = await this.database.db
      .select({
        id: documents.id,
        title: documents.title,
        content: documents.content,
        updatedAt: documents.updatedAt,
        revision: documents.revision,
      })
      .from(documentShares)
      .innerJoin(
        documents,
        and(
          eq(documents.ownerId, documentShares.ownerId),
          eq(documents.id, documentShares.documentId),
          eq(documents.deleted, false),
        ),
      )
      .where(eq(documentShares.token, token))
      .limit(1)
    return row ?? null
  }

  private changeStream(token: string): Observable<void> {
    return new Observable((subscriber) => {
      let stream = this.shareChanges.get(token)
      if (!stream) {
        stream = new Subject<void>()
        this.shareChanges.set(token, stream)
      }
      const subscription = stream.subscribe(subscriber)
      return () => {
        subscription.unsubscribe()
        if (stream && stream.observers.length === 0 && this.shareChanges.get(token) === stream) {
          this.shareChanges.delete(token)
          stream.complete()
        }
      }
    })
  }

  private validateDocumentId(documentId: string): void {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(documentId)) throw new BadRequestException('Invalid documentId')
  }

  private validateToken(token: string): void {
    if (!/^[A-Za-z0-9_-]{32}$/.test(token)) throw new NotFoundException('Shared document not found')
  }

  private toDocumentShare(share: StoredDocumentShare): DocumentShare {
    return { token: share.token, documentId: share.documentId, createdAt: share.createdAt }
  }
}
