import { formatColor } from './calculations.ts'
import type { Dimension, DisplayUnit, RuntimeValue } from './types.ts'
import { createDimension, dimensionsEqual } from './units.ts'

const numberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 10,
  useGrouping: true,
})

export function formatNumber(value: number): string {
  if (Number.isNaN(value)) return 'NaN'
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
  const normalizeProduct = (product: string): string => {
    const factors = new Map<string, number>()
    for (const rawFactor of product.split('·')) {
      const match = rawFactor.match(/^(.+?)(?:\^(\d+)|([²³]))?$/)
      const base = match?.[1] ?? rawFactor
      const exponent = match?.[2]
        ? Number(match[2])
        : match?.[3] === '²'
          ? 2
          : match?.[3] === '³'
            ? 3
            : 1
      factors.set(base, (factors.get(base) ?? 0) + exponent)
    }

    const entries = [...factors.entries()].sort(([left], [right]) => {
      const leftCurrency = /^[A-Z]{3}$/.test(left) ? 0 : 1
      const rightCurrency = /^[A-Z]{3}$/.test(right) ? 0 : 1
      return leftCurrency - rightCurrency
    })
    return entries
      .map(([base, exponent]) => {
        if (exponent === 1) return base
        if (exponent === 2) return `${base}²`
        if (exponent === 3) return `${base}³`
        return `${base}^${exponent}`
      })
      .join('·')
  }

  const [numerator, ...denominators] = symbol.split('/')
  return [normalizeProduct(numerator!), ...denominators.map(normalizeProduct)].join('/')
}

export function formatValue(value: RuntimeValue): string {
  switch (value.kind) {
    case 'color': return formatColor(value)
    case 'zoned': return value.text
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
      if (symbol === '%') return `${formatted}%`
      return `${formatted} ${symbol}`
    }
    case 'currency':
      return `${formatNumber(value.amount)} ${value.currency}`
    case 'date': {
      const date = new Date(value.timestamp)
      const year = date.getFullYear().toString().padStart(4, '0')
      const month = (date.getMonth() + 1).toString().padStart(2, '0')
      const day = date.getDate().toString().padStart(2, '0')
      const datePart = `${year}-${month}-${day}`
      if (value.precision === 'date') return datePart
      const hour = date.getHours().toString().padStart(2, '0')
      const minute = date.getMinutes().toString().padStart(2, '0')
      const second = date.getSeconds().toString().padStart(2, '0')
      if (value.precision === 'minute') return `${datePart}T${hour}:${minute}`
      const secondPart = `${datePart}T${hour}:${minute}:${second}`
      if (value.precision === 'second') return secondPart
      const millisecond = date.getMilliseconds().toString().padStart(3, '0')
      return `${secondPart}.${millisecond}`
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
