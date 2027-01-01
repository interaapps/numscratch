export interface Organization {
  folder: string
  tags: string[]
  pinned: boolean
  favorite: boolean
}

export interface SyncDocument {
  organization?: Organization
  id: string
  ownerId: string
  title: string
  content: string
  createdAt: number
  updatedAt: number
  revision: string
  _deleted: boolean
}

export interface SyncCheckpoint {
  sequence: number
}

export interface SyncPushRow {
  assumedMasterState?: SyncDocument | null
  newDocumentState: SyncDocument
}
