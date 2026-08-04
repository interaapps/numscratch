import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common'
import { environment } from '../config/environment'
import { normalizeFrankfurterHistory, normalizeFrankfurterRates } from './frankfurter-rates'
import type {
  ExchangeRateHistoryQuery,
  ExchangeRateHistoryResponse,
  ExchangeRatesPayload,
  ExchangeRatesResponse,
} from './exchange-rates.types'

interface CachedRates {
  payload: ExchangeRatesPayload
  fetchedAt: number
  expiresAt: number
  etag?: string
}

interface CachedHistory {
  payload: Omit<ExchangeRateHistoryResponse, 'fetchedAt' | 'stale'>
  fetchedAt: number
  expiresAt: number
}

interface HistoryChunkResult {
  value: unknown[]
  cacheTtl: number
}

const MIN_CACHE_TTL_MS = 5 * 60 * 1_000
const MAX_CACHE_TTL_MS = 24 * 60 * 60 * 1_000
const FAILURE_RETRY_MS = 60 * 1_000
const MAX_HISTORY_CACHE_ENTRIES = 100

@Injectable()
export class ExchangeRatesService {
  private cache?: CachedRates
  private refreshPromise?: Promise<ExchangeRatesResponse>
  private retryAfter = 0
  private readonly historyCache = new Map<string, CachedHistory>()
  private readonly historyRefreshes = new Map<string, Promise<ExchangeRateHistoryResponse>>()
  private readonly historyRetryAfter = new Map<string, number>()

  getRates(): Promise<ExchangeRatesResponse> {
    const now = Date.now()
    if (this.cache && this.cache.expiresAt > now) {
      return Promise.resolve(this.toResponse(this.cache, false))
    }
    if (this.cache && this.retryAfter > now) {
      return Promise.resolve(this.toResponse(this.cache, true))
    }

    this.refreshPromise ??= this.refresh().finally(() => {
      this.refreshPromise = undefined
    })
    return this.refreshPromise
  }

  getHistory(input: {
    base?: string
    quote?: string
    from?: string
    to?: string
  }): Promise<ExchangeRateHistoryResponse> {
    const query = this.validateHistoryQuery(input)
    const key = `${query.base}:${query.quote}:${query.from}:${query.to}`
    const now = Date.now()
    const cached = this.historyCache.get(key)
    if (cached && cached.expiresAt > now) return Promise.resolve(this.toHistoryResponse(cached, false))
    if (cached && (this.historyRetryAfter.get(key) ?? 0) > now) {
      return Promise.resolve(this.toHistoryResponse(cached, true))
    }

    const running = this.historyRefreshes.get(key)
    if (running) return running
    const refresh = this.refreshHistory(key, query).finally(() => this.historyRefreshes.delete(key))
    this.historyRefreshes.set(key, refresh)
    return refresh
  }

  private async refresh(): Promise<ExchangeRatesResponse> {
    const now = Date.now()
    try {
      const headers = new Headers({ Accept: 'application/json' })
      if (this.cache?.etag) headers.set('If-None-Match', this.cache.etag)
      const response = await fetch(environment.exchangeRates.url, {
        headers,
        signal: AbortSignal.timeout(environment.exchangeRates.requestTimeoutMs),
      })

      if (response.status === 304 && this.cache) {
        this.retryAfter = 0
        this.cache.fetchedAt = now
        this.cache.expiresAt = now + this.cacheTtl(response)
        return this.toResponse(this.cache, false)
      }
      if (!response.ok) throw new Error(`Frankfurter returned HTTP ${response.status}`)

      const payload = normalizeFrankfurterRates(await response.json())
      this.cache = {
        payload,
        fetchedAt: now,
        expiresAt: now + this.cacheTtl(response),
        etag: response.headers.get('etag') ?? undefined,
      }
      this.retryAfter = 0
      return this.toResponse(this.cache, false)
    } catch {
      if (this.cache && now <= this.cache.expiresAt + environment.exchangeRates.staleTtlMs) {
        this.retryAfter = now + FAILURE_RETRY_MS
        return this.toResponse(this.cache, true)
      }
      throw new ServiceUnavailableException('Exchange rates are temporarily unavailable')
    }
  }

  private async refreshHistory(
    key: string,
    query: ExchangeRateHistoryQuery,
  ): Promise<ExchangeRateHistoryResponse> {
    const now = Date.now()
    const cached = this.historyCache.get(key)
    try {
      const chunks = await this.fetchHistoryChunks(query)
      const payload = normalizeFrankfurterHistory(chunks.flatMap((chunk) => chunk.value), query)
      const next: CachedHistory = {
        payload,
        fetchedAt: now,
        expiresAt: now + Math.min(...chunks.map((chunk) => chunk.cacheTtl)),
      }
      if (!this.historyCache.has(key) && this.historyCache.size >= MAX_HISTORY_CACHE_ENTRIES) {
        const oldestKey = this.historyCache.keys().next().value as string | undefined
        if (oldestKey) this.historyCache.delete(oldestKey)
      }
      this.historyCache.set(key, next)
      this.historyRetryAfter.delete(key)
      return this.toHistoryResponse(next, false)
    } catch {
      if (cached && now <= cached.expiresAt + environment.exchangeRates.staleTtlMs) {
        this.historyRetryAfter.set(key, now + FAILURE_RETRY_MS)
        return this.toHistoryResponse(cached, true)
      }
      throw new ServiceUnavailableException('Historical exchange rates are temporarily unavailable')
    }
  }

