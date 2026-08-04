import { Body, Controller, Get, Inject, MessageEvent, Post, Query, Req, Sse, UseGuards } from '@nestjs/common'
import { concat, interval, map, merge, Observable, of } from 'rxjs'
import { AuthGuard } from '../auth/auth.guard'
import type { AuthenticatedRequest } from '../auth/auth.types'
import { SyncService } from './sync.service'
import type { SyncCheckpoint, SyncDocument } from './sync.types'

@Controller('sync')
@UseGuards(AuthGuard)
export class SyncController {
  constructor(@Inject(SyncService) private readonly syncService: SyncService) {}

  @Get('summary')
  summary(@Req() request: AuthenticatedRequest): Promise<{ documentCount: number }> {
    return this.syncService.summary(request.accountUser.id)
  }

  @Get('pull')
  pull(
    @Req() request: AuthenticatedRequest,
    @Query('sequence') sequence?: string,
    @Query('batchSize') batchSize?: string,
  ): Promise<{ documents: SyncDocument[]; checkpoint: SyncCheckpoint }> {
    const parsedSequence = Number.parseInt(sequence ?? '0', 10)
    const parsedBatchSize = Number.parseInt(batchSize ?? '50', 10)
    return this.syncService.pull(
      request.accountUser.id,
      Number.isSafeInteger(parsedSequence) && parsedSequence > 0 ? { sequence: parsedSequence } : null,
      parsedBatchSize,
    )
  }

  @Post('push')
  push(@Req() request: AuthenticatedRequest, @Body() body: unknown): Promise<SyncDocument[]> {
    return this.syncService.push(request.accountUser.id, body)
  }

  @Sse('stream')
  stream(@Req() request: AuthenticatedRequest): Observable<MessageEvent> {
    const changes = this.syncService
      .streamChanges(request.accountUser.id)
      .pipe(map(() => ({ data: { type: 'RESYNC' } })))
    const keepAlive = interval(25_000).pipe(map(() => ({ data: { type: 'KEEPALIVE' } })))
    return concat(of({ data: { type: 'RESYNC' } }), merge(changes, keepAlive))
  }
}
