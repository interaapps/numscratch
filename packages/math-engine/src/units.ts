import type { Dimension, QuantityValue } from './types.ts'

export interface UnitDefinition {
  symbol: string
  factor: number
  dimension: Dimension
}

export const DIMENSIONLESS: Dimension = Object.freeze({ length: 0, mass: 0, time: 0 })

const length = (exponent = 1): Dimension => ({ length: exponent, mass: 0, time: 0 })
const mass = (exponent = 1): Dimension => ({ length: 0, mass: exponent, time: 0 })
const time = (exponent = 1): Dimension => ({ length: 0, mass: 0, time: exponent })

const units = new Map<string, UnitDefinition>()

function register(
  aliases: string[],
  symbol: string,
  factor: number,
  dimension: Dimension,
): void {
  const definition = { symbol, factor, dimension }
  for (const alias of aliases) {
    units.set(alias, definition)
    units.set(alias.toLowerCase(), definition)
  }
}

register(['mm', 'millimeter', 'millimeters', 'millimetre', 'millimetres'], 'mm', 0.001, length())
register(['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'], 'cm', 0.01, length())
register(['m', 'meter', 'meters', 'metre', 'metres'], 'm', 1, length())
register(['km', 'kilometer', 'kilometers', 'kilometre', 'kilometres'], 'km', 1_000, length())
register(['in', 'inch', 'inches'], 'in', 0.0254, length())
register(['ft', 'foot', 'feet'], 'ft', 0.3048, length())
register(['yd', 'yard', 'yards'], 'yd', 0.9144, length())
register(['mi', 'mile', 'miles'], 'mi', 1_609.344, length())

register(['mg', 'milligram', 'milligrams'], 'mg', 0.000_001, mass())
register(['g', 'gram', 'grams'], 'g', 0.001, mass())
register(['kg', 'kilogram', 'kilograms'], 'kg', 1, mass())
register(['t', 'tonne', 'tonnes', 'metricton', 'metrictons'], 't', 1_000, mass())
register(['oz', 'ounce', 'ounces'], 'oz', 0.028_349_523_125, mass())
register(['lb', 'lbs', 'pound', 'pounds'], 'lb', 0.453_592_37, mass())
register(['stone', 'stones'], 'st', 6.350_293_18, mass())

register(['ms', 'millisecond', 'milliseconds'], 'ms', 0.001, time())
register(['s', 'sec', 'second', 'seconds'], 's', 1, time())
register(['min', 'minute', 'minutes'], 'min', 60, time())
register(['h', 'hr', 'hour', 'hours'], 'h', 3_600, time())
register(['day', 'days'], 'day', 86_400, time())
register(['week', 'weeks'], 'week', 604_800, time())
register(['month', 'months'], 'month', 2_629_746, time())
register(['year', 'years'], 'year', 31_556_952, time())

const volume = length(3)
register(['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'], 'mL', 0.000_001, volume)
register(['cl', 'centiliter', 'centiliters', 'centilitre', 'centilitres'], 'cL', 0.000_01, volume)
register(['l', 'liter', 'liters', 'litre', 'litres'], 'L', 0.001, volume)
register(['gal', 'gallon', 'gallons'], 'gal', 0.003_785_411_784, volume)
register(['qt', 'quart', 'quarts'], 'qt', 0.000_946_352_946, volume)
register(['pt', 'pint', 'pints'], 'pt', 0.000_473_176_473, volume)
register(['cup', 'cups'], 'cup', 0.000_236_588_236_5, volume)
register(['floz', 'fluidounce', 'fluidounces'], 'fl oz', 0.000_029_573_529_562_5, volume)

register(['mph'], 'mph', 1_609.344 / 3_600, { length: 1, mass: 0, time: -1 })
register(['kph', 'kmph'], 'km/h', 1_000 / 3_600, { length: 1, mass: 0, time: -1 })

export const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  '$': 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₹': 'INR',
  '₩': 'KRW',
  '₽': 'RUB',
})

export const CURRENCY_CODES = new Set([
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'CHF',
  'CAD',
  'AUD',
  'CNY',
  'INR',
  'KRW',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'CZK',
  'RUB',
])

export const DEFAULT_CURRENCY_RATES_PER_USD: Readonly<Record<string, number>> = Object.freeze({
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 146,
  CHF: 0.88,
  CAD: 1.36,
  AUD: 1.52,
  CNY: 7.17,
  INR: 83.5,
  KRW: 1_360,
  SEK: 10.4,
  NOK: 10.7,
  DKK: 6.86,
  PLN: 3.95,
  CZK: 23.1,
  RUB: 90,
})

export function getUnit(name: string): UnitDefinition | undefined {
  return units.get(name) ?? units.get(name.toLowerCase())
}

export function isCurrencyCode(name: string): boolean {
  return CURRENCY_CODES.has(name.toUpperCase())
}

export function quantityFromUnit(name: string): QuantityValue | undefined {
  const unit = getUnit(name)
  if (!unit) return undefined

  return {
    kind: 'quantity',
    value: unit.factor,
    dimension: { ...unit.dimension },
    displayUnit: { symbol: unit.symbol, factor: unit.factor },
  }
}

export function addDimensions(left: Dimension, right: Dimension): Dimension {
  return {
    length: left.length + right.length,
    mass: left.mass + right.mass,
    time: left.time + right.time,
  }
}

export function subtractDimensions(left: Dimension, right: Dimension): Dimension {
  return {
    length: left.length - right.length,
    mass: left.mass - right.mass,
    time: left.time - right.time,
  }
}

export function scaleDimension(dimension: Dimension, exponent: number): Dimension {
  return {
    length: dimension.length * exponent,
    mass: dimension.mass * exponent,
    time: dimension.time * exponent,
  }
}

export function dimensionsEqual(left: Dimension, right: Dimension): boolean {
  return (
    left.length === right.length && left.mass === right.mass && left.time === right.time
  )
}

export function isDimensionless(dimension: Dimension): boolean {
  return dimensionsEqual(dimension, DIMENSIONLESS)
}
