export interface ExchangeRatesPayload {
  base: 'USD'
  date: string
  rates: Record<string, number>
}

export interface ExchangeRatesResponse extends ExchangeRatesPayload {
  fetchedAt: string
  stale: boolean
}

export interface ExchangeRateHistoryPoint {
  date: string
  rate: number
}

export interface ExchangeRateHistoryQuery {
  base: string
  quote: string
  from: string
  to: string
}

export interface ExchangeRateHistoryPayload extends ExchangeRateHistoryQuery {
  points: ExchangeRateHistoryPoint[]
}

export interface ExchangeRateHistoryResponse extends ExchangeRateHistoryPayload {
  fetchedAt: string
  stale: boolean
}
