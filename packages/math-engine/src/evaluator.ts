import {
  addDimensions,
  createDimension,
  DEFAULT_CURRENCY_RATES_PER_USD,
  DIMENSIONLESS,
  dimensionsEqual,
  getUnit,
  isCurrencyCode,
  isDimensionless,
  quantityFromUnit,
  scaleDimension,
  subtractDimensions,
} from './units.ts'
import type {
  CurrencyValue,
  DateValue,
  Dimension,
  DisplayUnit,
  Expression,
  QuantityValue,
  RuntimeValue,
} from './types.ts'

export interface EvaluatorOptions {
  currencyRates?: Readonly<Record<string, number>>
  now?: () => Date
}

export interface EvaluationContext {
  resolve(name: string): RuntimeValue | undefined
  call(name: string, args: RuntimeValue[]): RuntimeValue | undefined
  previous(): RuntimeValue | undefined
}

export class EvaluationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EvaluationError'
  }
}

const CONSTANTS: Readonly<Record<string, number>> = Object.freeze({
  pi: Math.PI,
  'π': Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  'τ': Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
  infinity: Number.POSITIVE_INFINITY,
})

export const BUILTIN_FUNCTION_NAMES: readonly string[] = Object.freeze([
  'sqrt',
  'round',
  'floor',
  'ceil',
  'abs',
  'min',
  'max',
  'sum',
  'avg',
  'mean',
  'count',
  'first',
  'last',
  'values',
  'pow',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'ln',
  'log',
  'exp',
  'area',
  'squareArea',
  'triangleArea',
  'circleArea',
  'perimeter',
  'circumference',
  'volume',
  'sphereVolume',
  'cylinderVolume',
])

export const CONSTANT_NAMES: readonly string[] = Object.freeze(Object.keys(CONSTANTS))

const BUILTIN_NAMES = new Set(BUILTIN_FUNCTION_NAMES.map((name) => name.toLowerCase()))

function quantity(
  value: number,
  dimension: Dimension = { ...DIMENSIONLESS },
  displayUnit?: DisplayUnit,
): QuantityValue {
  if (!Number.isFinite(value) && !Number.isNaN(value)) {
    return { kind: 'quantity', value, dimension, displayUnit }
  }
  if (Number.isNaN(value)) throw new EvaluationError('The result is not a number')
  return { kind: 'quantity', value, dimension, displayUnit }
}

function applyUnit(value: number, unit: QuantityValue): QuantityValue {
  const display = unit.displayUnit
  if (!display) throw new EvaluationError('Expected a unit')
  return quantity(
    value * display.factor + (display.offset ?? 0),
    { ...unit.dimension },
    { ...display },
  )
}

function scalar(value: number): QuantityValue {
  return quantity(value)
}

function expectQuantity(value: RuntimeValue, message = 'Expected a number'): QuantityValue {
  if (value.kind !== 'quantity') throw new EvaluationError(message)
  return value
}

function expectScalar(value: RuntimeValue, message = 'Expected a unitless number'): number {
  const numeric = expectQuantity(value, message)
  if (!isDimensionless(numeric.dimension)) throw new EvaluationError(message)
  return numeric.value
}

function ensureCompatible(left: QuantityValue, right: QuantityValue): void {
  if (!dimensionsEqual(left.dimension, right.dimension)) {
    throw new EvaluationError('Incompatible dimensions')
  }
}

function displayForProduct(
  left: QuantityValue,
  right: QuantityValue,
  operator: '*' | '/',
  resultDimension: Dimension,
): DisplayUnit | undefined {
  if (isDimensionless(resultDimension)) return undefined

  const leftDisplay = left.displayUnit
  const rightDisplay = right.displayUnit

  if (operator === '*') {
    if (!leftDisplay && isDimensionless(left.dimension)) return rightDisplay
    if (!rightDisplay && isDimensionless(right.dimension)) return leftDisplay
    if (!leftDisplay || !rightDisplay) return undefined
    return {
      symbol: `${leftDisplay.symbol}·${rightDisplay.symbol}`,
      factor: leftDisplay.factor * rightDisplay.factor,
    }
  }

  if (!rightDisplay && isDimensionless(right.dimension)) return leftDisplay
  if (!leftDisplay && !rightDisplay) return undefined
  return {
    symbol: leftDisplay ? `${leftDisplay.symbol}/${rightDisplay?.symbol ?? '1'}` : `1/${rightDisplay?.symbol}`,
    factor: (leftDisplay?.factor ?? 1) / (rightDisplay?.factor ?? 1),
  }
}

