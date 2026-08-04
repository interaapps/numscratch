import { BadRequestException, Controller, Get, Inject, Post, Query, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { environment } from '../config/environment'
import { ACCESS_TOKEN_COOKIE, OAUTH_STATE_COOKIE } from './auth.constants'
import { AuthService } from './auth.service'

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Get('login')
  login(@Res() response: Response): void {
    const state = this.authService.createState()
    response.cookie(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      maxAge: 10 * 60 * 1_000,
      path: '/api/v1/auth/callback',
      sameSite: 'lax',
      secure: environment.cookies.secure,
      signed: true,
    })
    response.redirect(this.authService.createAuthorizationUrl(state))
  }

  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const expectedState = request.signedCookies?.[OAUTH_STATE_COOKIE] as string | false | undefined
    response.clearCookie(OAUTH_STATE_COOKIE, { path: '/api/v1/auth/callback' })

    if (!code || !state || !expectedState || state !== expectedState) {
      throw new BadRequestException('Invalid OAuth callback state')
    }

    const token = await this.authService.exchangeCode(code)
    response.cookie(ACCESS_TOKEN_COOKIE, token, {
      httpOnly: true,
      maxAge: 30 * 24 * 60 * 60 * 1_000,
      path: '/api/v1',
      sameSite: 'lax',
      secure: environment.cookies.secure,
      signed: true,
    })
    response.redirect(`${environment.frontendUrl}/?auth=success`)
  }

  @Get('me')
  async me(@Req() request: Request): Promise<{ user: Awaited<ReturnType<AuthService['tryGetUserFromRequest']>> }> {
    return { user: await this.authService.tryGetUserFromRequest(request) }
  }

  @Post('logout')
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): { success: true } {
    this.authService.forgetToken(request.signedCookies?.[ACCESS_TOKEN_COOKIE] as string | false | undefined)
    response.clearCookie(ACCESS_TOKEN_COOKIE, { path: '/api/v1' })
    return { success: true }
  }
}
