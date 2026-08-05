import type { Dimension, DisplayUnit, RuntimeValue } from './types.ts'
import { createDimension, dimensionsEqual } from './units.ts'

const numberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 10,
  useGrouping: true,
})

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return value > 0 ? 'Infinity' : '-Infinity'
  const absolute = Math.abs(value)
  if (absolute !== 0 && (absolute >= 1e12 || absolute < 1e-9)) {
    return value.toExponential(8).replace(/\.0+(?=e)/, '')
  }
  return numberFormatter.format(Object.is(value, -0) ? 0 : value)
}

function formatDuration(totalSeconds: number): string {
  const sign = totalSeconds < 0 ? '-' : ''
  let remaining = Math.abs(totalSeconds)
  const parts: string[] = []
  const units = [
    { symbol: 'day', seconds: 86_400 },
    { symbol: 'h', seconds: 3_600 },
    { symbol: 'min', seconds: 60 },
  ]
  for (const unit of units) {
    if (remaining < unit.seconds) continue
    const amount = Math.floor(remaining / unit.seconds)
    parts.push(`${formatNumber(amount)} ${unit.symbol}`)
    remaining -= amount * unit.seconds
    if (parts.length === 2) break
  }
  if (parts.length < 2 && (remaining > 1e-9 || parts.length === 0)) {
    parts.push(`${formatNumber(remaining)} sec`)
  }
  return `${sign}${parts.join(' ')}`
}

function scaledDisplay(symbols: Array<[number, string]>, value: number): DisplayUnit {
  const absolute = Math.abs(value)
  for (const [factor, symbol] of symbols) {
    if (absolute >= factor) return { symbol, factor }
  }
  const [factor, symbol] = symbols[symbols.length - 1]!
  return { symbol, factor }
}

function preferredDerivedDisplay(
  value: number,
  dimension: Dimension,
  symbol: string | undefined,
): DisplayUnit | undefined {
  if (symbol && !symbol.includes('·') && !symbol.includes('/')) return undefined
  if (dimensionsEqual(createDimension({ mass: 1, length: 2, time: -3 }), dimension)) {
    return scaledDisplay([[1e9, 'GW'], [1e6, 'MW'], [1e3, 'kW'], [1, 'W']], value)
  }
  if (dimensionsEqual(createDimension({ mass: 1, length: -1, time: -2 }), dimension)) {
    return scaledDisplay([[1e6, 'MPa'], [1e3, 'kPa'], [1, 'Pa']], value)
  }
  if (dimensionsEqual(createDimension({ time: -1 }), dimension) && symbol?.includes('/')) {
    return scaledDisplay([[1e9, 'GHz'], [1e6, 'MHz'], [1e3, 'kHz'], [1, 'Hz']], value)
  }
  if (dimensionsEqual(createDimension({ mass: 1, length: 2, time: -3, current: -2 }), dimension)) {
    return scaledDisplay([[1e6, 'MΩ'], [1e3, 'kΩ'], [1, 'Ω']], value)
  }
  return undefined
}

function normalizeUnitSymbol(symbol: string): string {
  const squaredProduct = symbol.match(/^(.+)\^2·(.+)$/)
  if (squaredProduct && squaredProduct[1] === squaredProduct[2]) return `${squaredProduct[1]}³`
  const productSquared = symbol.match(/^(.+)·(.+)\^2$/)
  if (productSquared && productSquared[1] === productSquared[2]) return `${productSquared[1]}³`
  return symbol
    .replace(/^(.+)·\1·\1$/, '$1³')
    .replace(/^(.+)·\1$/, '$1²')
    .replace(/\^2$/, '²')
    .replace(/\^3$/, '³')
}

export function formatValue(value: RuntimeValue): string {
  switch (value.kind) {
    case 'quantity': {
      if (
        dimensionsEqual(value.dimension, createDimension({ time: 1 })) &&
        (!value.displayUnit || value.displayUnit.symbol.includes('/'))
      ) {
        return formatDuration(value.value)
      }
      const derivedDisplay = preferredDerivedDisplay(
        value.value,
        value.dimension,
        value.displayUnit?.symbol,
      )
      const display = derivedDisplay ?? value.displayUnit
      const factor = display?.factor ?? 1
      const offset = display?.offset ?? 0
      const formatted = formatNumber((value.value - offset) / factor)
      if (!display) return formatted
      const symbol = normalizeUnitSymbol(display.symbol)
      return `${formatted} ${symbol}`
    }
    case 'currency':
      return `${formatNumber(value.amount)} ${value.currency}`
    case 'date': {
      const date = new Date(value.timestamp)
      const year = date.getFullYear().toString().padStart(4, '0')
      const month = (date.getMonth() + 1).toString().padStart(2, '0')
      const day = date.getDate().toString().padStart(2, '0')
      return `${year}-${month}-${day}`
    }
    case 'function':
      return `ƒ ${value.name}(${value.parameters.join(', ')})`
    case 'fraction':
      return value.denominator === 1
        ? formatNumber(value.numerator)
        : `${formatNumber(value.numerator)}/${formatNumber(value.denominator)}`
    case 'complex': {
      if (value.imaginary === 0) return formatNumber(value.real)
      if (value.real === 0) return `${formatNumber(value.imaginary)}i`
      const sign = value.imaginary < 0 ? '-' : '+'
      return `${formatNumber(value.real)} ${sign} ${formatNumber(Math.abs(value.imaginary))}i`
    }
    case 'list':
      return `[${value.items.map(formatValue).join(', ')}]`
    case 'object':
      return `{ ${Object.entries(value.entries)
        .map(([key, entry]) => `${key}: ${formatValue(entry)}`)
        .join(', ')} }`
  }
}