function currencyAsQuantity(
  value: CurrencyValue,
  rates: Readonly<Record<string, number>>,
): QuantityValue {
  const rate = rates[value.currency]
  if (!rate) throw new EvaluationError(`No exchange rate is available for ${value.currency}`)
  return quantity(value.amount / rate, createDimension({ currency: 1 }), {
    symbol: value.currency,
    factor: 1 / rate,
  })
}

function convertCurrency(
  value: CurrencyValue,
  target: string,
  rates: Readonly<Record<string, number>>,
): CurrencyValue {
  const sourceRate = rates[value.currency]
  const targetRate = rates[target]
  if (!sourceRate || !targetRate) {
    throw new EvaluationError(`No exchange rate is available for ${!sourceRate ? value.currency : target}`)
  }
  return { kind: 'currency', amount: (value.amount / sourceRate) * targetRate, currency: target }
}

function parseDate(source: string): DateValue {
  const [yearText, monthText, dayText] = source.split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new EvaluationError(`Invalid date: ${source}`)
  }
  date.setHours(0, 0, 0, 0)
  return { kind: 'date', timestamp: date.getTime() }
}

function addDuration(dateValue: DateValue, duration: QuantityValue, direction: 1 | -1): DateValue {
  if (!dimensionsEqual(duration.dimension, createDimension({ time: 1 }))) {
    throw new EvaluationError('Only a duration can be added to a date')
  }

  const date = new Date(dateValue.timestamp)
  const display = duration.displayUnit
  const amount = display ? duration.value / display.factor : undefined
  if (display?.symbol === 'month' && amount !== undefined && Number.isInteger(amount)) {
    date.setMonth(date.getMonth() + direction * amount)
  } else if (display?.symbol === 'year' && amount !== undefined && Number.isInteger(amount)) {
    date.setFullYear(date.getFullYear() + direction * amount)
  } else {
    date.setTime(date.getTime() + direction * duration.value * 1_000)
  }
  return { kind: 'date', timestamp: date.getTime() }
}

function mapCollectionBinary(
  left: RuntimeValue,
  right: RuntimeValue,
  operation: (left: RuntimeValue, right: RuntimeValue) => RuntimeValue,
): RuntimeValue | undefined {
  if (left.kind === 'list' && right.kind === 'list') {
    if (left.items.length !== right.items.length) {
      throw new EvaluationError('Lists must have the same length')
    }
    return {
      kind: 'list',
      items: left.items.map((item, index) => operation(item, right.items[index]!)),
    }
  }
  if (left.kind === 'list') {
    return { kind: 'list', items: left.items.map((item) => operation(item, right)) }
  }
  if (right.kind === 'list') {
    return { kind: 'list', items: right.items.map((item) => operation(left, item)) }
  }

  if (left.kind === 'object' && right.kind === 'object') {
    const leftKeys = Object.keys(left.entries)
    const rightKeys = Object.keys(right.entries)
    if (leftKeys.length !== rightKeys.length || leftKeys.some((key) => !(key in right.entries))) {
      throw new EvaluationError('Objects must have matching properties')
    }
    return {
      kind: 'object',
      entries: Object.fromEntries(
        leftKeys.map((key) => [key, operation(left.entries[key]!, right.entries[key]!)]),
      ),
    }
  }
  if (left.kind === 'object') {
    return {
      kind: 'object',
      entries: Object.fromEntries(
        Object.entries(left.entries).map(([key, value]) => [key, operation(value, right)]),
      ),
    }
  }
  if (right.kind === 'object') {
    return {
      kind: 'object',
      entries: Object.fromEntries(
        Object.entries(right.entries).map(([key, value]) => [key, operation(left, value)]),
      ),
    }
  }
  return undefined
}

