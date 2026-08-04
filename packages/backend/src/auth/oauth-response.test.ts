import assert from 'node:assert/strict'
import test from 'node:test'
import { extractOAuthAccessToken } from './oauth-response'

test('extracts the token from the Axios response returned by the Accounts SDK', () => {
  assert.equal(extractOAuthAccessToken({ data: { access_token: 'wrapped-token' } }), 'wrapped-token')
})

test('also accepts a direct OAuth token payload', () => {
  assert.equal(extractOAuthAccessToken({ access_token: 'direct-token' }), 'direct-token')
})

test('rejects missing and empty access tokens', () => {
  assert.equal(extractOAuthAccessToken({ data: {} }), null)
  assert.equal(extractOAuthAccessToken({ data: { access_token: '' } }), null)
  assert.equal(extractOAuthAccessToken(null), null)
})
