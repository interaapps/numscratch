import type { SyncDocument } from './sync.types'

export function syncDocumentsEqual(left: SyncDocument, right: SyncDocument): boolean {
  return (
    left.id === right.id &&
    left.ownerId === right.ownerId &&
    left.title === right.title &&
    left.content === right.content &&
    left.createdAt === right.createdAt &&
    left.updatedAt === right.updatedAt &&
    left.revision === right.revision &&
    left._deleted === right._deleted
  )
}