function mapCollectionUnary(
  value: RuntimeValue,
  operation: (item: RuntimeValue) => RuntimeValue,
): RuntimeValue | undefined {
  if (value.kind === 'list') {
    return { kind: 'list', items: value.items.map(operation) }
  }
  if (value.kind === 'object') {
    return {
      kind: 'object',
      entries: Object.fromEntries(
        Object.entries(value.entries).map(([key, item]) => [key, operation(item)]),
      ),
    }
  }
  return undefined
}

function negate(value: RuntimeValue): RuntimeValue {
  const mapped = mapCollectionUnary(value, negate)
  if (mapped) return mapped
  if (value.kind === 'quantity') return { ...value, value: -value.value }
  if (value.kind === 'currency') return { ...value, amount: -value.amount }
  throw new EvaluationError('This value cannot be negated')
}

function add(
  left: RuntimeValue,
  right: RuntimeValue,
  rates: Readonly<Record<string, number>>,
): RuntimeValue {
  const mapped = mapCollectionBinary(left, right, (leftItem, rightItem) =>
    add(leftItem, rightItem, rates),
  )
  if (mapped) return mapped
  if (left.kind === 'date' && right.kind === 'quantity') return addDuration(left, right, 1)
  if (right.kind === 'date' && left.kind === 'quantity') return addDuration(right, left, 1)

  if (left.kind === 'currency' && right.kind === 'currency') {
    const converted = convertCurrency(right, left.currency, rates)
    return { ...left, amount: left.amount + converted.amount }
  }
  if (left.kind === 'currency' && right.kind === 'quantity') {
    return { ...left, amount: left.amount + expectScalar(right) }
  }
  if (right.kind === 'currency' && left.kind === 'quantity') {
    return { ...right, amount: expectScalar(left) + right.amount }
  }

  if (left.kind === 'quantity' && right.kind === 'quantity') {
    ensureCompatible(left, right)
    return quantity(left.value + right.value, { ...left.dimension }, left.displayUnit ?? right.displayUnit)
  }
  throw new EvaluationError('These values cannot be added')
}

function subtract(
  left: RuntimeValue,
  right: RuntimeValue,
  rates: Readonly<Record<string, number>>,
): RuntimeValue {
  const mapped = mapCollectionBinary(left, right, (leftItem, rightItem) =>
    subtract(leftItem, rightItem, rates),
  )
  if (mapped) return mapped
  if (left.kind === 'date' && right.kind === 'quantity') return addDuration(left, right, -1)
  if (left.kind === 'date' && right.kind === 'date') {
    const day = getUnit('day')!
    return quantity((left.timestamp - right.timestamp) / 1_000, createDimension({ time: 1 }), {
      symbol: day.symbol,
      factor: day.factor,
    })
  }
  if (left.kind === 'currency' && right.kind === 'currency') {
    const converted = convertCurrency(right, left.currency, rates)
    return { ...left, amount: left.amount - converted.amount }
  }
  if (left.kind === 'currency' && right.kind === 'quantity') {
    return { ...left, amount: left.amount - expectScalar(right) }
  }
  if (right.kind === 'currency' && left.kind === 'quantity') {
    return { ...right, amount: expectScalar(left) - right.amount }
  }
  if (left.kind === 'quantity' && right.kind === 'quantity') {
    ensureCompatible(left, right)
    return quantity(left.value - right.value, { ...left.dimension }, left.displayUnit ?? right.displayUnit)
  }
  throw new EvaluationError('These values cannot be subtracted')
}

