import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeFrankfurterHistory, normalizeFrankfurterRates } from './frankfurter-rates'

test('normalizes Frankfurter EUR rates to rates per USD', () => {
  assert.deepEqual(
    normalizeFrankfurterRates([
      { date: '2026-08-04', base: 'EUR', quote: 'EUR', rate: 1 },
      { date: '2026-08-04', base: 'EUR', quote: 'USD', rate: 1.25 },
      { date: '2026-08-04', base: 'EUR', quote: 'GBP', rate: 0.75 },
    ]),
    {
      base: 'USD',
      date: '2026-08-04',
      rates: { EUR: 0.8, USD: 1, GBP: 0.6 },
    },
  )
})

test('rejects malformed payloads and payloads without USD', () => {
  assert.throws(() => normalizeFrankfurterRates({}), /invalid rates payload/)
  assert.throws(
    () => normalizeFrankfurterRates([{ date: '2026-08-04', base: 'EUR', quote: 'GBP', rate: 0.75 }]),
    /USD exchange rate/,
  )
})

test('normalizes and sorts a Frankfurter history response', () => {
  const query = { base: 'EUR', quote: 'USD', from: '2025-01-01', to: '2026-01-01' }
  assert.deepEqual(
    normalizeFrankfurterHistory(
      [
        { date: '2025-02-01', base: 'EUR', quote: 'USD', rate: 1.08 },
        { date: '2025-01-01', base: 'EUR', quote: 'USD', rate: 1.04 },
        { date: '2025-01-01', base: 'EUR', quote: 'GBP', rate: 0.83 },
      ],
      query,
    ),
    {
      ...query,
      points: [
        { date: '2025-01-01', rate: 1.04 },
        { date: '2025-02-01', rate: 1.08 },
      ],
    },
  )
})
