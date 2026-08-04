import type { Request } from 'express'

export interface AccountUser {
  id: string
  name: string
  displayName: string
  avatarUrl: string | null
}

export interface AuthenticatedRequest extends Request {
  accountUser: AccountUser
}
