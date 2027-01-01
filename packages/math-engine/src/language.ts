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
import { readBasedNumberLiteral } from './numeric-literals.ts'

const KEYWORDS = new Set(['to', 'today', 'now', 'tomorrow', 'yesterday'])

const FUNCTION_DETAILS: Readonly<Record<string, string>> = Object.freeze({
  input: 'Editable value, e.g. input(85 EUR)',
  slider: 'slider(min, max, initial, optional step)',
  pmt: 'Monthly payment from annual rate, years and principal',
  compoundInterest: 'Final balance from principal, annual rate, years and optional periods per year',
  simpleInterest: 'Principal plus simple interest over a number of years',
  presentValue: 'Discount a future amount by annual rate and years',
  workdays: 'Weekdays inclusive, optional list of holidays',
  map: 'Transform a list with x => x * 2 or remap a numeric interval',
  filter: 'Keep matching items, e.g. filter([1..5], x => x > 2)',
  sequence: 'Inclusive values from start to end with optional step',
  percentChange: 'Relative change from old value to new value',
  linearRegression: 'Slope, intercept and R² from two numeric lists',
  bar: 'Bar chart of a list or object',
  pie: 'Pie chart of a list or object',
  line: 'Line chart of a list or object',
  sqrt: 'Square root',
  cbrt: 'Cube root',
  root: 'Nth root',
  square: 'Square a value',
  cube: 'Cube a value',
  inv: 'Reciprocal',
  round: 'Round to an optional precision',
  floor: 'Round down',
  ceil: 'Round up',
  trunc: 'Remove the fractional part',
  abs: 'Absolute value',
  sign: 'Sign of a value',
  min: 'Smallest argument',
  max: 'Largest argument',
  clamp: 'Limit a value to a range',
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
  arcsin: 'Inverse sine',
  arccos: 'Inverse cosine',
  arctan: 'Inverse tangent',
  atan2: 'Angle from Cartesian coordinates',
  sec: 'Secant',
  csc: 'Cosecant',
  cot: 'Cotangent',
  asec: 'Inverse secant',
  acsc: 'Inverse cosecant',
  acot: 'Inverse cotangent',
  sinh: 'Hyperbolic sine',
  cosh: 'Hyperbolic cosine',
  tanh: 'Hyperbolic tangent',
  asinh: 'Inverse hyperbolic sine',
  acosh: 'Inverse hyperbolic cosine',
  atanh: 'Inverse hyperbolic tangent',
  ln: 'Natural logarithm',
  log: 'Logarithm with an optional base',
  log10: 'Base-10 logarithm',
  log2: 'Base-2 logarithm',
  log1p: 'Natural logarithm of one plus a value',
  exp: 'Exponential function',
  expm1: 'Exponential function minus one',
  hypot: 'Euclidean length of two or more values',
  gcd: 'Greatest common divisor',
  lcm: 'Least common multiple',
  mod: 'Remainder after division',
  factorial: 'Factorial',
  comb: 'Number of combinations',
  perm: 'Number of permutations',
  nCr: 'Number of combinations',
  nPr: 'Number of permutations',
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

function humanizeFunctionName(name: string): string {
  return name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/^./, (character) => character.toUpperCase())
}

const STATIC_COMPLETIONS: readonly LanguageCompletion[] = Object.freeze([
  ...BUILTIN_FUNCTION_NAMES.map((name) => ({
    label: name,
    insertText: `${name}()`,
    kind: 'function' as const,
    detail: FUNCTION_DETAILS[name] ?? `${humanizeFunctionName(name)} helper`,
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

    const color = rest.match(/^#(?:[a-f\d]{6}|[a-f\d]{3})(?=[ \t]+to[ \t]+(?:rgb|hsl|hex)\b)/i)
    if (color) {
      tokens.push({ kind: 'number', value: color[0] })
      cursor += color[0].length
      continue
    }
    const comment = rest.match(/^#[^\n]*/)
    if (comment) {
      tokens.push({ kind: 'comment', value: comment[0] })
      cursor += comment[0].length
      continue
    }

    const date = rest.match(
      /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)?(?![\d:])/,
    )
    if (date) {
      tokens.push({ kind: 'date', value: date[0] })
      cursor += date[0].length
      continue
    }

    const basedNumber = readBasedNumberLiteral(rest)
    if (basedNumber) {
      tokens.push({ kind: 'number', value: basedNumber })
      cursor += basedNumber.length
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
    if (character === '%') {
      const previous = [...tokens].reverse().find((token) => token.kind !== 'whitespace')
      const following = rest.slice(1).match(/^\s*([^\s]?)/)?.[1] ?? ''
      const followsValue = Boolean(
        previous &&
        (
          ['number', 'identifier', 'unit', 'constant', 'date'].includes(previous.kind) ||
          [')', ']', '!'].includes(previous.value)
        ),
      )
      const startsRightOperand = Boolean(following && /[\p{L}\p{N}_.([]/u.test(following))
      if (followsValue && (!startsRightOperand || /^%\s*of\b/i.test(rest))) {
        tokens.push({ kind: 'unit', value: character })
        cursor += 1
        continue
      }
    }
    tokens.push({
      kind: '+-*/^%!=(),.[]{}×÷<>'.includes(character) ? 'operator' : 'text',
      value: character,
    })
    cursor += 1
  }

  return tokens
}
