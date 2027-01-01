import assert from 'node:assert/strict'
import test from 'node:test'
import { parseOrganization, syncDocumentsEqual } from './sync-document'
import type { SyncDocument } from './sync.types'

const document: SyncDocument = {
  id: 'document-1',
  ownerId: 'account-1',
  title: 'Budget',
  content: 'income = 1000 EUR',
  createdAt: 1,
  updatedAt: 2,
  revision: 'revision-1',
  _deleted: false,
}

test('equal sync documents are idempotent', () => {
  assert.equal(syncDocumentsEqual(document, { ...document }), true)
})

test('content, revision, and tombstone changes are conflicts', () => {
  assert.equal(syncDocumentsEqual(document, { ...document, content: 'income = 2000 EUR' }), false)
  assert.equal(syncDocumentsEqual(document, { ...document, revision: 'revision-2' }), false)
  assert.equal(syncDocumentsEqual(document, { ...document, _deleted: true }), false)
})

test('organization is private sync metadata and participates in conflict detection', () => {
  const organization = { folder: 'Home', tags: ['budget'], pinned: true, favorite: false }
  assert.equal(parseOrganization(undefined), undefined)
  assert.deepEqual(parseOrganization({ ...organization, extra: true }), organization)
  assert.throws(() => parseOrganization({ ...organization, tags: [1] }))
  assert.throws(() => parseOrganization({ ...organization, folder: 'a'.repeat(101) }))
  assert.equal(syncDocumentsEqual(document, { ...document, organization }), false)
})
