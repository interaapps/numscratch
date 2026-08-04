import { AccountsClient, InteraAppsOAuth2Client } from '@interaapps/accounts'
import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common'
import { createHash, randomBytes } from 'node:crypto'
import { environment } from '../config/environment'
import { normalizeAccountUser } from './account-user'
import { ACCESS_TOKEN_COOKIE } from './auth.constants'
import type { AccountUser } from './auth.types'
import { extractOAuthAccessToken } from './oauth-response'
import type { Request } from 'express'

interface CachedUser {
  expiresAt: number
  user: AccountUser
}

@Injectable()
export class AuthService {
  private readonly userCache = new Map<string, CachedUser>()

  createState(): string {
    return randomBytes(32).toString('base64url')
  }

  createAuthorizationUrl(state: string): string {
    const client = this.createOAuthClient()
    return client
      .urlBuilder()
      .setRedirectUri(environment.oauth.redirectUri)
      .setScopes([...environment.oauth.scopes])
      .setState(state)
      .build()
  }

  async exchangeCode(code: string): Promise<string> {
    const response: unknown = await this.createOAuthClient().exchangeToken(code)
    const accessToken = extractOAuthAccessToken(response)
    if (!accessToken) throw new UnauthorizedException('OAuth token exchange failed')
    return accessToken
  }

  async getUserFromRequest(request: Request): Promise<AccountUser> {
    const token = request.signedCookies?.[ACCESS_TOKEN_COOKIE] as string | false | undefined
    if (!token) throw new UnauthorizedException('Login required')
    return this.getUser(token)
  }

  async tryGetUserFromRequest(request: Request): Promise<AccountUser | null> {
    try {
      return await this.getUserFromRequest(request)
    } catch {
      return null
    }
  }

  forgetToken(token: string | false | undefined): void {
    if (!token) return
    this.userCache.delete(this.tokenCacheKey(token))
  }

  private async getUser(token: string): Promise<AccountUser> {
    const cacheKey = this.tokenCacheKey(token)
    const cached = this.userCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) return cached.user

    try {
      const account = await new AccountsClient(token, environment.oauth.baseUrl).getCurrentUser()
      const user = normalizeAccountUser(account)
      if (!user) throw new Error('The Accounts API returned an invalid user profile')
      if (this.userCache.size >= 1_000 && !this.userCache.has(cacheKey)) {
        this.removeExpiredCacheEntries()
        const oldestKey = this.userCache.keys().next().value as string | undefined
        if (this.userCache.size >= 1_000 && oldestKey) this.userCache.delete(oldestKey)
      }
      this.userCache.set(cacheKey, { user, expiresAt: Date.now() + 30_000 })
      return user
    } catch {
      this.userCache.delete(cacheKey)
      throw new UnauthorizedException('The InteraApps session is no longer valid')
    }
  }

  private createOAuthClient(): InteraAppsOAuth2Client {
    if (!environment.oauth.clientId || !environment.oauth.clientSecret) {
      throw new ServiceUnavailableException('InteraApps OAuth is not configured')
    }
    return new InteraAppsOAuth2Client(
      environment.oauth.clientId,
      environment.oauth.clientSecret,
      [...environment.oauth.scopes],
      environment.oauth.baseUrl,
    )
  }

  private tokenCacheKey(token: string): string {
    return createHash('sha256').update(token).digest('hex')
  }

  private removeExpiredCacheEntries(): void {
    const now = Date.now()
    for (const [key, value] of this.userCache) {
      if (value.expiresAt <= now) this.userCache.delete(key)
    }
  }
}
