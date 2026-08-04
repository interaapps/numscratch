import {
  BUILTIN_FUNCTION_NAMES,
  CONSTANT_NAMES,
  isBuiltinName,
  isConstantName,
} from './evaluator.ts'
import {
  CURRENCY_CODES,
  CURRENCY_SYMBOLS,
  createDimension,
  dimensionsEqual,
  getUnit,
  isCurrencyCode,
  UNIT_COMPLETION_NAMES,
} from './units.ts'
import type { HighlightToken, HighlightTokenKind, LanguageCompletion, RuntimeValue } from './types.ts'

const KEYWORDS = new Set(['to', 'today', 'now', 'tomorrow', 'yesterday'])

const FUNCTION_DETAILS: Readonly<Record<string, string>> = Object.freeze({
  sqrt: 'Square root',
  round: 'Round to an optional precision',
  floor: 'Round down',
  ceil: 'Round up',
  abs: 'Absolute value',
  min: 'Smallest argument',
  max: 'Largest argument',
  sum: 'Sum all arguments',
  avg: 'Average of all arguments',
  mean: 'Average of all arguments',
  count: 'Number of collection items',
  first: 'First collection item',
  last: 'Last collection item',
  values: 'Object values as a list',
  pow: 'Raise a value to a power',
  sin: 'Sine',
  cos: 'Cosine',
  tan: 'Tangent',
  asin: 'Inverse sine',
  acos: 'Inverse cosine',
  atan: 'Inverse tangent',
  ln: 'Natural logarithm',
  log: 'Logarithm with an optional base',
  exp: 'Exponential function',
  area: 'Rectangle area from width and height',
  squareArea: 'Square area from side length',
  triangleArea: 'Triangle area from base and height',
  circleArea: 'Circle area from radius',
  perimeter: 'Rectangle perimeter from width and height',
  circumference: 'Circle circumference from radius',
  volume: 'Cuboid volume from three side lengths',
  sphereVolume: 'Sphere volume from radius',
  cylinderVolume: 'Cylinder volume from radius and height',
})

const STATIC_COMPLETIONS: readonly LanguageCompletion[] = Object.freeze([
  ...BUILTIN_FUNCTION_NAMES.map((name) => ({
    label: name,
    insertText: `${name}()`,
    kind: 'function' as const,
    detail: FUNCTION_DETAILS[name] ?? 'Built-in function',
  })),
  ...CONSTANT_NAMES.map((name) => ({
    label: name,
    insertText: name,
    kind: 'constant' as const,
    detail: 'Mathematical constant',
  })),
  ...['today', 'now', 'tomorrow', 'yesterday', 'to'].map((name) => ({
    label: name,
    insertText: name,
    kind: 'keyword' as const,
    detail: name === 'to' ? 'Convert to a unit or currency' : 'Date and time value',
  })),
  ...UNIT_COMPLETION_NAMES.map((name) => ({
    label: name,
    insertText: name,
    kind: 'unit' as const,
    detail: 'Unit',
  })),
  ...[...CURRENCY_CODES].map((name) => ({
    label: name,
    insertText: name,
    kind: 'currency' as const,
    detail: 'Currency',
  })),
])

export function getLanguageCompletions(): readonly LanguageCompletion[] {
  return STATIC_COMPLETIONS
}

export function getCompatibleConversionCompletions(value: RuntimeValue): LanguageCompletion[] {
  if (value.kind === 'currency') {
    return [...CURRENCY_CODES].map((name) => ({
      label: name,
      insertText: name,
      kind: 'currency',
      detail: `Convert ${value.currency} to ${name}`,
    }))
  }
  if (value.kind !== 'quantity') return []

  const compatibleUnits = UNIT_COMPLETION_NAMES
    .filter((name) => {
      const unit = getUnit(name)
      return unit && dimensionsEqual(unit.dimension, value.dimension)
    })
    .map((name) => ({
      label: name,
      insertText: name,
      kind: 'unit' as const,
      detail: 'Compatible unit',
    }))

  if (dimensionsEqual(value.dimension, createDimension({ currency: 1, time: -1 }))) {
    const sourceCurrency = value.displayUnit?.symbol.match(/^([A-Z]{3})\//)?.[1]
    const currencies = [...new Set([sourceCurrency, 'USD', 'EUR', 'GBP', 'JPY'].filter(Boolean))]
    for (const currency of currencies) {
      for (const period of ['hour', 'day', 'week', 'month', 'year']) {
        const name = `${currency}/${period}`
        compatibleUnits.push({ label: name, insertText: name, kind: 'unit', detail: 'Currency rate' })
      }
    }
  }
  return compatibleUnits
}

function classifyIdentifier(value: string, followingSource: string): HighlightTokenKind {
  if (KEYWORDS.has(value.toLowerCase())) return 'keyword'
  if (isConstantName(value)) return 'constant'
  if (isCurrencyCode(value)) return 'currency'
  if (getUnit(value)) return 'unit'
  if (isBuiltinName(value) || /^\s*\(/.test(followingSource)) return 'function'
  return 'identifier'
}

export function tokenizeForHighlighting(source: string): HighlightToken[] {
  const tokens: HighlightToken[] = []
  let cursor = 0

  while (cursor < source.length) {
    const rest = source.slice(cursor)
    const whitespace = rest.match(/^\s+/)
    if (whitespace) {
      tokens.push({ kind: 'whitespace', value: whitespace[0] })
      cursor += whitespace[0].length
      continue
    }

    const comment = rest.match(/^#[^\n]*/)
    if (comment) {
      tokens.push({ kind: 'comment', value: comment[0] })
      cursor += comment[0].length
      continue
    }

    const date = rest.match(/^\d{4}-\d{2}-\d{2}(?!\d)/)
    if (date) {
      tokens.push({ kind: 'date', value: date[0] })
      cursor += date[0].length
      continue
    }

    const number = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
    if (number) {
      tokens.push({ kind: 'number', value: number[0] })
      cursor += number[0].length
      continue
    }

    const symbolicUnit = rest.match(/^(?:°C|°F|°)/)
    if (symbolicUnit) {
      tokens.push({ kind: 'unit', value: symbolicUnit[0] })
      cursor += symbolicUnit[0].length
      continue
    }

    const currencySymbol = CURRENCY_SYMBOLS[rest[0] ?? '']
    if (currencySymbol) {
      tokens.push({ kind: 'currency', value: rest[0]! })
      cursor += 1
      continue
    }

    const identifier = rest.match(/^[\p{L}_][\p{L}\p{N}_]*/u)
    if (identifier) {
      const value = identifier[0]
      tokens.push({
        kind: classifyIdentifier(value, rest.slice(value.length)),
        value,
      })
      cursor += value.length
      continue
    }

    const character = rest[0]!
    tokens.push({
      kind: '+-*/^%!=(),.[]{}×÷'.includes(character) ? 'operator' : 'text',
      value: character,
    })
    cursor += 1
  }

  return tokens
}
