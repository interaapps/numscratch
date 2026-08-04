import type {
  ExchangeRateHistoryPayload,
  ExchangeRateHistoryQuery,
  ExchangeRatesPayload,
} from './exchange-rates.types'

interface FrankfurterRate {
  date: string
  base: string
  quote: string
  rate: number
}

function isFrankfurterRate(value: unknown): value is FrankfurterRate {
  if (!value || typeof value !== 'object') return false
  const rate = value as Partial<FrankfurterRate>
  return (
    typeof rate.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(rate.date) &&
    typeof rate.base === 'string' &&
    /^[A-Z]{3}$/.test(rate.base) &&
    typeof rate.quote === 'string' &&
    /^[A-Z]{3}$/.test(rate.quote) &&
    typeof rate.rate === 'number' &&
    Number.isFinite(rate.rate) &&
    rate.rate > 0
  )
}

export function normalizeFrankfurterRates(value: unknown): ExchangeRatesPayload {
  if (!Array.isArray(value)) throw new Error('Frankfurter returned an invalid rates payload')

  const entries = value.filter(isFrankfurterRate)
  const base = entries[0]?.base
  if (!base || entries.some((entry) => entry.base !== base)) {
    throw new Error('Frankfurter returned inconsistent base currencies')
  }

  const ratesPerBase: Record<string, number> = { [base]: 1 }
  let date = ''
  for (const entry of entries) {
    ratesPerBase[entry.quote] = entry.rate
    if (entry.date > date) date = entry.date
  }

  const usdPerBase = ratesPerBase.USD
  if (!usdPerBase) throw new Error('Frankfurter did not return a USD exchange rate')

  const rates = Object.fromEntries(
    Object.entries(ratesPerBase).map(([currency, rate]) => [currency, rate / usdPerBase]),
  )
  rates.USD = 1

  return { base: 'USD', date, rates }
}

export function normalizeFrankfurterHistory(
  value: unknown,
  query: ExchangeRateHistoryQuery,
): ExchangeRateHistoryPayload {
  if (!Array.isArray(value)) throw new Error('Frankfurter returned an invalid history payload')

  const pointsByDate = new Map(
    value
    .filter(isFrankfurterRate)
    .filter((entry) => entry.base === query.base && entry.quote === query.quote)
    .filter((entry) => entry.date >= query.from && entry.date <= query.to)
    .map(({ date, rate }) => ({ date, rate }))
    .map((point) => [point.date, point] as const),
  )
  const points = [...pointsByDate.values()]
    .sort((left, right) => left.date.localeCompare(right.date))

  if (points.length === 0) throw new Error('Frankfurter returned no historical rates')
  return { ...query, points }
}