function multiply(
  left: RuntimeValue,
  right: RuntimeValue,
  rates: Readonly<Record<string, number>>,
): RuntimeValue {
  const mapped = mapCollectionBinary(left, right, (leftItem, rightItem) =>
    multiply(leftItem, rightItem, rates),
  )
  if (mapped) return mapped
  if (left.kind === 'currency' && right.kind === 'quantity') {
    if (isDimensionless(right.dimension)) return { ...left, amount: left.amount * right.value }
    return multiply(currencyAsQuantity(left, rates), right, rates)
  }
  if (right.kind === 'currency' && left.kind === 'quantity') {
    if (isDimensionless(left.dimension)) return { ...right, amount: right.amount * left.value }
    return multiply(left, currencyAsQuantity(right, rates), rates)
  }
  if (left.kind === 'quantity' && right.kind === 'quantity') {
    if (right.isUnitLiteral && isDimensionless(left.dimension)) return applyUnit(left.value, right)
    if (left.isUnitLiteral && isDimensionless(right.dimension)) return applyUnit(right.value, left)
    const dimension = addDimensions(left.dimension, right.dimension)
    return quantity(
      left.value * right.value,
      dimension,
      displayForProduct(left, right, '*', dimension),
    )
  }
  throw new EvaluationError('These values cannot be multiplied')
}

function divide(
  left: RuntimeValue,
  right: RuntimeValue,
  rates: Readonly<Record<string, number>>,
): RuntimeValue {
  const mapped = mapCollectionBinary(left, right, (leftItem, rightItem) =>
    divide(leftItem, rightItem, rates),
  )
  if (mapped) return mapped
  const divisor = right.kind === 'currency' ? right.amount : right.kind === 'quantity' ? right.value : 0
  if (divisor === 0) throw new EvaluationError('Division by zero')

  if (left.kind === 'currency' && right.kind === 'quantity') {
    if (isDimensionless(right.dimension)) return { ...left, amount: left.amount / right.value }
    return divide(currencyAsQuantity(left, rates), right, rates)
  }
  if (left.kind === 'currency' && right.kind === 'currency') {
    const converted = convertCurrency(right, left.currency, rates)
    return scalar(left.amount / converted.amount)
  }
  if (left.kind === 'quantity' && right.kind === 'quantity') {
    const dimension = subtractDimensions(left.dimension, right.dimension)
    return quantity(
      left.value / right.value,
      dimension,
      displayForProduct(left, right, '/', dimension),
    )
  }
  if (left.kind === 'quantity' && right.kind === 'currency') {
    return divide(left, currencyAsQuantity(right, rates), rates)
  }
  throw new EvaluationError('These values cannot be divided')
}

function modulo(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const mapped = mapCollectionBinary(left, right, modulo)
  if (mapped) return mapped
  const leftNumber = expectQuantity(left)
  const rightNumber = expectQuantity(right)
  ensureCompatible(leftNumber, rightNumber)
  if (rightNumber.value === 0) throw new EvaluationError('Division by zero')
  return quantity(leftNumber.value % rightNumber.value, { ...leftNumber.dimension }, leftNumber.displayUnit)
}

function power(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const mapped = mapCollectionBinary(left, right, power)
  if (mapped) return mapped
  const base = expectQuantity(left)
  const exponent = expectScalar(right, 'The exponent must be a unitless number')
  if (!isDimensionless(base.dimension) && !Number.isInteger(exponent)) {
    throw new EvaluationError('A dimensional value requires an integer exponent')
  }
  const dimension = scaleDimension(base.dimension, exponent)
  const displayUnit =
    base.displayUnit && !isDimensionless(dimension)
      ? {
          symbol: exponent === 1 ? base.displayUnit.symbol : `${base.displayUnit.symbol}^${exponent}`,
          factor: base.displayUnit.factor ** exponent,
        }
      : undefined
  return quantity(base.value ** exponent, dimension, displayUnit)
}

function factorial(value: RuntimeValue): RuntimeValue {
  const mapped = mapCollectionUnary(value, factorial)
  if (mapped) return mapped
  const numeric = expectScalar(value, 'Factorial requires a unitless integer')
  if (!Number.isInteger(numeric) || numeric < 0 || numeric > 170) {
    throw new EvaluationError('Factorial requires an integer from 0 to 170')
  }
  let result = 1
  for (let current = 2; current <= numeric; current += 1) result *= current
  return scalar(result)
}

function roundQuantity(value: QuantityValue, operation: (value: number) => number): QuantityValue {
  const factor = value.displayUnit?.factor ?? 1
  const offset = value.displayUnit?.offset ?? 0
  return quantity(
    operation((value.value - offset) / factor) * factor + offset,
    { ...value.dimension },
    value.displayUnit,
  )
}