  private async fetchHistoryChunks(query: ExchangeRateHistoryQuery): Promise<HistoryChunkResult[]> {
    const chunks = this.splitHistoryQuery(query)
    const results = new Array<HistoryChunkResult>(chunks.length)
    let nextIndex = 0
    const workers = Array.from({ length: Math.min(3, chunks.length) }, async () => {
      while (nextIndex < chunks.length) {
        const index = nextIndex
        nextIndex += 1
        results[index] = await this.fetchHistoryChunk(chunks[index]!)
      }
    })
    await Promise.all(workers)
    return results
  }

  private async fetchHistoryChunk(query: ExchangeRateHistoryQuery): Promise<HistoryChunkResult> {
    const url = new URL(environment.exchangeRates.url)
    url.searchParams.set('base', query.base)
    url.searchParams.set('quotes', query.quote)
    url.searchParams.set('from', query.from)
    url.searchParams.set('to', query.to)
    url.searchParams.set('group', 'month')

    let lastStatus = 0
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(environment.exchangeRates.historyRequestTimeoutMs),
        })
        lastStatus = response.status
        if (response.ok) {
          const value: unknown = await response.json()
          if (!Array.isArray(value)) throw new Error('Frankfurter returned an invalid history payload')
          return { value, cacheTtl: this.cacheTtl(response) }
        }
        if (response.status < 500) break
      } catch (error) {
        if (attempt === 1) throw error
      }
    }
    throw new Error(`Frankfurter returned HTTP ${lastStatus}`)
  }

  private splitHistoryQuery(query: ExchangeRateHistoryQuery): ExchangeRateHistoryQuery[] {
    const chunks: ExchangeRateHistoryQuery[] = []
    let cursor = new Date(`${query.from}T00:00:00Z`)
    const end = new Date(`${query.to}T00:00:00Z`)
    while (cursor <= end) {
      const chunkEnd = new Date(cursor)
      chunkEnd.setUTCFullYear(chunkEnd.getUTCFullYear() + 2)
      chunkEnd.setUTCDate(chunkEnd.getUTCDate() - 1)
      if (chunkEnd > end) chunkEnd.setTime(end.getTime())
      chunks.push({
        ...query,
        from: cursor.toISOString().slice(0, 10),
        to: chunkEnd.toISOString().slice(0, 10),
      })
      cursor = new Date(chunkEnd)
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    return chunks
  }

  private cacheTtl(response: Response): number {
    const match = response.headers.get('cache-control')?.match(/(?:^|,)\s*max-age=(\d+)/i)
    const upstreamTtl = match ? Number(match[1]) * 1_000 : environment.exchangeRates.cacheTtlMs
    return Math.max(MIN_CACHE_TTL_MS, Math.min(MAX_CACHE_TTL_MS, upstreamTtl))
  }

  private toResponse(cache: CachedRates, stale: boolean): ExchangeRatesResponse {
    return {
      ...cache.payload,
      fetchedAt: new Date(cache.fetchedAt).toISOString(),
      stale,
    }
  }

  private toHistoryResponse(cache: CachedHistory, stale: boolean): ExchangeRateHistoryResponse {
    return {
      ...cache.payload,
      fetchedAt: new Date(cache.fetchedAt).toISOString(),
      stale,
    }
  }

  private validateHistoryQuery(input: {
    base?: string
    quote?: string
    from?: string
    to?: string
  }): ExchangeRateHistoryQuery {
    const base = input.base?.toUpperCase()
    const quote = input.quote?.toUpperCase()
    if (!base || !/^[A-Z]{3}$/.test(base)) throw new BadRequestException('base must be an ISO 4217 currency code')
    if (!quote || !/^[A-Z]{3}$/.test(quote)) throw new BadRequestException('quote must be an ISO 4217 currency code')
    if (base === quote) throw new BadRequestException('base and quote must be different currencies')
    if (!input.from || !this.isDate(input.from)) throw new BadRequestException('from must be a valid YYYY-MM-DD date')
    if (!input.to || !this.isDate(input.to)) throw new BadRequestException('to must be a valid YYYY-MM-DD date')
    if (input.from > input.to) throw new BadRequestException('from must not be after to')

    const maximumTo = new Date(`${input.from}T00:00:00Z`)
    maximumTo.setUTCFullYear(maximumTo.getUTCFullYear() + 50)
    if (new Date(`${input.to}T00:00:00Z`) > maximumTo) {
      throw new BadRequestException('Historical ranges cannot exceed 50 years')
    }
    return { base, quote, from: input.from, to: input.to }
  }

  private isDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const date = new Date(`${value}T00:00:00Z`)
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  }
}
