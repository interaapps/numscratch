import { calendarDay, convertClock, shiftCalendar, workdays } from './calendar.ts'
import { financeFactor, regression } from './calculations.ts'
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
  FractionValue,
  QuantityValue,
  RuntimeValue,
} from './types.ts'

export interface EvaluatorOptions {
  currencyRates?: Readonly<Record<string, number>>
  now?: () => Date
  dateTimePrecision?: 'second' | 'millisecond'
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
  sqrt2: Math.SQRT2,
  sqrt1_2: Math.SQRT1_2,
  ln2: Math.LN2,
  ln10: Math.LN10,
  log2e: Math.LOG2E,
  log10e: Math.LOG10E,
  infinity: Number.POSITIVE_INFINITY,
})

export const BUILTIN_FUNCTION_NAMES: readonly string[] = Object.freeze([
  'input', 'slider', 'pie', 'bar', 'line',
  'percentOf', 'asPercent', 'percentChange',
  'simpleInterest', 'compoundInterest', 'presentValue', 'pmt',
  'workdays', 'filter', 'sequence', 'rgb', 'linearRegression',
  'sqrt',
  'cbrt',
  'root',
  'square',
  'cube',
  'inv',
  'round',
  'floor',
  'ceil',
  'trunc',
  'abs',
  'sign',
  'min',
  'max',
  'clamp',
  'sum',
  'avg',
  'mean',
  'count',
  'first',
  'last',
  'values',
  'pow',
  'pow2',
  'pow10',
  'exp2',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'arcsin',
  'arccos',
  'arctan',
  'atan2',
  'sec',
  'csc',
  'cot',
  'asec',
  'acsc',
  'acot',
  'sinc',
  'versin',
  'coversin',
  'haversin',
  'exsec',
  'excsc',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'ln',
  'log',
  'log10',
  'log2',
  'log1p',
  'logBase',
  'ilogb',
  'exp',
  'expm1',
  'hypot',
  'gcd',
  'lcm',
  'mod',
  'modPositive',
  'factorial',
  'comb',
  'perm',
  'nCr',
  'nPr',
  'isPrime',
  'nextPrime',
  'prevPrime',
  'primeFactors',
  'factorize',
  'divisors',
  'numDivisors',
  'sumDivisors',
  'totient',
  'mobius',
  'isEven',
  'isOdd',
  'isMultiple',
  'random',
  'randomInt',
  'randomFloat',
  'choice',
  'shuffle',
  'sample',
  'median',
  'mode',
  'variance',
  'sampleVariance',
  'stddev',
  'sampleStddev',
  'range',
  'quartile',
  'iqr',
  'percentile',
  'quantile',
  'zscore',
  'covariance',
  'correlation',
  'geometricMean',
  'harmonicMean',
  'weightedMean',
  'rms',
  'mad',
  'fraction',
  'simplifyFraction',
  'numerator',
  'denominator',
  'mixedFraction',
  'decimalToFraction',
  'real',
  'imag',
  'conj',
  'arg',
  'polar',
  'rect',
  'complexAbs',
  'evaluatePolynomial',
  'derivative',
  'integral',
  'quadratic',
  'cubic',
  'solve',
  'roots',
  'diff',
  'integrate',
  'limit',
  'newton',
  'bisect',
  'secant',
  'interpolate',
  'lerp',
  'inverseLerp',
  'map',
  'smoothstep',
  'area',
  'squareArea',
  'triangleArea',
  'circleArea',
  'perimeter',
  'circumference',
  'volume',
  'sphereVolume',
  'cylinderVolume',
  'rectangleArea',
  'ellipseArea',
  'trapezoidArea',
  'sectorArea',
  'polygonArea',
  'cubeVolume',
  'cuboidVolume',
  'coneVolume',
  'pyramidVolume',
  'prismVolume',
  'distance2D',
  'distance3D',
  'midpoint',
  'cartesianToPolar',
  'polarToCartesian',
  'cartesianToSpherical',
  'sphericalToCartesian',
  'dot',
  'cross',
  'magnitude',
  'normalize',
  'angleBetween',
  'projection',
  'det',
  'transpose',
  'inverseMatrix',
  'trace',
  'rank',
  'identity',
  'multiplyMatrix',
  'addMatrix',
  'subtractMatrix',
  'roundTo',
  'floorTo',
  'ceilTo',
  'significant',
  'precision',
  'equals',
  'approxEquals',
  'compare',
  'between',
  'and',
  'or',
  'xor',
  'not',
  'leftShift',
  'rightShift',
  'unsignedRightShift',
  'bitCount',
  'leadingZeros',
  'trailingZeros',
  'clamp01',
  'wrap',
  'repeat',
  'snap',
  'normalizeAngle',
  'degToRad',
  'radToDeg',
  'gradToRad',
  'radToGrad',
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
  if (value.kind === 'fraction') return value.numerator / value.denominator
  if (value.kind === 'complex' && value.imaginary === 0) return value.real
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
  const match = source.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/,
  )
  if (!match) throw new EvaluationError(`Invalid date: ${source}`)
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, millisecondText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText ?? 0)
  const minute = Number(minuteText ?? 0)
  const second = Number(secondText ?? 0)
  const millisecond = Number((millisecondText ?? '0').padEnd(3, '0'))
  const date = new Date(year, month - 1, day, hour, minute, second, millisecond)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute ||
    date.getSeconds() !== second ||
    date.getMilliseconds() !== millisecond
  ) {
    throw new EvaluationError(`Invalid date: ${source}`)
  }
  const precision = millisecondText
    ? 'millisecond'
    : secondText
      ? 'second'
      : minuteText
        ? 'minute'
        : 'date'
  return { kind: 'date', timestamp: date.getTime(), precision }
}

function addDuration(dateValue: DateValue, duration: QuantityValue, direction: 1 | -1): DateValue {
  if (!dimensionsEqual(duration.dimension, createDimension({ time: 1 }))) {
    throw new EvaluationError('Only a duration can be added to a date')
  }

  const date = new Date(dateValue.timestamp)
  const display = duration.displayUnit
  const amount = display ? duration.value / display.factor : undefined
  if (display && ['day', 'week', 'month', 'year'].includes(display.symbol) && amount !== undefined && Number.isInteger(amount)) {
    shiftCalendar(date, display.symbol, direction * amount)
  } else {
    date.setTime(date.getTime() + direction * duration.value * 1_000)
  }
  const usesSubSecondUnit = display?.symbol === 'ms'
  const isWholeCalendarUnit =
    (display?.symbol === 'month' || display?.symbol === 'year') &&
    amount !== undefined &&
    Number.isInteger(amount)
  const usesSubDayDuration = !isWholeCalendarUnit && duration.value % 86_400 !== 0
  const precision = usesSubSecondUnit
    ? 'millisecond'
    : dateValue.precision === 'date' && usesSubDayDuration
      ? 'second'
      : dateValue.precision
  return { kind: 'date', timestamp: date.getTime(), precision }
}

function isPercent(value: QuantityValue): boolean {
  return isDimensionless(value.dimension) && value.displayUnit?.symbol === '%'
}

