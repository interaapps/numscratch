import { DEFAULT_CURRENCY_RATES_PER_USD } from '@numscratch/math-engine'
import { apiRequest } from './api'

const CACHE_KEY = 'numscratch.exchangeRates.v1'

interface ExchangeRatesResponse {
  base: 'USD'
  date: string
  rates: Record<string, number>
  fetchedAt: string
  stale: boolean
}

export interface ExchangeRateHistoryPoint {
  date: string
  rate: number
}

interface ExchangeRateHistoryResponse {
  base: string
  quote: string
  from: string
  to: string
  points: ExchangeRateHistoryPoint[]
  fetchedAt: string
  stale: boolean
}

function normalizeRates(value: unknown): Readonly<Record<string, number>> | null {
  if (!value || typeof value !== 'object') return null
  const rates = Object.fromEntries(
    Object.entries(value).filter(
      ([currency, rate]) =>
        /^[A-Z]{3}$/.test(currency) &&
        typeof rate === 'number' &&
        Number.isFinite(rate) &&
        rate > 0,
    ),
  )
  if (rates.USD !== 1) return null
  return Object.freeze({ ...DEFAULT_CURRENCY_RATES_PER_USD, ...rates })
}

export function readCachedExchangeRates(): Readonly<Record<string, number>> {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { rates?: unknown } | null
    return normalizeRates(cached?.rates) ?? DEFAULT_CURRENCY_RATES_PER_USD
  } catch {
    return DEFAULT_CURRENCY_RATES_PER_USD
  }
}

export async function fetchExchangeRates(): Promise<Readonly<Record<string, number>>> {
  const response = await apiRequest<ExchangeRatesResponse>('/exchange-rates')
  const rates = normalizeRates(response.rates)
  if (!rates || response.base !== 'USD') throw new Error('The backend returned invalid exchange rates')
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ date: response.date, fetchedAt: response.fetchedAt, rates }),
    )
  } catch {
    // Rates still work for this session when browser storage is unavailable.
  }
  return rates
}

export async function fetchExchangeRateHistory(input: {
  base: string
  quote: string
  from: string
  to: string
}): Promise<ExchangeRateHistoryPoint[]> {
  const query = new URLSearchParams(input)
  const response = await apiRequest<ExchangeRateHistoryResponse>(`/exchange-rates/history?${query}`)
  if (response.base !== input.base || response.quote !== input.quote) {
    throw new Error('The backend returned history for an unexpected currency pair')
  }

  const points = response.points.filter(
    (point) =>
      /^\d{4}-\d{2}-\d{2}$/.test(point.date) &&
      Number.isFinite(point.rate) &&
      point.rate > 0,
  )
  if (points.length === 0) throw new Error('No historical exchange rates are available')
  return points
}
