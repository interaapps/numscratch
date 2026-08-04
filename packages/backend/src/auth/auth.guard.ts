import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common'
import { AuthService } from './auth.service'
import type { AuthenticatedRequest } from './auth.types'

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    request.accountUser = await this.authService.getUserFromRequest(request)
    return true
  }
}
