import { Body, Controller, Delete, Get, Header, Inject, MessageEvent, Param, Post, Req, Sse, UseGuards } from '@nestjs/common'
import { interval, map, merge, Observable } from 'rxjs'
import { AuthGuard } from '../auth/auth.guard'
import type { AuthenticatedRequest } from '../auth/auth.types'
import { SharesService } from './shares.service'
import type { DocumentShare, SharedDocument } from './shares.types'

@Controller('shares')
export class SharesController {
  constructor(@Inject(SharesService) private readonly sharesService: SharesService) {}

  @Get('document/:documentId')
  @UseGuards(AuthGuard)
  findForDocument(
    @Req() request: AuthenticatedRequest,
    @Param('documentId') documentId: string,
  ): Promise<DocumentShare | null> {
    return this.sharesService.findForDocument(request.accountUser.id, documentId)
  }

  @Post()
  @UseGuards(AuthGuard)
  create(
    @Req() request: AuthenticatedRequest,
    @Body('documentId') documentId: unknown,
  ): Promise<DocumentShare> {
    return this.sharesService.create(request.accountUser.id, documentId)
  }

  @Delete(':token')
  @UseGuards(AuthGuard)
  async revoke(
    @Req() request: AuthenticatedRequest,
    @Param('token') token: string,
  ): Promise<{ success: true }> {
    await this.sharesService.revoke(request.accountUser.id, token)
    return { success: true }
  }

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  getPublicDocument(@Param('token') token: string): Promise<SharedDocument> {
    return this.sharesService.getPublicDocument(token)
  }

  @Sse(':token/stream')
  streamPublicDocument(@Param('token') token: string): Observable<MessageEvent> {
    const documents = this.sharesService
      .streamPublicDocument(token)
      .pipe(map((event) => ({ data: event })))
    const keepAlive = interval(25_000).pipe(map(() => ({ data: { type: 'KEEPALIVE' } })))
    return merge(documents, keepAlive)
  }
}
