import type { AccountUser } from './auth.types'

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null
}

function recordsFrom(value: unknown): UnknownRecord[] {
  if (!isRecord(value)) return []

  const records = [value]
  for (const key of ['user', 'profile', 'data']) {
    const nested = value[key]
    if (isRecord(nested)) records.push(nested)
  }
  return records
}

function readString(records: UnknownRecord[], keys: string[]): string | null {
  for (const record of records) {
    for (const key of keys) {
      const value = record[key]
      if (typeof value === 'string' && value.trim().length > 0) return value.trim()
    }
  }
  return null
}

function readId(records: UnknownRecord[]): string | null {
  for (const record of records) {
    const value = record.id
    if (typeof value === 'string' && value.length > 0) return value
    if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  }
  return null
}

export function normalizeAccountUser(account: unknown): AccountUser | null {
  const records = recordsFrom(account)
  const id = readId(records)
  if (!id) return null

  const name =
    readString(records, ['name', 'username', 'user_name', 'preferred_username']) ?? `account-${id}`
  const displayName =
    readString(records, ['full_name', 'display_name', 'displayName', 'nickname']) ?? name
  const avatarUrl = readString(records, [
    'profile_picture',
    'profilePicture',
    'avatar_url',
    'avatarUrl',
    'picture',
  ])

  return { id, name, displayName, avatarUrl }
}
