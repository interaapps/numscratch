import { BadRequestException } from '@nestjs/common'
import type { Organization, SyncDocument } from './sync.types'

export function syncDocumentsEqual(left: SyncDocument, right: SyncDocument): boolean {
  return (
    left.id === right.id &&
    left.ownerId === right.ownerId &&
    left.title === right.title &&
    left.content === right.content &&
    JSON.stringify(left.organization) === JSON.stringify(right.organization) &&
    left.createdAt === right.createdAt &&
    left.updatedAt === right.updatedAt &&
    left.revision === right.revision &&
    left._deleted === right._deleted
  )
}

export function parseOrganization(value: unknown): Organization | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null) throw new BadRequestException('Invalid organization')
  const { folder, tags, pinned, favorite } = value as Record<string, unknown>
  if (typeof folder !== 'string' || folder.length > 100 ||
      !Array.isArray(tags) || tags.length > 30 ||
      tags.some(tag => typeof tag !== 'string' || tag.length === 0 || tag.length > 50) ||
      typeof pinned !== 'boolean' || typeof favorite !== 'boolean') {
    throw new BadRequestException('Invalid organization')
  }
  return { folder, tags, pinned, favorite }
}
