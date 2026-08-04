const DEVELOPMENT_COOKIE_SECRET = 'development-only-cookie-secret-change-me'

function booleanValue(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback
  return value === 'true' || value === '1'
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback
}

export const environment = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number.parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl:
    process.env.DATABASE_URL ?? 'mysql://numscratch:numscratch@localhost:3306/numscratch',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  publicUrl: process.env.PUBLIC_URL ?? 'http://localhost:5173',
  staticRoot: process.env.STATIC_ROOT,
  oauth: {
    clientId: process.env.INTERAAPPS_CLIENT_ID ?? '',
    clientSecret: process.env.INTERAAPPS_CLIENT_SECRET ?? '',
    baseUrl: process.env.INTERAAPPS_ACCOUNTS_URL ?? 'https://accounts.interaapps.de',
    redirectUri:
      process.env.INTERAAPPS_REDIRECT_URI ??
      `${process.env.PUBLIC_URL ?? 'http://localhost:5173'}/api/v1/auth/callback`,
    scopes: (process.env.INTERAAPPS_SCOPES ?? 'user').split(/\s+/).filter(Boolean),
  },
  exchangeRates: {
    url: process.env.FRANKFURTER_RATES_URL ?? 'https://api.frankfurter.dev/v2/rates',
    cacheTtlMs: positiveInteger(process.env.EXCHANGE_RATE_CACHE_TTL_MS, 6 * 60 * 60 * 1_000),
    staleTtlMs: positiveInteger(process.env.EXCHANGE_RATE_STALE_TTL_MS, 7 * 24 * 60 * 60 * 1_000),
    requestTimeoutMs: positiveInteger(process.env.EXCHANGE_RATE_REQUEST_TIMEOUT_MS, 5_000),
    historyRequestTimeoutMs: positiveInteger(
      process.env.EXCHANGE_RATE_HISTORY_REQUEST_TIMEOUT_MS,
      30_000,
    ),
  },
  cookies: {
    secret: process.env.COOKIE_SECRET ?? DEVELOPMENT_COOKIE_SECRET,
    secure: booleanValue(process.env.COOKIE_SECURE, process.env.NODE_ENV === 'production'),
  },
} as const

export function validateEnvironment(): void {
  if (!Number.isInteger(environment.port) || environment.port <= 0) {
    throw new Error('PORT must be a positive integer')
  }
  if (environment.nodeEnv === 'production' && environment.cookies.secret === DEVELOPMENT_COOKIE_SECRET) {
    throw new Error('COOKIE_SECRET must be configured in production')
  }
  if (environment.nodeEnv === 'production' && !environment.oauth.clientId) {
    throw new Error('INTERAAPPS_CLIENT_ID must be configured in production')
  }
  if (environment.nodeEnv === 'production' && !environment.oauth.clientSecret) {
    throw new Error('INTERAAPPS_CLIENT_SECRET must be configured in production')
  }
  let ratesUrl: URL
  try {
    ratesUrl = new URL(environment.exchangeRates.url)
  } catch (cause) {
    throw new Error('FRANKFURTER_RATES_URL must be a valid URL', { cause })
  }
  if (ratesUrl.protocol !== 'https:' && environment.nodeEnv === 'production') {
    throw new Error('FRANKFURTER_RATES_URL must use HTTPS in production')
  }
}