function isBareScalar(value: QuantityValue): boolean {
  return isDimensionless(value.dimension) && !value.displayUnit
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
    if (leftKeys.length !== rightKeys.length || leftKeys.some((key) => !Object.hasOwn(right.entries, key))) {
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
  if (value.kind === 'fraction') return { ...value, numerator: -value.numerator }
  if (value.kind === 'complex') return { ...value, real: -value.real, imaginary: -value.imaginary }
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
  if (left.kind === 'complex' || right.kind === 'complex') {
    const result = addComplex(asComplex(left), asComplex(right))
    return complexValue(result.real, result.imaginary)
  }
  if (left.kind === 'fraction' && right.kind === 'fraction') {
    return fractionValue(
      left.numerator * right.denominator + right.numerator * left.denominator,
      left.denominator * right.denominator,
    )
  }
  if (left.kind === 'fraction') return add(scalar(expectScalar(left)), right, rates)
  if (right.kind === 'fraction') return add(left, scalar(expectScalar(right)), rates)
  if (left.kind === 'date' && right.kind === 'quantity') return addDuration(left, right, 1)
  if (right.kind === 'date' && left.kind === 'quantity') return addDuration(right, left, 1)

  if (left.kind === 'currency' && right.kind === 'currency') {
    const converted = convertCurrency(right, left.currency, rates)
    return { ...left, amount: left.amount + converted.amount }
  }
  if (left.kind === 'currency' && right.kind === 'quantity') {
    return { ...left, amount: left.amount + (isPercent(right) ? left.amount * right.value : expectScalar(right)) }
  }
  if (right.kind === 'currency' && left.kind === 'quantity') {
    return { ...right, amount: expectScalar(left) + right.amount }
  }

  if (left.kind === 'quantity' && right.kind === 'quantity') {
    ensureCompatible(left, right)
    if (isPercent(left) && isBareScalar(right)) {
      return quantity(left.value + right.value / 100, { ...left.dimension }, left.displayUnit)
    }
    if (isBareScalar(left) && isPercent(right)) {
      return quantity(left.value / 100 + right.value, { ...right.dimension }, right.displayUnit)
    }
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
  if (left.kind === 'complex' || right.kind === 'complex') {
    const result = subtractComplex(asComplex(left), asComplex(right))
    return complexValue(result.real, result.imaginary)
  }
  if (left.kind === 'fraction' && right.kind === 'fraction') {
    return fractionValue(
      left.numerator * right.denominator - right.numerator * left.denominator,
      left.denominator * right.denominator,
    )
  }
  if (left.kind === 'fraction') return subtract(scalar(expectScalar(left)), right, rates)
  if (right.kind === 'fraction') return subtract(left, scalar(expectScalar(right)), rates)
  if (left.kind === 'date' && right.kind === 'quantity') return addDuration(left, right, -1)
  if (left.kind === 'date' && right.kind === 'date') {
    const day = getUnit('day')!
    const seconds = left.precision === 'date' && right.precision === 'date'
      ? (calendarDay(left.timestamp) - calendarDay(right.timestamp)) * 86_400
      : (left.timestamp - right.timestamp) / 1_000
    return quantity(seconds, createDimension({ time: 1 }), {
      symbol: day.symbol,
      factor: day.factor,
    })
  }
  if (left.kind === 'currency' && right.kind === 'currency') {
    const converted = convertCurrency(right, left.currency, rates)
    return { ...left, amount: left.amount - converted.amount }
  }
  if (left.kind === 'currency' && right.kind === 'quantity') {
    return { ...left, amount: left.amount - (isPercent(right) ? left.amount * right.value : expectScalar(right)) }
  }
  if (right.kind === 'currency' && left.kind === 'quantity') {
    return { ...right, amount: expectScalar(left) - right.amount }
  }
  if (left.kind === 'quantity' && right.kind === 'quantity') {
    ensureCompatible(left, right)
    if (isPercent(left) && isBareScalar(right)) {
      return quantity(left.value - right.value / 100, { ...left.dimension }, left.displayUnit)
    }
    if (isBareScalar(left) && isPercent(right)) {
      return quantity(left.value / 100 - right.value, { ...right.dimension }, right.displayUnit)
    }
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
  if (left.kind === 'complex' || right.kind === 'complex') {
    const result = multiplyComplex(asComplex(left), asComplex(right))
    return complexValue(result.real, result.imaginary)
  }
  if (left.kind === 'fraction' && right.kind === 'fraction') {
    return fractionValue(left.numerator * right.numerator, left.denominator * right.denominator)
  }
  if (left.kind === 'fraction') return multiply(scalar(expectScalar(left)), right, rates)
  if (right.kind === 'fraction') return multiply(left, scalar(expectScalar(right)), rates)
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
  if (left.kind === 'complex' || right.kind === 'complex') {
    const result = divideComplex(asComplex(left), asComplex(right))
    return complexValue(result.real, result.imaginary)
  }
  if (left.kind === 'fraction' && right.kind === 'fraction') {
    return fractionValue(left.numerator * right.denominator, left.denominator * right.numerator)
  }
  if (left.kind === 'fraction') return divide(scalar(expectScalar(left)), right, rates)
  if (right.kind === 'fraction') return divide(left, scalar(expectScalar(right)), rates)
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
  const leftNumber = left.kind === 'fraction' ? scalar(expectScalar(left)) : expectQuantity(left)
  const rightNumber = right.kind === 'fraction' ? scalar(expectScalar(right)) : expectQuantity(right)
  ensureCompatible(leftNumber, rightNumber)
  if (rightNumber.value === 0) throw new EvaluationError('Division by zero')
  return quantity(leftNumber.value % rightNumber.value, { ...leftNumber.dimension }, leftNumber.displayUnit)
}

function power(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const mapped = mapCollectionBinary(left, right, power)
  if (mapped) return mapped
  if (left.kind === 'fraction') {
    const exponent = expectInteger('Fraction exponent', right, Number.MIN_SAFE_INTEGER)
    return exponent >= 0
      ? fractionValue(left.numerator ** exponent, left.denominator ** exponent)
      : fractionValue(left.denominator ** -exponent, left.numerator ** -exponent)
  }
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

function transformDisplayedNumber(
  value: RuntimeValue,
  operation: (value: number) => number,
): RuntimeValue {
  if (value.kind === 'quantity') return roundQuantity(value, operation)
  if (value.kind === 'currency') return { ...value, amount: operation(value.amount) }
  if (value.kind === 'fraction') return scalar(operation(value.numerator / value.denominator))
  throw new EvaluationError('Expected a number')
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
  if (
    (left.kind === 'fraction' || left.kind === 'complex') ||
    (right.kind === 'fraction' || right.kind === 'complex')
  ) {
    return expectScalar(left) - expectScalar(right)
  }
  throw new EvaluationError('Values cannot be compared')
}

function expectInteger(
  name: string,
  value: RuntimeValue,
  minimum: number,
  maximum = Number.MAX_SAFE_INTEGER,
): number {
  const numeric = expectScalar(value, `${name} must be a unitless integer`)
  if (!Number.isSafeInteger(numeric) || numeric < minimum || numeric > maximum) {
    throw new EvaluationError(`${name} must be an integer from ${minimum} to ${maximum}`)
  }
  return numeric
}

function angle(value: number): QuantityValue {
  return quantity(value, createDimension({ angle: 1 }), { symbol: 'rad', factor: 1 })
}

function expectRadians(value: RuntimeValue): number {
  if (value.kind === 'quantity' && dimensionsEqual(value.dimension, createDimension({ angle: 1 }))) {
    return value.value
  }
  return expectScalar(value, 'Expected an angle or unitless radians')
}

function rootQuantity(value: QuantityValue, degree: number, name: string): QuantityValue {
  if (value.value < 0 && degree % 2 === 0) {
    throw new EvaluationError(`${name} is undefined for negative real numbers`)
  }
  if (Object.values(value.dimension).some((exponent) => exponent % degree !== 0)) {
    throw new EvaluationError(`${name} requires unit exponents divisible by ${degree}`)
  }
  const magnitude = Math.abs(value.value) ** (1 / degree)
  const suffix = `^${degree}`
  const displayUnit = value.displayUnit?.symbol.endsWith(suffix)
    ? {
        symbol: value.displayUnit.symbol.slice(0, -suffix.length),
        factor: value.displayUnit.factor ** (1 / degree),
      }
    : undefined
  return quantity(
    value.value < 0 ? -magnitude : magnitude,
    scaleDimension(value.dimension, 1 / degree),
    displayUnit,
  )
}

function combinationCount(total: number, selected: number): number {
  const count = Math.min(selected, total - selected)
  let result = 1
  for (let index = 1; index <= count; index += 1) {
    result = (result * (total - count + index)) / index
  }
  return result
}

function booleanValue(value: boolean): QuantityValue {
  return scalar(value ? 1 : 0)
}

function expectList(value: RuntimeValue, message = 'Expected a list'): RuntimeValue[] {
  if (value.kind !== 'list') throw new EvaluationError(message)
  return value.items
}

function expectNumericList(value: RuntimeValue, message = 'Expected a numeric list'): number[] {
  return expectList(value, message).map((item) => expectScalar(item, message))
}

function numericList(values: readonly number[]): RuntimeValue {
  return { kind: 'list', items: values.map(scalar) }
}

function positiveModulo(value: number, divisor: number): number {
  if (divisor === 0) throw new EvaluationError('Division by zero')
  const modulus = Math.abs(divisor)
  return ((value % modulus) + modulus) % modulus
}

function isPrimeNumber(value: number): boolean {
  if (!Number.isSafeInteger(value) || value < 2) return false
  if (value === 2 || value === 3) return true
  if (value % 2 === 0 || value % 3 === 0) return false
  for (let divisor = 5; divisor * divisor <= value; divisor += 6) {
    if (value % divisor === 0 || value % (divisor + 2) === 0) return false
  }
  return true
}

function primeFactorsOf(value: number): number[] {
  let remaining = Math.abs(value)
  const factors: number[] = []
  for (let divisor = 2; divisor * divisor <= remaining; divisor += divisor === 2 ? 1 : 2) {
    while (remaining % divisor === 0) {
      factors.push(divisor)
      remaining /= divisor
    }
  }
  if (remaining > 1) factors.push(remaining)
  return factors
}

function divisorsOf(value: number): number[] {
  const lower: number[] = []
  const upper: number[] = []
  for (let divisor = 1; divisor * divisor <= value; divisor += 1) {
    if (value % divisor !== 0) continue
    lower.push(divisor)
    if (divisor * divisor !== value) upper.unshift(value / divisor)
  }
  return [...lower, ...upper]
}

function quantileOf(sorted: readonly number[], probability: number): number {
  if (probability < 0 || probability > 1) {
    throw new EvaluationError('Quantile must be between 0 and 1')
  }
  if (sorted.length === 1) return sorted[0]!
  const position = (sorted.length - 1) * probability
  const lower = Math.floor(position)
  const fraction = position - lower
  return sorted[lower]! + ((sorted[lower + 1] ?? sorted[lower]!) - sorted[lower]!) * fraction
}

function meanOf(values: readonly number[]): number {
  if (values.length === 0) throw new EvaluationError('Expected a non-empty list')
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function varianceOf(values: readonly number[], sample: boolean): number {
  if (values.length < (sample ? 2 : 1)) {
    throw new EvaluationError(sample ? 'Sample variance requires at least 2 values' : 'Expected a non-empty list')
  }
  const mean = meanOf(values)
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - (sample ? 1 : 0))
}

function gcdInteger(left: number, right: number): number {
  let a = Math.abs(left)
  let b = Math.abs(right)
  while (b !== 0) [a, b] = [b, a % b]
  return a
}

function fractionValue(numerator: number, denominator: number): FractionValue {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
    throw new EvaluationError('Fraction parts must be safe integers')
  }
  if (denominator === 0) throw new EvaluationError('Fraction denominator cannot be zero')
  const sign = denominator < 0 ? -1 : 1
  const divisor = gcdInteger(numerator, denominator)
  return {
    kind: 'fraction',
    numerator: sign * numerator / divisor,
    denominator: Math.abs(denominator) / divisor,
  }
}

function approximateFraction(value: number, maximumDenominator = 1_000_000): FractionValue {
  if (!Number.isFinite(value)) throw new EvaluationError('Expected a finite number')
  const sign = value < 0 ? -1 : 1
  let target = Math.abs(value)
  let previousNumerator = 0
  let numerator = 1
  let previousDenominator = 1
  let denominator = 0
  while (true) {
    const integer = Math.floor(target)
    const nextNumerator = integer * numerator + previousNumerator
    const nextDenominator = integer * denominator + previousDenominator
    if (nextDenominator > maximumDenominator) break
    previousNumerator = numerator
    numerator = nextNumerator
    previousDenominator = denominator
    denominator = nextDenominator
    const remainder = target - integer
    if (remainder < Number.EPSILON) break
    target = 1 / remainder
  }
  return fractionValue(sign * numerator, denominator || 1)
}

function asComplex(value: RuntimeValue): { real: number; imaginary: number } {
  if (value.kind === 'complex') return value
  return { real: expectScalar(value), imaginary: 0 }
}

function complexValue(real: number, imaginary: number): RuntimeValue {
  if (!Number.isFinite(real) || !Number.isFinite(imaginary)) {
    throw new EvaluationError('Complex components must be finite')
  }
  return { kind: 'complex', real, imaginary }
}

function shuffled<T>(values: readonly T[]): T[] {
  const result = [...values]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[result[index], result[other]] = [result[other]!, result[index]!]
  }
  return result
}

function expectMatrix(value: RuntimeValue): number[][] {
  const rows = expectList(value, 'Expected a matrix').map((row) =>
    expectNumericList(row, 'Expected a numeric matrix'),
  )
  if (rows.length === 0 || rows[0]!.length === 0 || rows.some((row) => row.length !== rows[0]!.length)) {
    throw new EvaluationError('Matrix rows must have the same non-zero length')
  }
  return rows
}

function matrixValue(matrix: readonly (readonly number[])[]): RuntimeValue {
  return { kind: 'list', items: matrix.map((row) => numericList(row)) }
}

function determinantOf(matrix: readonly (readonly number[])[]): number {
  if (matrix.length !== matrix[0]!.length) throw new EvaluationError('det expects a square matrix')
  const work = matrix.map((row) => [...row])
  let determinant = 1
  for (let column = 0; column < work.length; column += 1) {
    let pivot = column
    for (let row = column + 1; row < work.length; row += 1) {
      if (Math.abs(work[row]![column]!) > Math.abs(work[pivot]![column]!)) pivot = row
    }
    if (Math.abs(work[pivot]![column]!) < 1e-15) return 0
    if (pivot !== column) {
      ;[work[column], work[pivot]] = [work[pivot]!, work[column]!]
      determinant *= -1
    }
    const pivotValue = work[column]![column]!
    determinant *= pivotValue
    for (let row = column + 1; row < work.length; row += 1) {
      const targetRow = work[row]!
      const factor = targetRow[column]! / pivotValue
      for (let index = column + 1; index < work.length; index += 1) {
        targetRow[index] = targetRow[index]! - factor * work[column]![index]!
      }
    }
  }
  return determinant
}

interface ComplexNumber {
  real: number
  imaginary: number
}

function addComplex(left: ComplexNumber, right: ComplexNumber): ComplexNumber {
  return { real: left.real + right.real, imaginary: left.imaginary + right.imaginary }
}

function subtractComplex(left: ComplexNumber, right: ComplexNumber): ComplexNumber {
  return { real: left.real - right.real, imaginary: left.imaginary - right.imaginary }
}

function multiplyComplex(left: ComplexNumber, right: ComplexNumber): ComplexNumber {
  return {
    real: left.real * right.real - left.imaginary * right.imaginary,
    imaginary: left.real * right.imaginary + left.imaginary * right.real,
  }
}

function divideComplex(left: ComplexNumber, right: ComplexNumber): ComplexNumber {
  const denominator = right.real ** 2 + right.imaginary ** 2
  if (denominator === 0) throw new EvaluationError('Division by zero')
  return {
    real: (left.real * right.real + left.imaginary * right.imaginary) / denominator,
    imaginary: (left.imaginary * right.real - left.real * right.imaginary) / denominator,
  }
}

function evaluateComplexPolynomial(coefficients: readonly number[], value: ComplexNumber): ComplexNumber {
  return coefficients.reduce<ComplexNumber>(
    (result, coefficient) => addComplex(multiplyComplex(result, value), { real: coefficient, imaginary: 0 }),
    { real: 0, imaginary: 0 },
  )
}

function polynomialRoots(coefficients: readonly number[]): ComplexNumber[] {
  const normalized = [...coefficients]
  while (normalized.length > 1 && Math.abs(normalized[0]!) < 1e-15) normalized.shift()
  const degree = normalized.length - 1
  if (degree < 1) throw new EvaluationError('roots expects a polynomial of degree 1 or greater')
  if (degree === 1) return [{ real: -normalized[1]! / normalized[0]!, imaginary: 0 }]
  const leading = normalized[0]!
  const coefficientsByLeading = normalized.map((value) => value / leading)
  const radius = 1 + Math.max(...coefficientsByLeading.slice(1).map(Math.abs))
  const roots = Array.from({ length: degree }, (_, index) => ({
    real: radius * Math.cos((Math.PI * 2 * index) / degree + 0.37),
    imaginary: radius * Math.sin((Math.PI * 2 * index) / degree + 0.37),
  }))
  for (let iteration = 0; iteration < 200; iteration += 1) {
    let largestChange = 0
    const next = roots.map((root, index) => {
      const denominator = roots.reduce<ComplexNumber>((product, other, otherIndex) =>
        otherIndex === index ? product : multiplyComplex(product, subtractComplex(root, other)),
      { real: 1, imaginary: 0 })
      const correction = divideComplex(evaluateComplexPolynomial(coefficientsByLeading, root), denominator)
      largestChange = Math.max(largestChange, Math.hypot(correction.real, correction.imaginary))
      return subtractComplex(root, correction)
    })
    roots.splice(0, roots.length, ...next)
    if (largestChange < 1e-12) break
  }
  return roots
    .map((root) => ({
      real: Math.abs(root.real) < 1e-10 ? 0 : root.real,
      imaginary: Math.abs(root.imaginary) < 1e-10 ? 0 : root.imaginary,
    }))
    .sort((left, right) => left.real - right.real || left.imaginary - right.imaginary)
}

function callBuiltin(
  name: string,
  args: RuntimeValue[],
  rates: Readonly<Record<string, number>>,
  context?: EvaluationContext,
): RuntimeValue | undefined {
  const normalized = name.toLowerCase()
  if (!BUILTIN_NAMES.has(normalized)) return undefined

  if (normalized === 'filter') throw new EvaluationError('filter expects a list and a predicate')
  if (normalized === 'input') {
    assertArgumentCount(name, args, 1)
    const value = args[0]!
    if (value.kind !== 'currency' && value.kind !== 'quantity') throw new EvaluationError('Expected a numeric input')
    return value
  }
  if (normalized === 'slider') {
    assertArgumentCount(name, args, 3, 4)
    const [min, max, initial, step] = args.map(value => expectScalar(value))
    if (![min, max, initial].every(Number.isFinite) || min! >= max! || initial! < min! || initial! > max! ||
        (step !== undefined && (!Number.isFinite(step) || step <= 0))) {
      throw new EvaluationError('Use slider(min, max, value[, positive step]) within bounds')
    }
    return args[2]!
  }
  if (['bar', 'pie', 'line'].includes(normalized)) {
    assertArgumentCount(name, args, 1)
    if (!collectionItems(args[0]!)?.length) throw new EvaluationError('Expected a non-empty list or object')
    return args[0]!
  }
  if (normalized === 'percentof') {
    assertArgumentCount(name, args, 2)
    const rate = expectScalar(args[0]!)
    const explicit = args[0]!.kind === 'quantity' && isPercent(args[0]!)
    return multiply(scalar(explicit ? rate : rate / 100), args[1]!, rates)
  }
  if (normalized === 'aspercent' || normalized === 'percentchange') {
    assertArgumentCount(name, args, 2)
    const change = normalized === 'percentchange'
    const ratio = expectScalar(divide(args[change ? 1 : 0]!, args[change ? 0 : 1]!, rates))
    return quantity(change ? ratio - 1 : ratio, createDimension(), { symbol: '%', factor: 0.01 })
  }
  if (['simpleinterest', 'compoundinterest', 'presentvalue', 'pmt'].includes(normalized)) {
    assertArgumentCount(name, args, 3, normalized === 'simpleinterest' ? 3 : 4)
    const loan = normalized === 'pmt'
    const principal = args[loan ? 2 : 0]!
    if (principal.kind !== 'currency') expectScalar(principal)
    const frequency = args[3] ? expectInteger('Periods per year', args[3], 1) : loan ? 12 : 1
    const factor = financeFactor(normalized, expectScalar(args[loan ? 0 : 1]!), expectScalar(args[loan ? 1 : 2]!), frequency)
    if (!Number.isFinite(factor)) throw new EvaluationError('Financial result out of range')
    return multiply(principal, scalar(factor), rates)
  }
  if (normalized === 'workdays') {
    assertArgumentCount(name, args, 2, 3)
    return scalar(workdays(args[0]!, args[1]!, args[2] ? expectList(args[2]) : []))
  }
  if (normalized === 'rgb') {
    assertArgumentCount(name, args, 3)
    const channel = (i: number) => expectInteger('RGB channel', args[i]!, 0, 255)
    return { kind: 'color', channels: [channel(0), channel(1), channel(2)], format: 'rgb' }
  }
  if (normalized === 'linearregression') {
    assertArgumentCount(name, args, 2)
    const fit = regression(expectNumericList(args[0]!), expectNumericList(args[1]!))
    return { kind: 'object', entries: { slope: scalar(fit.slope), intercept: scalar(fit.intercept), r2: scalar(fit.r2) } }
  }
  if (normalized === 'sequence') {
    assertArgumentCount(name, args, 2, 3)
    const start = expectScalar(args[0]!)
    const end = expectScalar(args[1]!)
    const step = args[2] ? expectScalar(args[2]) : end >= start ? 1 : -1
    const length = Math.floor((end - start) / step + 1e-12) + 1
    if (![start, end, step, length].every(Number.isFinite) || length < 1 || length > 10000) {
      throw new EvaluationError('Use a step toward the end and at most 10,000 values')
    }
    return numericList(Array.from({ length }, (_, i) => start + i * step))
  }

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

  if (normalized === 'clamp') {
    assertArgumentCount(name, args, 3)
    if (compareValues(args[1]!, args[2]!, rates) > 0) {
      throw new EvaluationError('clamp minimum must not be greater than its maximum')
    }
    if (compareValues(args[0]!, args[1]!, rates) < 0) return args[1]!
    if (compareValues(args[0]!, args[2]!, rates) > 0) return args[2]!
    return args[0]!
  }

  if (
    [
      'area',
      'rectanglearea',
      'squarearea',
      'trianglearea',
      'circlearea',
      'ellipsearea',
      'trapezoidarea',
      'sectorarea',
      'polygonarea',
      'perimeter',
      'circumference',
      'volume',
      'cubevolume',
      'cuboidvolume',
      'spherevolume',
      'cylindervolume',
      'conevolume',
      'pyramidvolume',
      'prismvolume',
    ].includes(normalized)
  ) {
    const times = (left: RuntimeValue, right: RuntimeValue) => multiply(left, right, rates)
    const dividedBy = (value: RuntimeValue, divisor: number) => divide(value, scalar(divisor), rates)

    if (normalized === 'area' || normalized === 'rectanglearea') {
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
    if (normalized === 'ellipsearea') {
      assertArgumentCount(name, args, 2)
      return times(times(args[0]!, args[1]!), scalar(Math.PI))
    }
    if (normalized === 'trapezoidarea') {
      assertArgumentCount(name, args, 3)
      return times(dividedBy(add(args[0]!, args[1]!, rates), 2), args[2]!)
    }
    if (normalized === 'sectorarea') {
      assertArgumentCount(name, args, 2)
      const angleValue = expectQuantity(args[1]!)
      const radians = dimensionsEqual(angleValue.dimension, createDimension({ angle: 1 }))
        ? scalar(angleValue.value)
        : scalar(expectScalar(angleValue))
      return dividedBy(times(power(args[0]!, scalar(2)), radians), 2)
    }
    if (normalized === 'polygonarea') {
      assertArgumentCount(name, args, 1)
      const points = expectList(args[0]!, 'polygonArea expects a list of points')
      if (points.length < 3) throw new EvaluationError('polygonArea expects at least 3 points')
      let total: RuntimeValue | undefined
      for (let index = 0; index < points.length; index += 1) {
        const current = expectList(points[index]!, 'Each polygon point must be [x, y]')
        const next = expectList(points[(index + 1) % points.length]!, 'Each polygon point must be [x, y]')
        if (current.length !== 2 || next.length !== 2) throw new EvaluationError('Each polygon point must be [x, y]')
        const term = subtract(times(current[0]!, next[1]!), times(current[1]!, next[0]!), rates)
        total = total ? add(total, term, rates) : term
      }
      return callBuiltin('abs', [dividedBy(total!, 2)], rates)!
    }
    if (normalized === 'perimeter') {
      assertArgumentCount(name, args, 2)
      return times(add(args[0]!, args[1]!, rates), scalar(2))
    }
    if (normalized === 'circumference') {
      assertArgumentCount(name, args, 1)
      return times(args[0]!, scalar(Math.PI * 2))
    }
    if (normalized === 'volume' || normalized === 'cuboidvolume') {
      assertArgumentCount(name, args, 3)
      return times(times(args[0]!, args[1]!), args[2]!)
    }
    if (normalized === 'spherevolume') {
      assertArgumentCount(name, args, 1)
      return times(power(args[0]!, scalar(3)), scalar((4 * Math.PI) / 3))
    }
    if (normalized === 'cubevolume') {
      assertArgumentCount(name, args, 1)
      return power(args[0]!, scalar(3))
    }
    if (normalized === 'cylindervolume') {
      assertArgumentCount(name, args, 2)
      return times(times(power(args[0]!, scalar(2)), scalar(Math.PI)), args[1]!)
    }
    if (normalized === 'conevolume') {
      assertArgumentCount(name, args, 2)
      return dividedBy(times(times(power(args[0]!, scalar(2)), scalar(Math.PI)), args[1]!), 3)
    }
    if (normalized === 'pyramidvolume') {
      assertArgumentCount(name, args, 2)
      return dividedBy(times(args[0]!, args[1]!), 3)
    }
    assertArgumentCount(name, args, 2)
    return times(args[0]!, args[1]!)
  }

  if (['distance2d', 'distance3d'].includes(normalized)) {
    const dimensions = normalized === 'distance2d' ? 2 : 3
    assertArgumentCount(name, args, 2, dimensions * 2)
    let left: RuntimeValue[]
    let right: RuntimeValue[]
    if (args.length === 2) {
      left = expectList(args[0]!, `${name} expects two points`)
      right = expectList(args[1]!, `${name} expects two points`)
    } else {
      left = args.slice(0, dimensions)
      right = args.slice(dimensions)
    }
    if (left.length !== dimensions || right.length !== dimensions) {
      throw new EvaluationError(`${name} expects ${dimensions}-dimensional points`)
    }
    const differences = left.map((value, index) => subtract(value, right[index]!, rates))
    const squares = differences.map((value) => power(value, scalar(2)))
    const total = squares.slice(1).reduce((sum, value) => add(sum, value, rates), squares[0]!)
    return rootQuantity(expectQuantity(total), 2, name)
  }

  if (normalized === 'midpoint') {
    assertArgumentCount(name, args, 2)
    const left = expectList(args[0]!, 'midpoint expects two points')
    const right = expectList(args[1]!, 'midpoint expects two points')
    if (left.length !== right.length || left.length === 0) throw new EvaluationError('Points must have the same dimension')
    return {
      kind: 'list',
      items: left.map((value, index) => divide(add(value, right[index]!, rates), scalar(2), rates)),
    }
  }

  if (['cartesiantopolar', 'polartocartesian', 'cartesiantospherical', 'sphericaltocartesian'].includes(normalized)) {
    assertArgumentCount(name, args, 1)
    const items = expectList(args[0]!)
    if (normalized === 'cartesiantopolar') {
      if (items.length !== 2) throw new EvaluationError('cartesianToPolar expects [x, y]')
      const x = expectScalar(items[0]!)
      const y = expectScalar(items[1]!)
      return { kind: 'list', items: [scalar(Math.hypot(x, y)), angle(Math.atan2(y, x))] }
    }
    if (normalized === 'polartocartesian') {
      if (items.length !== 2) throw new EvaluationError('polarToCartesian expects [radius, angle]')
      const radius = expectScalar(items[0]!)
      const angleValue = expectRadians(items[1]!)
      return numericList([radius * Math.cos(angleValue), radius * Math.sin(angleValue)])
    }
    if (normalized === 'cartesiantospherical') {
      const values = items.map((value) => expectScalar(value))
      if (values.length !== 3) throw new EvaluationError('cartesianToSpherical expects [x, y, z]')
      const radius = Math.hypot(...values)
      return {
        kind: 'list',
        items: [scalar(radius), angle(Math.atan2(values[1]!, values[0]!)), angle(radius === 0 ? 0 : Math.acos(values[2]! / radius))],
      }
    }
    if (items.length !== 3) throw new EvaluationError('sphericalToCartesian expects [radius, azimuth, polar angle]')
    const radius = expectScalar(items[0]!)
    const azimuth = expectRadians(items[1]!)
    const polarAngle = expectRadians(items[2]!)
    return numericList([
      radius * Math.sin(polarAngle) * Math.cos(azimuth),
      radius * Math.sin(polarAngle) * Math.sin(azimuth),
      radius * Math.cos(polarAngle),
    ])
  }

  if (['dot', 'cross', 'magnitude', 'normalize', 'anglebetween', 'projection'].includes(normalized)) {
    assertArgumentCount(name, args, ['magnitude', 'normalize'].includes(normalized) ? 1 : 2)
    const left = expectList(args[0]!, `${name} expects a vector`)
    const right = ['magnitude', 'normalize'].includes(normalized)
      ? left
      : expectList(args[1]!, `${name} expects vectors`)
    if (left.length === 0 || left.length !== right.length) throw new EvaluationError('Vectors must have the same non-zero dimension')
    const products = left.map((value, index) => multiply(value, right[index]!, rates))
    const dot = products.slice(1).reduce((sum, value) => add(sum, value, rates), products[0]!)
    if (normalized === 'dot') return dot
    if (normalized === 'cross') {
      if (left.length !== 3) throw new EvaluationError('cross expects 3-dimensional vectors')
      return {
        kind: 'list',
        items: [
          subtract(multiply(left[1]!, right[2]!, rates), multiply(left[2]!, right[1]!, rates), rates),
          subtract(multiply(left[2]!, right[0]!, rates), multiply(left[0]!, right[2]!, rates), rates),
          subtract(multiply(left[0]!, right[1]!, rates), multiply(left[1]!, right[0]!, rates), rates),
        ],
      }
    }
    const leftMagnitude = rootQuantity(expectQuantity(
      left.slice(1).reduce(
        (sum, value) => add(sum, power(value, scalar(2)), rates),
        power(left[0]!, scalar(2)),
      ),
    ), 2, name)
    if (normalized === 'magnitude') return leftMagnitude
    if (normalized === 'normalize') {
      return { kind: 'list', items: left.map((value) => divide(value, leftMagnitude, rates)) }
    }
    const rightMagnitude = rootQuantity(expectQuantity(
      right.slice(1).reduce(
        (sum, value) => add(sum, power(value, scalar(2)), rates),
        power(right[0]!, scalar(2)),
      ),
    ), 2, name)
    if (normalized === 'anglebetween') {
      const cosine = expectScalar(divide(dot, multiply(leftMagnitude, rightMagnitude, rates), rates))
      return angle(Math.acos(Math.min(1, Math.max(-1, cosine))))
    }
    const scale = divide(dot, multiply(rightMagnitude, rightMagnitude, rates), rates)
    return { kind: 'list', items: right.map((value) => multiply(value, scale, rates)) }
  }

  if (['det', 'transpose', 'inversematrix', 'trace', 'rank', 'identity', 'multiplymatrix', 'addmatrix', 'subtractmatrix'].includes(normalized)) {
    if (normalized === 'identity') {
      assertArgumentCount(name, args, 1)
      const size = expectInteger('Matrix size', args[0]!, 1, 100)
      return matrixValue(Array.from({ length: size }, (_, row) =>
        Array.from({ length: size }, (_, column) => row === column ? 1 : 0),
      ))
    }
    assertArgumentCount(name, args, ['multiplymatrix', 'addmatrix', 'subtractmatrix'].includes(normalized) ? 2 : 1)
    const matrix = expectMatrix(args[0]!)
    if (normalized === 'det') return scalar(determinantOf(matrix))
    if (normalized === 'transpose') {
      return matrixValue(Array.from({ length: matrix[0]!.length }, (_, column) => matrix.map((row) => row[column]!)))
    }
    if (normalized === 'trace') {
      if (matrix.length !== matrix[0]!.length) throw new EvaluationError('trace expects a square matrix')
      return scalar(matrix.reduce((sum, row, index) => sum + row[index]!, 0))
    }
    if (normalized === 'rank') {
      const work = matrix.map((row) => [...row])
      let rank = 0
      for (let column = 0; column < work[0]!.length && rank < work.length; column += 1) {
        const pivot = work.findIndex((row, index) => index >= rank && Math.abs(row[column]!) > 1e-12)
        if (pivot < 0) continue
        ;[work[rank], work[pivot]] = [work[pivot]!, work[rank]!]
        const pivotValue = work[rank]![column]!
        const pivotRow = work[rank]!
        for (let index = column; index < pivotRow.length; index += 1) pivotRow[index] = pivotRow[index]! / pivotValue
        for (let row = 0; row < work.length; row += 1) {
          if (row === rank) continue
          const targetRow = work[row]!
          const factor = targetRow[column]!
          for (let index = column; index < targetRow.length; index += 1) {
            targetRow[index] = targetRow[index]! - factor * pivotRow[index]!
          }
        }
        rank += 1
      }
      return scalar(rank)
    }
    if (normalized === 'inversematrix') {
      if (matrix.length !== matrix[0]!.length) throw new EvaluationError('inverseMatrix expects a square matrix')
      const size = matrix.length
      const work = matrix.map((row, index) => [...row, ...Array.from({ length: size }, (_, column) => index === column ? 1 : 0)])
      for (let column = 0; column < size; column += 1) {
        let pivot = column
        for (let row = column + 1; row < size; row += 1) if (Math.abs(work[row]![column]!) > Math.abs(work[pivot]![column]!)) pivot = row
        if (Math.abs(work[pivot]![column]!) < 1e-15) throw new EvaluationError('Matrix is singular')
        ;[work[column], work[pivot]] = [work[pivot]!, work[column]!]
        const pivotValue = work[column]![column]!
        work[column] = work[column]!.map((value) => value / pivotValue)
        for (let row = 0; row < size; row += 1) {
          if (row === column) continue
          const factor = work[row]![column]!
          work[row] = work[row]!.map((value, index) => value - factor * work[column]![index]!)
        }
      }
      return matrixValue(work.map((row) => row.slice(size)))
    }
    const other = expectMatrix(args[1]!)
    if (normalized === 'addmatrix' || normalized === 'subtractmatrix') {
      if (matrix.length !== other.length || matrix[0]!.length !== other[0]!.length) throw new EvaluationError('Matrices must have the same shape')
      return matrixValue(matrix.map((row, rowIndex) => row.map((value, column) =>
        normalized === 'addmatrix' ? value + other[rowIndex]![column]! : value - other[rowIndex]![column]!,
      )))
    }
    if (matrix[0]!.length !== other.length) throw new EvaluationError('Matrix dimensions are incompatible')
    return matrixValue(matrix.map((row) => other[0]!.map((_, column) =>
      row.reduce((sum, value, index) => sum + value * other[index]![column]!, 0),
    )))
  }

  if (normalized === 'round') {
    assertArgumentCount(name, args, 1, 2)
    const mapped = mapCollectionUnary(args[0]!, (item) =>
      callBuiltin(name, [item, ...args.slice(1)], rates)!,
    )
    if (mapped) return mapped
    const precision = args[1] ? expectScalar(args[1], 'Precision must be unitless') : 0
    if (!Number.isInteger(precision) || Math.abs(precision) > 15) {
      throw new EvaluationError('Precision must be an integer from -15 to 15')
    }
    const multiplier = 10 ** precision
    return transformDisplayedNumber(
      args[0]!,
      (number) => Math.round(number * multiplier) / multiplier,
    )
  }

  if (['floor', 'ceil', 'trunc', 'abs', 'sign'].includes(normalized)) {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    if (args[0]!.kind === 'fraction') {
      if (normalized === 'abs') return { ...args[0]!, numerator: Math.abs(args[0]!.numerator) }
      if (normalized === 'sign') return scalar(Math.sign(args[0]!.numerator))
      return scalar((normalized === 'floor' ? Math.floor : normalized === 'ceil' ? Math.ceil : Math.trunc)(expectScalar(args[0]!)))
    }
    if (args[0]!.kind === 'complex') {
      if (normalized === 'abs') return scalar(Math.hypot(args[0]!.real, args[0]!.imaginary))
      throw new EvaluationError(`${name} does not support complex values`)
    }
    if (args[0]!.kind === 'currency') {
      if (normalized === 'abs') return { ...args[0]!, amount: Math.abs(args[0]!.amount) }
      if (normalized === 'sign') return scalar(Math.sign(args[0]!.amount))
      const operation = normalized === 'floor'
        ? Math.floor
        : normalized === 'ceil'
          ? Math.ceil
          : Math.trunc
      return transformDisplayedNumber(args[0]!, operation)
    }
    const value = expectQuantity(args[0]!)
    if (normalized === 'abs') return { ...value, value: Math.abs(value.value) }
    if (normalized === 'sign') return scalar(Math.sign(value.value))
    const operation = normalized === 'floor'
      ? Math.floor
      : normalized === 'ceil'
        ? Math.ceil
        : Math.trunc
    return roundQuantity(value, operation)
  }

  if (normalized === 'sqrt' || normalized === 'cbrt') {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    const value = expectQuantity(args[0]!)
    return rootQuantity(value, normalized === 'sqrt' ? 2 : 3, name)
  }

  if (normalized === 'root') {
    assertArgumentCount(name, args, 2)
    const degree = expectInteger('Root degree', args[1]!, 2, 64)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item, args[1]!], rates)!)
    if (mapped) return mapped
    return rootQuantity(expectQuantity(args[0]!), degree, name)
  }

  if (['square', 'cube', 'inv'].includes(normalized)) {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    if (normalized === 'inv') return divide(scalar(1), args[0]!, rates)
    return power(args[0]!, scalar(normalized === 'square' ? 2 : 3))
  }

  if (normalized === 'pow') {
    assertArgumentCount(name, args, 2)
    return power(args[0]!, args[1]!)
  }

  if (normalized === 'pow2') {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    return mapped ?? power(args[0]!, scalar(2))
  }

  if (normalized === 'pow10' || normalized === 'exp2') {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    const exponent = expectScalar(args[0]!)
    return scalar((normalized === 'pow10' ? 10 : 2) ** exponent)
  }

  const unaryMath: Partial<Record<string, (value: number) => number>> = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    sec: (value) => 1 / Math.cos(value),
    csc: (value) => 1 / Math.sin(value),
    cot: (value) => 1 / Math.tan(value),
    sinc: (value) => value === 0 ? 1 : Math.sin(value) / value,
    versin: (value) => 1 - Math.cos(value),
    coversin: (value) => 1 - Math.sin(value),
    haversin: (value) => (1 - Math.cos(value)) / 2,
    exsec: (value) => 1 / Math.cos(value) - 1,
    excsc: (value) => 1 / Math.sin(value) - 1,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    arcsin: Math.asin,
    arccos: Math.acos,
    arctan: Math.atan,
    asec: (value) => Math.acos(1 / value),
    acsc: (value) => Math.asin(1 / value),
    acot: (value) => Math.atan2(1, value),
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    asinh: Math.asinh,
    acosh: Math.acosh,
    atanh: Math.atanh,
    ln: Math.log,
    log10: Math.log10,
    log2: Math.log2,
    log1p: Math.log1p,
    exp: Math.exp,
    expm1: Math.expm1,
  }
  if (unaryMath[normalized]) {
    assertArgumentCount(name, args, 1)
    const mapped = mapCollectionUnary(args[0]!, (item) => callBuiltin(name, [item], rates)!)
    if (mapped) return mapped
    const input = expectQuantity(args[0]!)
    const isForwardTrig = [
      'sin', 'cos', 'tan', 'sec', 'csc', 'cot',
      'sinc', 'versin', 'coversin', 'haversin', 'exsec', 'excsc',
    ].includes(normalized)
    const numeric = isForwardTrig && dimensionsEqual(input.dimension, createDimension({ angle: 1 }))
      ? input.value
      : expectScalar(input)
    const result = unaryMath[normalized]!(numeric)
    return ['asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan', 'asec', 'acsc', 'acot'].includes(normalized)
      ? angle(result)
      : scalar(result)
  }

  if (normalized === 'atan2') {
    assertArgumentCount(name, args, 2)
    const y = expectQuantity(args[0]!)
    const x = expectQuantity(args[1]!)
    ensureCompatible(y, x)
    return angle(Math.atan2(y.value, x.value))
  }

  if (normalized === 'hypot') {
    const values = expandCollectionArgument(args)
    if (values.length < 2) throw new EvaluationError('hypot expects at least 2 arguments')
    const quantities = values.map((value) => expectQuantity(value))
    quantities.slice(1).forEach((value) => ensureCompatible(quantities[0]!, value))
    return quantity(
      Math.hypot(...quantities.map((value) => value.value)),
      { ...quantities[0]!.dimension },
      quantities[0]!.displayUnit,
    )
  }

  if (normalized === 'gcd' || normalized === 'lcm') {
    const values = expandCollectionArgument(args)
    if (values.length < 2) throw new EvaluationError(`${name} expects at least 2 arguments`)
    const integers = values.map((value) =>
      Math.abs(expectInteger(name, value, Number.MIN_SAFE_INTEGER)),
    )
    const gcd = (left: number, right: number): number => {
      let a = left
      let b = right
      while (b !== 0) [a, b] = [b, a % b]
      return a
    }
    return scalar(integers.reduce((result, value) => {
      if (normalized === 'gcd') return gcd(result, value)
      if (result === 0 || value === 0) return 0
      return Math.abs(result * value) / gcd(result, value)
    }))
  }

  if (normalized === 'mod') {
    assertArgumentCount(name, args, 2)
    return modulo(args[0]!, args[1]!)
  }

  if (normalized === 'modpositive') {
    assertArgumentCount(name, args, 2)
    return scalar(positiveModulo(expectScalar(args[0]!), expectScalar(args[1]!)))
  }

  if (normalized === 'factorial') {
    assertArgumentCount(name, args, 1)
    return factorial(args[0]!)
  }

  if (['comb', 'perm', 'ncr', 'npr'].includes(normalized)) {
    assertArgumentCount(name, args, 2)
    const total = expectInteger('Total', args[0]!, 0, 170)
    const selected = expectInteger('Selection', args[1]!, 0, total)
    if (normalized === 'comb' || normalized === 'ncr') {
      return scalar(combinationCount(total, selected))
    }
    let result = 1
    for (let value = total - selected + 1; value <= total; value += 1) result *= value
    return scalar(result)
  }

  if (['isprime', 'nextprime', 'prevprime', 'primefactors', 'factorize', 'divisors', 'numdivisors', 'sumdivisors', 'totient', 'mobius', 'iseven', 'isodd'].includes(normalized)) {
    assertArgumentCount(name, args, 1)
    const integer = expectInteger(name, args[0]!, Number.MIN_SAFE_INTEGER)
    if (normalized === 'isprime') return booleanValue(isPrimeNumber(integer))
    if (normalized === 'iseven') return booleanValue(integer % 2 === 0)
    if (normalized === 'isodd') return booleanValue(Math.abs(integer % 2) === 1)
    if (normalized === 'nextprime') {
      let candidate = Math.max(2, integer + 1)
      while (!isPrimeNumber(candidate)) candidate += 1
      return scalar(candidate)
    }
    if (normalized === 'prevprime') {
      let candidate = integer - 1
      while (candidate >= 2 && !isPrimeNumber(candidate)) candidate -= 1
      if (candidate < 2) throw new EvaluationError('There is no previous prime')
      return scalar(candidate)
    }
    const absolute = Math.abs(integer)
    if (absolute === 0) throw new EvaluationError(`${name} is undefined for zero`)
    const factors = primeFactorsOf(absolute)
    if (normalized === 'primefactors' || normalized === 'factorize') {
      return numericList(factors)
    }
    const divisors = divisorsOf(absolute)
    if (normalized === 'divisors') return numericList(divisors)
    if (normalized === 'numdivisors') return scalar(divisors.length)
    if (normalized === 'sumdivisors') return scalar(divisors.reduce((sum, value) => sum + value, 0))
    const uniqueFactors = [...new Set(factors)]
    if (normalized === 'totient') {
      return scalar(uniqueFactors.reduce((result, prime) => result / prime * (prime - 1), absolute))
    }
    if (factors.length !== uniqueFactors.length) return scalar(0)
    return scalar(uniqueFactors.length % 2 === 0 ? 1 : -1)
  }

  if (normalized === 'ismultiple') {
    assertArgumentCount(name, args, 2)
    const value = expectInteger(name, args[0]!, Number.MIN_SAFE_INTEGER)
    const divisor = expectInteger(name, args[1]!, Number.MIN_SAFE_INTEGER)
    if (divisor === 0) throw new EvaluationError('Divisor cannot be zero')
    return booleanValue(value % divisor === 0)
  }

  if (normalized === 'random') {
    assertArgumentCount(name, args, 0)
    return scalar(Math.random())
  }

  if (normalized === 'randomfloat') {
    assertArgumentCount(name, args, 0, 2)
    const minimum = args.length === 2 ? expectScalar(args[0]!) : 0
    const maximum = args.length === 2 ? expectScalar(args[1]!) : args[0] ? expectScalar(args[0]) : 1
    if (minimum >= maximum) throw new EvaluationError('Minimum must be smaller than maximum')
    return scalar(minimum + Math.random() * (maximum - minimum))
  }

  if (normalized === 'randomint') {
    assertArgumentCount(name, args, 1, 2)
    const minimum = args.length === 2 ? expectInteger(name, args[0]!, Number.MIN_SAFE_INTEGER) : 0
    const maximum = expectInteger(name, args.at(-1)!, Number.MIN_SAFE_INTEGER)
    if (minimum > maximum) throw new EvaluationError('Minimum must not be greater than maximum')
    return scalar(minimum + Math.floor(Math.random() * (maximum - minimum + 1)))
  }

  if (['choice', 'shuffle', 'sample'].includes(normalized)) {
    assertArgumentCount(name, args, 1, normalized === 'sample' ? 2 : 1)
    const values = expectList(args[0]!)
    if (values.length === 0) throw new EvaluationError(`${name} cannot use an empty list`)
    if (normalized === 'choice') return values[Math.floor(Math.random() * values.length)]!
    const result = shuffled(values)
    if (normalized === 'shuffle') return { kind: 'list', items: result }
    const count = args[1] ? expectInteger('Sample size', args[1], 0, values.length) : 1
    return { kind: 'list', items: result.slice(0, count) }
  }

  if (['median', 'mode', 'variance', 'samplevariance', 'stddev', 'samplestddev', 'quartile', 'iqr', 'percentile', 'quantile', 'zscore', 'geometricmean', 'harmonicmean', 'rms', 'mad'].includes(normalized)) {
    assertArgumentCount(name, args, 1, ['quartile', 'percentile', 'quantile', 'zscore'].includes(normalized) ? 2 : 1)
    const values = expectNumericList(args[0]!)
    if (values.length === 0) throw new EvaluationError(`${name} expects a non-empty list`)
    const sorted = [...values].sort((left, right) => left - right)
    if (normalized === 'median') return scalar(quantileOf(sorted, 0.5))
    if (normalized === 'mode') {
      const counts = new Map<number, number>()
      values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1))
      const largest = Math.max(...counts.values())
      return numericList([...counts].filter(([, count]) => count === largest).map(([value]) => value).sort((a, b) => a - b))
    }
    if (normalized === 'variance' || normalized === 'samplevariance') {
      return scalar(varianceOf(values, normalized === 'samplevariance'))
    }
    if (normalized === 'stddev' || normalized === 'samplestddev') {
      return scalar(Math.sqrt(varianceOf(values, normalized === 'samplestddev')))
    }
    if (normalized === 'quartile') {
      const quartile = expectInteger('Quartile', args[1]!, 0, 4)
      return scalar(quantileOf(sorted, quartile / 4))
    }
    if (normalized === 'iqr') return scalar(quantileOf(sorted, 0.75) - quantileOf(sorted, 0.25))
    if (normalized === 'percentile' || normalized === 'quantile') {
      const raw = expectScalar(args[1]!)
      const probability = normalized === 'percentile' ? raw / 100 : raw
      return scalar(quantileOf(sorted, probability))
    }
    if (normalized === 'zscore') {
      const deviation = Math.sqrt(varianceOf(values, false))
      if (deviation === 0) throw new EvaluationError('zscore requires non-zero variance')
      return scalar((expectScalar(args[1]!) - meanOf(values)) / deviation)
    }
    if (normalized === 'geometricmean') {
      if (values.some((value) => value < 0)) throw new EvaluationError('geometricMean requires non-negative values')
      return scalar(values.reduce((product, value) => product * value, 1) ** (1 / values.length))
    }
    if (normalized === 'harmonicmean') {
      if (values.some((value) => value === 0)) throw new EvaluationError('harmonicMean is undefined for zero')
      return scalar(values.length / values.reduce((sum, value) => sum + 1 / value, 0))
    }
    if (normalized === 'rms') {
      return scalar(Math.sqrt(values.reduce((sum, value) => sum + value ** 2, 0) / values.length))
    }
    const median = quantileOf(sorted, 0.5)
    return scalar(quantileOf(values.map((value) => Math.abs(value - median)).sort((a, b) => a - b), 0.5))
  }

  if (normalized === 'range') {
    assertArgumentCount(name, args, 1, 3)
    const start = args.length === 1 ? 0 : expectScalar(args[0]!)
    const end = expectScalar(args.length === 1 ? args[0]! : args[1]!)
    const step = args[2] ? expectScalar(args[2]) : end >= start ? 1 : -1
    if (step === 0) throw new EvaluationError('range step cannot be zero')
    if ((end - start) * step < 0) return numericList([])
    const values: number[] = []
    for (let value = start; step > 0 ? value < end : value > end; value += step) {
      if (values.length >= 100_000) throw new EvaluationError('range is limited to 100,000 values')
      values.push(value)
    }
    return numericList(values)
  }

  if (normalized === 'covariance' || normalized === 'correlation') {
    assertArgumentCount(name, args, 2)
    const left = expectNumericList(args[0]!)
    const right = expectNumericList(args[1]!)
    if (left.length !== right.length || left.length === 0) {
      throw new EvaluationError(`${name} expects equally sized non-empty lists`)
    }
    const leftMean = meanOf(left)
    const rightMean = meanOf(right)
    const covariance = left.reduce((sum, value, index) =>
      sum + (value - leftMean) * (right[index]! - rightMean), 0) / left.length
    if (normalized === 'covariance') return scalar(covariance)
    const denominator = Math.sqrt(varianceOf(left, false) * varianceOf(right, false))
    if (denominator === 0) throw new EvaluationError('correlation requires non-zero variance')
    return scalar(covariance / denominator)
  }

  if (normalized === 'weightedmean') {
    assertArgumentCount(name, args, 2)
    const values = expectNumericList(args[0]!)
    const weights = expectNumericList(args[1]!)
    if (values.length !== weights.length || values.length === 0) {
      throw new EvaluationError('weightedMean expects equally sized non-empty lists')
    }
    const totalWeight = weights.reduce((sum, value) => sum + value, 0)
    if (totalWeight === 0) throw new EvaluationError('Weights must not sum to zero')
    return scalar(values.reduce((sum, value, index) => sum + value * weights[index]!, 0) / totalWeight)
  }

  if (['fraction', 'simplifyfraction', 'decimaltofraction'].includes(normalized)) {
    assertArgumentCount(name, args, 1, 2)
    if (args[0]!.kind === 'fraction' && normalized === 'simplifyfraction') return args[0]!
    if (normalized === 'fraction' && args.length === 2) {
      return fractionValue(
        expectInteger('Numerator', args[0]!, Number.MIN_SAFE_INTEGER),
        expectInteger('Denominator', args[1]!, Number.MIN_SAFE_INTEGER),
      )
    }
    const maximum = args[1] ? expectInteger('Maximum denominator', args[1], 1) : 1_000_000
    return approximateFraction(expectScalar(args[0]!), maximum)
  }

  if (normalized === 'numerator' || normalized === 'denominator') {
    assertArgumentCount(name, args, 1)
    const fraction = args[0]!.kind === 'fraction'
      ? args[0]!
      : approximateFraction(expectScalar(args[0]!))
    return scalar(normalized === 'numerator' ? fraction.numerator : fraction.denominator)
  }

  if (normalized === 'mixedfraction') {
    assertArgumentCount(name, args, 1)
    const fraction = args[0]!.kind === 'fraction'
      ? args[0]!
      : approximateFraction(expectScalar(args[0]!))
    const whole = Math.trunc(fraction.numerator / fraction.denominator)
    const remainder = Math.abs(fraction.numerator - whole * fraction.denominator)
    return {
      kind: 'list',
      items: [scalar(whole), fractionValue(remainder, fraction.denominator)],
    }
  }

  if (normalized === 'rect') {
    assertArgumentCount(name, args, 2)
    return complexValue(expectScalar(args[0]!), expectScalar(args[1]!))
  }

  if (normalized === 'polar') {
    assertArgumentCount(name, args, 2)
    const radius = expectScalar(args[0]!)
    const radians = expectRadians(args[1]!)
    return complexValue(radius * Math.cos(radians), radius * Math.sin(radians))
  }

  if (['real', 'imag', 'conj', 'arg', 'complexabs'].includes(normalized)) {
    assertArgumentCount(name, args, 1)
    const complex = asComplex(args[0]!)
    if (normalized === 'real') return scalar(complex.real)
    if (normalized === 'imag') return scalar(complex.imaginary)
    if (normalized === 'conj') return complexValue(complex.real, -complex.imaginary)
    if (normalized === 'arg') return angle(Math.atan2(complex.imaginary, complex.real))
    return scalar(Math.hypot(complex.real, complex.imaginary))
  }

  if (normalized === 'evaluatepolynomial') {
    assertArgumentCount(name, args, 2)
    const coefficients = expectNumericList(args[0]!)
    if (coefficients.length === 0) throw new EvaluationError('Polynomial coefficients cannot be empty')
    const result = evaluateComplexPolynomial(coefficients, asComplex(args[1]!))
    return Math.abs(result.imaginary) < 1e-12 ? scalar(result.real) : complexValue(result.real, result.imaginary)
  }

  if (['quadratic', 'cubic', 'roots'].includes(normalized)) {
    const coefficients = normalized === 'roots'
      ? (assertArgumentCount(name, args, 1), expectNumericList(args[0]!))
      : (assertArgumentCount(name, args, normalized === 'quadratic' ? 3 : 4), args.map((value) => expectScalar(value)))
    const expected = normalized === 'quadratic' ? 3 : normalized === 'cubic' ? 4 : 2
    if (coefficients.length < expected) throw new EvaluationError(`${name} received too few coefficients`)
    return {
      kind: 'list',
      items: polynomialRoots(coefficients).map((root) =>
        root.imaginary === 0 ? scalar(root.real) : complexValue(root.real, root.imaginary),
      ),
    }
  }

  if (normalized === 'diff') {
    assertArgumentCount(name, args, 1)
    const values = expectList(args[0]!, 'diff expects a list')
    return {
      kind: 'list',
      items: values.slice(1).map((value, index) => subtract(value, values[index]!, rates)),
    }
  }

  if (normalized === 'interpolate') {
    assertArgumentCount(name, args, 3)
    const xValues = expectNumericList(args[0]!)
    const yValues = expectNumericList(args[1]!)
    const target = expectScalar(args[2]!)
    if (xValues.length !== yValues.length || xValues.length < 2) {
      throw new EvaluationError('interpolate expects equally sized lists with at least 2 points')
    }
    const points = xValues.map((x, index) => ({ x, y: yValues[index]! })).sort((a, b) => a.x - b.x)
    let upper = points.findIndex((point) => point.x >= target)
    if (upper <= 0) upper = 1
    if (upper < 0) upper = points.length - 1
    const left = points[upper - 1]!
    const right = points[upper]!
    if (left.x === right.x) throw new EvaluationError('interpolate x values must be distinct')
    return scalar(left.y + (target - left.x) / (right.x - left.x) * (right.y - left.y))
  }

  if (['derivative', 'integral', 'integrate', 'limit', 'newton', 'bisect', 'secant', 'solve'].includes(normalized)) {
    if (!context) throw new EvaluationError(`${name} requires a document function`)
    if (normalized === 'solve' && args[0]?.kind === 'list') {
      assertArgumentCount(name, args, 1)
      return {
        kind: 'list',
        items: polynomialRoots(expectNumericList(args[0])).map((root) =>
          root.imaginary === 0 ? scalar(root.real) : complexValue(root.real, root.imaginary),
        ),
      }
    }
    const functionValue = args[0]
    if (functionValue?.kind !== 'function' || functionValue.parameters.length !== 1) {
      throw new EvaluationError(`${name} expects a function with one parameter as its first argument`)
    }
    const evaluate = (value: number): number => {
      const result = context.call(functionValue.name, [scalar(value)])
      if (!result) throw new EvaluationError(`Unknown function: ${functionValue.name}`)
      return expectScalar(result, `${functionValue.name} must return a unitless number`)
    }
    if (normalized === 'derivative') {
      assertArgumentCount(name, args, 2, 3)
      const x = expectScalar(args[1]!)
      const step = args[2] ? Math.abs(expectScalar(args[2])) : Math.sqrt(Number.EPSILON) * (Math.abs(x) + 1)
      if (step === 0) throw new EvaluationError('Derivative step cannot be zero')
      return scalar((evaluate(x + step) - evaluate(x - step)) / (2 * step))
    }
    if (normalized === 'integral' || normalized === 'integrate') {
      assertArgumentCount(name, args, 3, 4)
      const start = expectScalar(args[1]!)
      const end = expectScalar(args[2]!)
      let intervals = args[3] ? expectInteger('Intervals', args[3], 2, 100_000) : 1_000
      if (intervals % 2 !== 0) intervals += 1
      const step = (end - start) / intervals
      let total = evaluate(start) + evaluate(end)
      for (let index = 1; index < intervals; index += 1) {
        total += (index % 2 === 0 ? 2 : 4) * evaluate(start + index * step)
      }
      return scalar(total * step / 3)
    }
    if (normalized === 'limit') {
      assertArgumentCount(name, args, 2, 3)
      const x = expectScalar(args[1]!)
      const step = args[2] ? Math.abs(expectScalar(args[2])) : 1e-7 * (Math.abs(x) + 1)
      const result = (evaluate(x - step) + evaluate(x + step)) / 2
      return scalar(Math.abs(result) < 1e-12 ? 0 : result)
    }
    if (normalized === 'bisect') {
      assertArgumentCount(name, args, 3, 5)
      let left = expectScalar(args[1]!)
      let right = expectScalar(args[2]!)
      const tolerance = args[3] ? Math.abs(expectScalar(args[3])) : 1e-10
      const iterations = args[4] ? expectInteger('Iterations', args[4], 1, 10_000) : 200
      let leftValue = evaluate(left)
      if (leftValue * evaluate(right) > 0) throw new EvaluationError('bisect interval must bracket a root')
      for (let index = 0; index < iterations && Math.abs(right - left) > tolerance; index += 1) {
        const middle = (left + right) / 2
        const middleValue = evaluate(middle)
        if (middleValue === 0) return scalar(middle)
        if (leftValue * middleValue <= 0) right = middle
        else {
          left = middle
          leftValue = middleValue
        }
      }
      return scalar((left + right) / 2)
    }
    if (normalized === 'secant') {
      assertArgumentCount(name, args, 3, 5)
      let previous = expectScalar(args[1]!)
      let current = expectScalar(args[2]!)
      const tolerance = args[3] ? Math.abs(expectScalar(args[3])) : 1e-10
      const iterations = args[4] ? expectInteger('Iterations', args[4], 1, 10_000) : 100
      for (let index = 0; index < iterations; index += 1) {
        const previousValue = evaluate(previous)
        const currentValue = evaluate(current)
        const divisor = currentValue - previousValue
        if (divisor === 0) throw new EvaluationError('secant encountered a zero slope')
        const next = current - currentValue * (current - previous) / divisor
        if (Math.abs(next - current) <= tolerance) return scalar(next)
        previous = current
        current = next
      }
      return scalar(current)
    }
    assertArgumentCount(name, args, 2, 4)
    let current = expectScalar(args[1]!)
    const tolerance = args[2] ? Math.abs(expectScalar(args[2])) : 1e-10
    const iterations = args[3] ? expectInteger('Iterations', args[3], 1, 10_000) : 100
    for (let index = 0; index < iterations; index += 1) {
      const step = Math.sqrt(Number.EPSILON) * (Math.abs(current) + 1)
      const slope = (evaluate(current + step) - evaluate(current - step)) / (2 * step)
      if (slope === 0) throw new EvaluationError('newton encountered a zero derivative')
      const next = current - evaluate(current) / slope
      if (Math.abs(next - current) <= tolerance) return scalar(next)
      current = next
    }
    return scalar(current)
  }

  if (['lerp', 'inverselerp', 'map', 'smoothstep'].includes(normalized)) {
    if (normalized === 'lerp') {
      assertArgumentCount(name, args, 3)
      const start = expectScalar(args[0]!)
      return scalar(start + (expectScalar(args[1]!) - start) * expectScalar(args[2]!))
    }
    if (normalized === 'inverselerp') {
      assertArgumentCount(name, args, 3)
      const start = expectScalar(args[0]!)
      const end = expectScalar(args[1]!)
      if (start === end) throw new EvaluationError('inverseLerp requires a non-zero range')
      return scalar((expectScalar(args[2]!) - start) / (end - start))
    }
    if (normalized === 'map') {
      assertArgumentCount(name, args, 5)
      const value = expectScalar(args[0]!)
      const inputStart = expectScalar(args[1]!)
      const inputEnd = expectScalar(args[2]!)
      if (inputStart === inputEnd) throw new EvaluationError('map requires a non-zero input range')
      const amount = (value - inputStart) / (inputEnd - inputStart)
      const outputStart = expectScalar(args[3]!)
      return scalar(outputStart + amount * (expectScalar(args[4]!) - outputStart))
    }
    assertArgumentCount(name, args, 3)
    const edge0 = expectScalar(args[0]!)
    const edge1 = expectScalar(args[1]!)
    if (edge0 === edge1) throw new EvaluationError('smoothstep requires different edges')
    const amount = Math.min(1, Math.max(0, (expectScalar(args[2]!) - edge0) / (edge1 - edge0)))
    return scalar(amount * amount * (3 - 2 * amount))
  }

  if (['roundto', 'floorto', 'ceilto', 'significant', 'precision'].includes(normalized)) {
    assertArgumentCount(name, args, 2)
    if (normalized === 'significant') {
      const digits = expectInteger('Significant digits', args[1]!, 1, 15)
      return transformDisplayedNumber(args[0]!, (value) => Number(value.toPrecision(digits)))
    }
    if (normalized === 'precision') {
      const digits = expectInteger('Precision', args[1]!, 0, 15)
      return transformDisplayedNumber(args[0]!, (value) => Number(value.toFixed(digits)))
    }
    const digits = expectInteger('Decimal places', args[1]!, -15, 15)
    const factor = 10 ** digits
    const operation = normalized === 'roundto' ? Math.round : normalized === 'floorto' ? Math.floor : Math.ceil
    return transformDisplayedNumber(args[0]!, (value) => operation(value * factor) / factor)
  }

  if (['equals', 'approxequals', 'compare', 'between'].includes(normalized)) {
    assertArgumentCount(name, args, normalized === 'between' ? 3 : 2, normalized === 'approxequals' ? 3 : normalized === 'between' ? 3 : 2)
    if (normalized === 'approxequals') {
      const tolerance = args[2] ? Math.abs(expectScalar(args[2])) : 1e-9
      return booleanValue(Math.abs(compareValues(args[0]!, args[1]!, rates)) <= tolerance)
    }
    if (normalized === 'equals') return booleanValue(compareValues(args[0]!, args[1]!, rates) === 0)
    if (normalized === 'compare') return scalar(Math.sign(compareValues(args[0]!, args[1]!, rates)))
    return booleanValue(
      compareValues(args[0]!, args[1]!, rates) >= 0 &&
      compareValues(args[0]!, args[2]!, rates) <= 0,
    )
  }

  if (['and', 'or', 'xor', 'not', 'leftshift', 'rightshift', 'unsignedrightshift', 'bitcount', 'leadingzeros', 'trailingzeros'].includes(normalized)) {
    const unary = ['not', 'bitcount', 'leadingzeros', 'trailingzeros'].includes(normalized)
    assertArgumentCount(name, args, unary ? 1 : 2)
    const left = expectInteger(name, args[0]!, -2_147_483_648, 4_294_967_295)
    if (normalized === 'not') return scalar(~left)
    if (normalized === 'bitcount') {
      let value = left >>> 0
      let count = 0
      while (value !== 0) {
        value &= value - 1
        count += 1
      }
      return scalar(count)
    }
    if (normalized === 'leadingzeros') return scalar(Math.clz32(left))
    if (normalized === 'trailingzeros') {
      const value = left >>> 0
      return scalar(value === 0 ? 32 : 31 - Math.clz32(value & -value))
    }
    const right = expectInteger('Shift or bitwise operand', args[1]!, -2_147_483_648, 4_294_967_295)
    if (normalized === 'and') return scalar(left & right)
    if (normalized === 'or') return scalar(left | right)
    if (normalized === 'xor') return scalar(left ^ right)
    if (normalized === 'leftshift') return scalar(left << right)
    if (normalized === 'rightshift') return scalar(left >> right)
    return scalar(left >>> right)
  }

  if (['clamp01', 'wrap', 'repeat', 'snap', 'normalizeangle', 'degtorad', 'radtodeg', 'gradtorad', 'radtograd'].includes(normalized)) {
    if (normalized === 'clamp01') {
      assertArgumentCount(name, args, 1)
      return scalar(Math.min(1, Math.max(0, expectScalar(args[0]!))))
    }
    if (normalized === 'repeat') {
      assertArgumentCount(name, args, 2)
      const count = expectInteger('Repeat count', args[1]!, 0, 100_000)
      return { kind: 'list', items: Array.from({ length: count }, () => args[0]!) }
    }
    if (normalized === 'snap') {
      assertArgumentCount(name, args, 2)
      const step = Math.abs(expectScalar(args[1]!))
      if (step === 0) throw new EvaluationError('snap step cannot be zero')
      return scalar(Math.round(expectScalar(args[0]!) / step) * step)
    }
    if (normalized === 'wrap') {
      assertArgumentCount(name, args, 2, 3)
      const minimum = args.length === 3 ? expectScalar(args[1]!) : 0
      const maximum = expectScalar(args.at(-1)!)
      if (minimum >= maximum) throw new EvaluationError('wrap requires minimum smaller than maximum')
      return scalar(minimum + positiveModulo(expectScalar(args[0]!) - minimum, maximum - minimum))
    }
    assertArgumentCount(name, args, 1)
    if (normalized === 'normalizeangle') {
      const value = expectRadians(args[0]!)
      return angle(positiveModulo(value + Math.PI, Math.PI * 2) - Math.PI)
    }
    if (normalized === 'radtodeg') return scalar(expectRadians(args[0]!) * 180 / Math.PI)
    if (normalized === 'radtograd') return scalar(expectRadians(args[0]!) * 200 / Math.PI)
    const value = expectScalar(args[0]!)
    return angle(value * Math.PI / (normalized === 'degtorad' ? 180 : 200))
  }

  if (normalized === 'log' || normalized === 'logbase') {
    assertArgumentCount(name, args, 1, 2)
    const value = expectScalar(args[0]!)
    const base = args[1] ? expectScalar(args[1]) : 10
    return scalar(Math.log(value) / Math.log(base))
  }

  if (normalized === 'ilogb') {
    assertArgumentCount(name, args, 1, 2)
    const value = Math.abs(expectScalar(args[0]!))
    const base = args[1] ? expectScalar(args[1]) : 2
    if (value === 0 || base <= 0 || base === 1) throw new EvaluationError('ilogb received an invalid value or base')
    return scalar(Math.floor(Math.log(value) / Math.log(base)))
  }

  return undefined
}

