import { ForbiddenException, Injectable, type NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import { environment } from '../config/environment'

@Injectable()
export class OriginMiddleware implements NestMiddleware {
  use(request: Request, _response: Response, next: NextFunction): void {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      next()
      return
    }

    const origin = request.get('origin')
    const allowedOrigin = new URL(environment.frontendUrl).origin
    if (origin) {
      try {
        if (new URL(origin).origin !== allowedOrigin) {
          throw new ForbiddenException('Request origin is not allowed')
        }
      } catch (error) {
        if (error instanceof ForbiddenException) throw error
        throw new ForbiddenException('Request origin is invalid')
      }
    }
    next()
  }
}
