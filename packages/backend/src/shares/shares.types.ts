export interface SharedDocument {
  id: string
  title: string
  content: string
  updatedAt: number
  revision: string
}

export interface DocumentShare {
  token: string
  documentId: string
  createdAt: number
}

export type ShareStreamEvent =
  | { type: 'DOCUMENT'; document: SharedDocument }
  | { type: 'UNAVAILABLE' }