function targetContext(context: EvaluationContext): EvaluationContext {
  return {
    resolve: (name) => {
      if (getUnit(name) || isCurrencyCode(name)) return undefined
      const unit = context.resolve(name)
      return unit?.kind === 'quantity' && unit.isUnitLiteral ? unit : undefined
    },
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
    case 'clock': return convertClock(expression.source, now())
    case 'color': {
      const hex = expression.hex.length === 3 ? expression.hex.replace(/./g, '$&$&') : expression.hex
      const channel = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16)
      return { kind: 'color', channels: [channel(0), channel(2), channel(4)], format: 'hex' }
    }
    case 'lambda': throw new EvaluationError('Use a lambda inside map or filter')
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
      if (expression.unitLiteral) {
        const unitLiteral = quantityFromUnit(expression.name)
        if (unitLiteral) return unitLiteral
      }
      const resolved = context.resolve(expression.name)
      if (resolved) return resolved

      const normalized = expression.name.toLowerCase()
      const constant = Object.hasOwn(CONSTANTS, normalized) ? CONSTANTS[normalized] : undefined
      if (constant !== undefined) return scalar(constant)

      if (normalized === 'today' || normalized === 'tomorrow' || normalized === 'yesterday') {
        const date = new Date(now().getTime())
        date.setHours(0, 0, 0, 0)
        if (normalized === 'tomorrow') date.setDate(date.getDate() + 1)
        if (normalized === 'yesterday') date.setDate(date.getDate() - 1)
        return { kind: 'date', timestamp: date.getTime(), precision: 'date' }
      }
      if (normalized === 'now') {
        return {
          kind: 'date',
          timestamp: now().getTime(),
          precision: options.dateTimePrecision ?? 'second',
        }
      }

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
      if (!Object.hasOwn(object.entries, expression.property) || !value) throw new EvaluationError(`Unknown property: ${expression.property}`)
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
      const name = expression.name.toLowerCase()
      if ((name === 'map' || name === 'filter') && expression.arguments.length === 2) {
        const items = expectList(evaluateExpression(expression.arguments[0]!, context, options))
        const callback = expression.arguments[1]!
        if (callback.type !== 'lambda' && callback.type !== 'identifier') throw new EvaluationError('Expected a function or lambda')
        const apply = (item: RuntimeValue): RuntimeValue => {
          if (callback.type === 'lambda') {
            return evaluateExpression(callback.body, {
              ...context,
              resolve: key => key === callback.parameter ? item : context.resolve(key),
            }, options)
          }
          const result = callBuiltin(callback.name, [item], rates, context) ?? context.call(callback.name, [item])
          if (!result) throw new EvaluationError('Unknown function: ' + callback.name)
          return result
        }
        if (name === 'filter') {
          return { kind: 'list', items: items.filter(item => expectScalar(apply(item)) !== 0) }
        }
        // Stop nested ranges from allocating an unbounded result in a shared calculator.
        let remaining = 100_000
        const accountFor = (value: RuntimeValue): void => {
          if (--remaining < 0) throw new EvaluationError('map is limited to 100,000 result values')
          if (value.kind === 'list') value.items.forEach(accountFor)
          if (value.kind === 'object') Object.values(value.entries).forEach(accountFor)
        }
        return { kind: 'list', items: items.map(item => {
          const value = apply(item)
          accountFor(value)
          return value
        }) }
      }
      const args = expression.arguments.map((argument) => evaluateExpression(argument, context, options))
      if (['>', '>=', '<', '<=', '==', '!='].includes(name)) {
        const diff = compareValues(args[0]!, args[1]!, rates)
        return booleanValue(({ '>': diff > 0, '>=': diff >= 0, '<': diff < 0, '<=': diff <= 0, '==': diff === 0, '!=': diff !== 0 })[name]!)
      }
      const builtin = callBuiltin(expression.name, args, rates, context)
      if (builtin) return builtin
      const result = context.call(expression.name, args)
      if (!result) throw new EvaluationError(`Unknown function: ${expression.name}`)
      return result
    }
    case 'conversion': {
      const value = evaluateExpression(expression.value, context, options)
      if (value.kind === 'color' && expression.target.type === 'identifier') {
        const format = expression.target.name.toLowerCase()
        if (format === 'rgb' || format === 'hex' || format === 'hsl') return { ...value, format }
        throw new EvaluationError('Use rgb, hex or hsl')
      }
      const target = evaluateExpression(expression.target, targetContext(context), options)
      return convertToTarget(value, target, rates)
    }
  }
}
