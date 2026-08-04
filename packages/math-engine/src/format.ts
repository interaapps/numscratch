import type { RuntimeValue } from './types.ts'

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

export function formatValue(value: RuntimeValue): string {
  switch (value.kind) {
    case 'quantity': {
      const factor = value.displayUnit?.factor ?? 1
      const formatted = formatNumber(value.value / factor)
      return value.displayUnit ? `${formatted} ${value.displayUnit.symbol}` : formatted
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
    case 'list':
      return `[${value.items.map(formatValue).join(', ')}]`
    case 'object':
      return `{ ${Object.entries(value.entries)
        .map(([key, entry]) => `${key}: ${formatValue(entry)}`)
        .join(', ')} }`
  }
}
