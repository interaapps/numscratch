import { bigint, boolean, index, longtext, mysqlTable, primaryKey, uniqueIndex, varchar } from 'drizzle-orm/mysql-core'

export const syncChanges = mysqlTable(
  'sync_changes',
  {
    sequence: bigint('sequence', { mode: 'number', unsigned: true }).autoincrement().notNull(),
    ownerId: varchar('owner_id', { length: 128 }).notNull(),
    documentId: varchar('document_id', { length: 64 }).notNull(),
    createdAt: bigint('created_at', { mode: 'number', unsigned: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sequence] }),
    index('sync_changes_owner_sequence_idx').on(table.ownerId, table.sequence),
  ],
)

export const documents = mysqlTable(
  'documents',
  {
    ownerId: varchar('owner_id', { length: 128 }).notNull(),
    id: varchar('id', { length: 64 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    content: longtext('content').notNull(),
    organization: longtext('organization'),
    createdAt: bigint('created_at', { mode: 'number', unsigned: true }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number', unsigned: true }).notNull(),
    revision: varchar('revision', { length: 64 }).notNull(),
    deleted: boolean('deleted').notNull().default(false),
    serverSequence: bigint('server_sequence', { mode: 'number', unsigned: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.id] }),
    index('documents_owner_sequence_idx').on(table.ownerId, table.serverSequence),
  ],
)

export type StoredDocument = typeof documents.$inferSelect

export const documentShares = mysqlTable(
  'document_shares',
  {
    token: varchar('token', { length: 64 }).notNull(),
    ownerId: varchar('owner_id', { length: 128 }).notNull(),
    documentId: varchar('document_id', { length: 64 }).notNull(),
    createdAt: bigint('created_at', { mode: 'number', unsigned: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.token] }),
    uniqueIndex('document_shares_owner_document_idx').on(table.ownerId, table.documentId),
  ],
)

export type StoredDocumentShare = typeof documentShares.$inferSelect