function assertArgumentCount(name: string, args: RuntimeValue[], minimum: number, maximum = minimum): void {
  if (args.length < minimum || args.length > maximum) {
    const expectation = minimum === maximum ? `${minimum}` : `${minimum} to ${maximum}`
    throw new EvaluationError(`${name} expects ${expectation} argument${maximum === 1 ? '' : 's'}`)
  }
}

function collectionItems(value: RuntimeValue): RuntimeValue[] | undefined {
  if (value.kind === 'list') return value.items
  if (value.kind === 'object') return Object.values(value.entries)
  return undefined
}

function expandCollectionArgument(args: RuntimeValue[]): RuntimeValue[] {
  if (args.length !== 1) return args
  return collectionItems(args[0]!) ?? args
}

function compareValues(
  left: RuntimeValue,
  right: RuntimeValue,
  rates: Readonly<Record<string, number>>,
): number {
  if (left.kind === 'quantity' && right.kind === 'quantity') {
    ensureCompatible(left, right)
    return left.value - right.value
  }
  if (left.kind === 'currency' && right.kind === 'currency') {
    return left.amount - convertCurrency(right, left.currency, rates).amount
  }
  if (left.kind === 'date' && right.kind === 'date') return left.timestamp - right.timestamp
  throw new EvaluationError('Values cannot be compared')
}

