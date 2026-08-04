import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeAccountUser } from './account-user'

test('normalizes the documented Accounts user response', () => {
  assert.deepEqual(
    normalizeAccountUser({
      id: 53,
      name: 'jules',
      full_name: 'Jules Example',
      profile_picture: 'https://accounts.example/avatar.png',
    }),
    {
      id: '53',
      name: 'jules',
      displayName: 'Jules Example',
      avatarUrl: 'https://accounts.example/avatar.png',
    },
  )
})

test('normalizes alternative and nested profile fields', () => {
  assert.deepEqual(
    normalizeAccountUser({
      id: '53',
      profile: { username: 'jules', display_name: 'Jules Example', avatar_url: '/avatar.png' },
    }),
    {
      id: '53',
      name: 'jules',
      displayName: 'Jules Example',
      avatarUrl: '/avatar.png',
    },
  )
})

test('returns a stable fallback for an id-only profile', () => {
  assert.deepEqual(normalizeAccountUser({ id: 53 }), {
    id: '53',
    name: 'account-53',
    displayName: 'account-53',
    avatarUrl: null,
  })
})

test('rejects responses without an account id', () => {
  assert.equal(normalizeAccountUser({ name: 'jules' }), null)
})
