import {
  addRxPlugin,
  createRxDatabase,
  type RxCollection,
  type RxConflictHandler,
  type RxDatabase,
  type RxDocument,
  type RxJsonSchema,
} from 'rxdb/plugins/core'
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie'

import { RxDBMigrationSchemaPlugin } from 'rxdb/plugins/migration-schema'

addRxPlugin(RxDBMigrationSchemaPlugin)

export interface Organization {
  folder: string
  tags: readonly string[]
  pinned: boolean
  favorite: boolean
}

export interface NumscratchDocumentData {
  organization?: Organization
  id: string
  ownerId: string
  title: string
  content: string
  createdAt: number
  updatedAt: number
  revision: string
}

export type NumscratchDocument = RxDocument<NumscratchDocumentData>
export type NumscratchCollection = RxCollection<NumscratchDocumentData>
export type NumscratchDatabase = RxDatabase<{ documents: NumscratchCollection }>

const documentSchema: RxJsonSchema<NumscratchDocumentData> = {
  title: 'numscratch document',
  version: 1,
  primaryKey: 'id',
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', maxLength: 64 },
    ownerId: { type: 'string', maxLength: 128 },
    title: { type: 'string', maxLength: 255 },
    organization: {
      type: 'object',
      properties: {
        folder: { type: 'string', maxLength: 100 },
        tags: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 50 } },
        favorite: { type: 'boolean' },
        pinned: { type: 'boolean' },
      },
      required: ['folder', 'tags', 'favorite', 'pinned'],
      additionalProperties: false,
    },
    content: { type: 'string', maxLength: 1_000_000 },
    createdAt: { type: 'number', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 },
    updatedAt: { type: 'number', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 },
    revision: { type: 'string', maxLength: 64 },
  },
  required: ['id', 'ownerId', 'title', 'content', 'createdAt', 'updatedAt', 'revision'],
  indexes: ['ownerId', 'updatedAt'],
}

function documentsEqual(left: NumscratchDocumentData, right: NumscratchDocumentData): boolean {
  return (
    left.id === right.id &&
    left.ownerId === right.ownerId &&
    left.title === right.title &&
    left.organization?.folder === right.organization?.folder &&
    left.organization?.pinned === right.organization?.pinned &&
    left.organization?.favorite === right.organization?.favorite &&
    JSON.stringify(left.organization?.tags) === JSON.stringify(right.organization?.tags) &&
    left.content === right.content &&
    left.createdAt === right.createdAt &&
    left.updatedAt === right.updatedAt &&
    left.revision === right.revision &&
    Boolean((left as NumscratchDocumentData & { _deleted?: boolean })._deleted) ===
      Boolean((right as NumscratchDocumentData & { _deleted?: boolean })._deleted)
  )
}

const conflictHandler: RxConflictHandler<NumscratchDocumentData> = {
  isEqual: documentsEqual,
  resolve(input) {
    const remote = input.realMasterState
    const local = input.newDocumentState
    if (local.updatedAt !== remote.updatedAt) {
      return Promise.resolve(local.updatedAt > remote.updatedAt ? local : remote)
    }
    return Promise.resolve(local.revision > remote.revision ? local : remote)
  },
}

let databasePromise: Promise<NumscratchDatabase> | undefined

export function getDocumentDatabase(): Promise<NumscratchDatabase> {
  databasePromise ??= createDatabase()
  return databasePromise
}

async function createDatabase(): Promise<NumscratchDatabase> {
  const database = await createRxDatabase<{ documents: NumscratchCollection }>({
    name: 'numscratch',
    storage: getRxStorageDexie(),
    multiInstance: true,
    eventReduce: true,
    closeDuplicates: true,
  })
  await database.addCollections({
    documents: {
      schema: documentSchema,
      migrationStrategies: { 1: document => document },
      conflictHandler,
      liveQueryUpdateThrottleTime: 40,
    },
  })
  return database
}
