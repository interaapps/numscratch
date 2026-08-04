export interface SyncDocument {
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