function callBuiltin(
  name: string,
  args: RuntimeValue[],
  rates: Readonly<Record<string, number>>,
): RuntimeValue | undefined {
  const normalized = name.toLowerCase()
  if (!BUILTIN_NAMES.has(normalized)) return undefined

  if (['count', 'first', 'last', 'values'].includes(normalized)) {
    assertArgumentCount(name, args, 1)
    const items = collectionItems(args[0]!)
    if (!items) throw new EvaluationError(`${name} expects a list or object`)
    if (normalized === 'count') return scalar(items.length)
    if (normalized === 'values') return { kind: 'list', items: [...items] }
    if (items.length === 0) throw new EvaluationError(`${name} cannot read an empty collection`)
    return normalized === 'first' ? items[0]! : items[items.length - 1]!
  }

  if (['min', 'max', 'sum', 'avg', 'mean'].includes(normalized)) {
    const values = expandCollectionArgument(args)
    if (normalized === 'sum' && values.length === 0) return scalar(0)
    if (values.length === 0) throw new EvaluationError(`${name} expects at least one value`)

    if (normalized === 'min' || normalized === 'max') {
      return values.slice(1).reduce((selected, candidate) => {
        const comparison = compareValues(candidate, selected, rates)
        return normalized === 'min'
          ? comparison < 0
            ? candidate
            : selected
          : comparison > 0
            ? candidate
            : selected
      }, values[0]!)
    }

    const total = values.slice(1).reduce(
      (result, value) => add(result, value, rates),
      values[0]!,
    )
    return normalized === 'sum' ? total : divide(total, scalar(values.length), rates)
  }

  if (
    [
      'area',
      'squarearea',
      'trianglearea',
      'circlearea',
      'perimeter',
      'circumference',
      'volume',
      'spherevolume',
      'cylindervolume',
    ].includes(normalized)
  ) {
    const times = (left: RuntimeValue, right: RuntimeValue) => multiply(left, right, rates)
    const dividedBy = (value: RuntimeValue, divisor: number) => divide(value, scalar(divisor), rates)

    if (normalized === 'area') {
      assertArgumentCount(name, args, 2)
      return times(args[0]!, args[1]!)
    }
    if (normalized === 'squarearea') {
      assertArgumentCount(name, args, 1)
      return power(args[0]!, scalar(2))
    }
    if (normalized === 'trianglearea') {
      assertArgumentCount(name, args, 2)
      return dividedBy(times(args[0]!, args[1]!), 2)
    }
    if (normalized === 'circlearea') {
      assertArgumentCount(name, args, 1)
      return times(power(args[0]!, scalar(2)), scalar(Math.PI))
    }
    if (normalized === 'perimeter') {
      assertArgumentCount(name, args, 2)
      return times(add(args[0]!, args[1]!, rates), scalar(2))
    }
    if (normalized === 'circumference') {
      assertArgumentCount(name, args, 1)
      return times(args[0]!, scalar(Math.PI * 2))
    }
    if (normalized === 'volume') {
      assertArgumentCount(name, args, 3)
      return times(times(args[0]!, args[1]!), args[2]!)
    }
    if (normalized === 'spherevolume') {
      assertArgumentCount(name, args, 1)
      return times(power(args[0]!, scalar(3)), scalar((4 * Math.PI) / 3))
    }
    assertArgumentCount(name, args, 2)
    return times(times(power(args[0]!, scalar(2)), scalar(Math.PI)), args[1]!)
  }

  if (normalized === 'round') {
    assertArgumentCount(name, args, 1, 2)
    const mapped = mapCollectionUnary(args[0]!, (item) =>
      callBuiltin(name, [item, ...args.slice(1)], rates)!,
    )
    if (mapped) return mapped
    const value = expectQuantity(args[0]!)
    const precision = args[1] ? expectScalar(args[1], 'Precision must be unitless') : 0
    if (!Number.isInteger(precision) || Math.abs(precision) > 15) {
      throw new EvaluationError('Precision must be an integer from -15 to 15')
    }
    const multiplier = 10 ** precision
    return roundQuantity(value, (number) => Math.round(number * multiplier) / multiplier)
  }

  if (normalized === 'floor' || normalized === 'ceil' || normalized === 'abs') {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    const value = expectQuantity(args[0]!)
    if (normalized === 'abs') return { ...value, value: Math.abs(value.value) }
    return roundQuantity(value, normalized === 'floor' ? Math.floor : Math.ceil)
  }

  if (normalized === 'sqrt') {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    const value = expectQuantity(args[0]!)
    if (value.value < 0) throw new EvaluationError('sqrt is undefined for negative real numbers')
    const exponents = Object.values(value.dimension)
    if (exponents.some((exponent) => exponent % 2 !== 0)) {
      throw new EvaluationError('sqrt requires even unit exponents')
    }
    return quantity(Math.sqrt(value.value), scaleDimension(value.dimension, 0.5))
  }

  if (normalized === 'pow') {
    assertArgumentCount(name, args, 2)
    return power(args[0]!, args[1]!)
  }

  const unaryMath: Partial<Record<string, (value: number) => number>> = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    ln: Math.log,
    exp: Math.exp,
  }
  if (unaryMath[normalized]) {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    const input = expectQuantity(args[0]!)
    const isForwardTrig = ['sin', 'cos', 'tan'].includes(normalized)
    const numeric = isForwardTrig && dimensionsEqual(input.dimension, createDimension({ angle: 1 }))
      ? input.value
      : expectScalar(input)
    const result = unaryMath[normalized]!(numeric)
    return ['asin', 'acos', 'atan'].includes(normalized)
      ? quantity(result, createDimension({ angle: 1 }), { symbol: 'rad', factor: 1 })
      : scalar(result)
  }

  if (normalized === 'log') {
    assertArgumentCount(name, args, 1, 2)
    const value = expectScalar(args[0]!)
    const base = args[1] ? expectScalar(args[1]) : 10
    return scalar(Math.log(value) / Math.log(base))
  }

  return undefined
}

function targetContext(): EvaluationContext {
  return {
    resolve: () => undefined,
    call: () => undefined,
    previous: () => undefined,
  }
}

function convertToTarget(
  value: RuntimeValue,
  target: RuntimeValue,
  rates: Readonly<Record<string, number>>,
): RuntimeValue {
  const mapped = mapCollectionUnary(value, (item) => convertToTarget(item, target, rates))
  if (mapped) return mapped
  if (value.kind === 'quantity' && target.kind === 'quantity') {
    ensureCompatible(value, target)
    if (!target.displayUnit) throw new EvaluationError('The conversion target must be a unit')
    return quantity(value.value, { ...value.dimension }, target.displayUnit)
  }
  if (value.kind === 'currency' && target.kind === 'currency') {
    return convertCurrency(value, target.currency, rates)
  }
  throw new EvaluationError('The value and conversion target are incompatible')
}

