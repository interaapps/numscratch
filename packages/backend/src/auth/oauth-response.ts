interface OAuthTokenPayload {
  access_token?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function extractOAuthAccessToken(response: unknown): string | null {
  if (!isRecord(response)) return null

  const directToken = (response as OAuthTokenPayload).access_token
  if (typeof directToken === 'string' && directToken.length > 0) return directToken

  const payload = response.data
  if (!isRecord(payload)) return null

  const wrappedToken = (payload as OAuthTokenPayload).access_token
  return typeof wrappedToken === 'string' && wrappedToken.length > 0 ? wrappedToken : null
}