export function isBuiltinName(name: string): boolean {
  return BUILTIN_NAMES.has(name.toLowerCase())
}

export function isConstantName(name: string): boolean {
  return Object.hasOwn(CONSTANTS, name.toLowerCase())
}

export function isReservedName(name: string): boolean {
  const normalized = name.toLowerCase()
  return (
    isConstantName(normalized) ||
    BUILTIN_NAMES.has(normalized) ||
    ['today', 'now', 'tomorrow', 'yesterday'].includes(normalized) ||
    Boolean(getUnit(name)) ||
    isCurrencyCode(name)
  )
}

export function evaluateExpression(
  expression: Expression,
  context: EvaluationContext,
  options: EvaluatorOptions = {},
): RuntimeValue {
  const rates = options.currencyRates ?? DEFAULT_CURRENCY_RATES_PER_USD
  const now = options.now ?? (() => new Date())

  switch (expression.type) {
    case 'number':
      return scalar(expression.value)
    case 'date':
      return parseDate(expression.value)
    case 'previous': {
      const value = context.previous()
      if (!value && expression.fallbackToZero) return scalar(0)
      if (!value) throw new EvaluationError('There is no previous result')
      return value
    }
    case 'identifier': {
      const resolved = context.resolve(expression.name)
      if (resolved) return resolved

      const normalized = expression.name.toLowerCase()
      const constant = CONSTANTS[normalized]
      if (constant !== undefined) return scalar(constant)

      if (normalized === 'today' || normalized === 'tomorrow' || normalized === 'yesterday') {
        const date = now()
        date.setHours(0, 0, 0, 0)
        if (normalized === 'tomorrow') date.setDate(date.getDate() + 1)
        if (normalized === 'yesterday') date.setDate(date.getDate() - 1)
        return { kind: 'date', timestamp: date.getTime() }
      }
      if (normalized === 'now') return { kind: 'date', timestamp: now().getTime() }

      const unit = quantityFromUnit(expression.name)
      if (unit) return unit
      if (isCurrencyCode(expression.name)) {
        return { kind: 'currency', amount: 1, currency: expression.name.toUpperCase() }
      }
      throw new EvaluationError(`Unknown name: ${expression.name}`)
    }
    case 'unary': {
      const value = evaluateExpression(expression.argument, context, options)
      return expression.operator === '-' ? negate(value) : value
    }
    case 'factorial':
      return factorial(evaluateExpression(expression.argument, context, options))
    case 'list':
      return {
        kind: 'list',
        items: expression.items.map((item) => evaluateExpression(item, context, options)),
      }
    case 'member': {
      const object = evaluateExpression(expression.object, context, options)
      if (object.kind !== 'object') throw new EvaluationError('Property access requires an object')
      const value = object.entries[expression.property]
      if (!value) throw new EvaluationError(`Unknown property: ${expression.property}`)
      return value
    }
    case 'binary': {
      const left = evaluateExpression(expression.left, context, options)
      const right = evaluateExpression(expression.right, context, options)
      switch (expression.operator) {
        case '+':
          return add(left, right, rates)
        case '-':
          return subtract(left, right, rates)
        case '*':
          return multiply(left, right, rates)
        case '/':
          return divide(left, right, rates)
        case '%':
          return modulo(left, right)
        case '^':
          return power(left, right)
      }
    }
    case 'call': {
      const args = expression.arguments.map((argument) => evaluateExpression(argument, context, options))
      const builtin = callBuiltin(expression.name, args, rates)
      if (builtin) return builtin
      const result = context.call(expression.name, args)
      if (!result) throw new EvaluationError(`Unknown function: ${expression.name}`)
      return result
    }
    case 'conversion': {
      const value = evaluateExpression(expression.value, context, options)
      const target = evaluateExpression(expression.target, targetContext(), options)
      return convertToTarget(value, target, rates)
    }
  }
}
