import type { Dimension, DimensionKey, QuantityValue } from './types.ts'

export interface UnitDefinition {
  symbol: string
  factor: number
  dimension: Dimension
  offset?: number
}

export const DIMENSION_KEYS: readonly DimensionKey[] = Object.freeze([
  'length',
  'mass',
  'time',
  'temperature',
  'current',
  'data',
  'angle',
  'currency',
])

export function createDimension(values: Partial<Dimension> = {}): Dimension {
  return Object.fromEntries(DIMENSION_KEYS.map((key) => [key, values[key] ?? 0])) as Dimension
}

export const DIMENSIONLESS: Dimension = Object.freeze(createDimension())

const dimension = (key: DimensionKey, exponent = 1): Dimension => createDimension({ [key]: exponent })
const derived = (values: Partial<Dimension>): Dimension => createDimension(values)
const length = (exponent = 1): Dimension => dimension('length', exponent)
const mass = (exponent = 1): Dimension => dimension('mass', exponent)
const time = (exponent = 1): Dimension => dimension('time', exponent)

const units = new Map<string, UnitDefinition>()

function register(
  aliases: string[],
  symbol: string,
  factor: number,
  dimension: Dimension,
  options: { caseSensitive?: boolean; offset?: number } = {},
): void {
  const definition = { symbol, factor, dimension, offset: options.offset }
  for (const alias of aliases) {
    units.set(alias, definition)
    if (!options.caseSensitive) units.set(alias.toLowerCase(), definition)
  }
}

register(['percent'], '%', 0.01, DIMENSIONLESS)

register(['mm', 'millimeter', 'millimeters', 'millimetre', 'millimetres'], 'mm', 0.001, length())
register(['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'], 'cm', 0.01, length())
register(['m', 'meter', 'meters', 'metre', 'metres'], 'm', 1, length())
register(['km', 'kilometer', 'kilometers', 'kilometre', 'kilometres'], 'km', 1_000, length())
register(['in', 'inch', 'inches'], 'in', 0.0254, length())
register(['ft', 'foot', 'feet'], 'ft', 0.3048, length())
register(['yd', 'yard', 'yards'], 'yd', 0.9144, length())
register(['mi', 'mile', 'miles'], 'mi', 1_609.344, length())

const area = length(2)
register(['mm2', 'mm²', 'squaremillimeter', 'squaremillimeters'], 'mm²', 0.000_001, area)
register(['cm2', 'cm²', 'squarecentimeter', 'squarecentimeters'], 'cm²', 0.000_1, area)
register(['m2', 'm²', 'sqm', 'squaremeter', 'squaremeters'], 'm²', 1, area)
register(['km2', 'km²', 'sqkm', 'squarekilometer', 'squarekilometers'], 'km²', 1_000_000, area)
register(['ft2', 'ft²', 'sqft', 'squarefoot', 'squarefeet'], 'ft²', 0.092_903_04, area)
register(['yd2', 'yd²', 'sqyd', 'squareyard', 'squareyards'], 'yd²', 0.836_127_36, area)
register(['acre', 'acres'], 'acre', 4_046.856_422_4, area)
register(['ha', 'hectare', 'hectares'], 'ha', 10_000, area)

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

register(['m3', 'm³', 'cubicmeter', 'cubicmeters'], 'm³', 1, volume)
register(['cm3', 'cm³', 'cc', 'cubiccentimeter', 'cubiccentimeters'], 'cm³', 0.000_001, volume)

const speed = derived({ length: 1, time: -1 })
register(['mps', 'm/s'], 'm/s', 1, speed)
register(['kph', 'kmph', 'km/h'], 'km/h', 1_000 / 3_600, speed)
register(['mph', 'mi/h'], 'mph', 1_609.344 / 3_600, speed)
register(['fps', 'ft/s'], 'ft/s', 0.3048, speed)
register(['knot', 'knots', 'kt'], 'kn', 1_852 / 3_600, speed)

const data = dimension('data')
register(['bit', 'bits'], 'bit', 1, data)
register(['kbit', 'kbits', 'kilobit', 'kilobits'], 'kbit', 1_000, data)
register(['Kbit', 'Kb'], 'Kbit', 1_000, data, { caseSensitive: true })
register(['mbit', 'mbits', 'megabit', 'megabits'], 'Mbit', 1_000_000, data)
register(['Mbit', 'Mb'], 'Mbit', 1_000_000, data, { caseSensitive: true })
register(['gbit', 'gbits', 'gigabit', 'gigabits'], 'Gbit', 1_000_000_000, data)
register(['Gbit', 'Gb'], 'Gbit', 1_000_000_000, data, { caseSensitive: true })
register(['tbit', 'tbits', 'terabit', 'terabits'], 'Tbit', 1_000_000_000_000, data)
register(['Tbit', 'Tb'], 'Tbit', 1_000_000_000_000, data, { caseSensitive: true })
register(['byte', 'bytes'], 'B', 8, data)
register(['B'], 'B', 8, data, { caseSensitive: true })
register(['KB'], 'KB', 8_000, data, { caseSensitive: true })
register(['MB'], 'MB', 8_000_000, data, { caseSensitive: true })
register(['GB'], 'GB', 8_000_000_000, data, { caseSensitive: true })
register(['TB'], 'TB', 8_000_000_000_000, data, { caseSensitive: true })
register(['kilobyte', 'kilobytes'], 'KB', 8_000, data)
register(['megabyte', 'megabytes'], 'MB', 8_000_000, data)
register(['gigabyte', 'gigabytes'], 'GB', 8_000_000_000, data)
register(['terabyte', 'terabytes'], 'TB', 8_000_000_000_000, data)
register(['KiB'], 'KiB', 8 * 1_024, data, { caseSensitive: true })
register(['MiB'], 'MiB', 8 * 1_024 ** 2, data, { caseSensitive: true })
register(['GiB'], 'GiB', 8 * 1_024 ** 3, data, { caseSensitive: true })
register(['TiB'], 'TiB', 8 * 1_024 ** 4, data, { caseSensitive: true })
register(['kibibyte', 'kibibytes'], 'KiB', 8 * 1_024, data)
register(['mebibyte', 'mebibytes'], 'MiB', 8 * 1_024 ** 2, data)
register(['gibibyte', 'gibibytes'], 'GiB', 8 * 1_024 ** 3, data)
register(['tebibyte', 'tebibytes'], 'TiB', 8 * 1_024 ** 4, data)

const dataRate = derived({ data: 1, time: -1 })
register(['kbps', 'Kbps'], 'kbps', 1_000, dataRate, { caseSensitive: true })
register(['Mbps'], 'Mbps', 1_000_000, dataRate, { caseSensitive: true })
register(['Gbps'], 'Gbps', 1_000_000_000, dataRate, { caseSensitive: true })
register(['MBps', 'MB/s'], 'MB/s', 8_000_000, dataRate, { caseSensitive: true })
register(['GBps', 'GB/s'], 'GB/s', 8_000_000_000, dataRate, { caseSensitive: true })

const temperature = dimension('temperature')
register(['K', 'kelvin'], 'K', 1, temperature, { caseSensitive: true })
register(['C', '°C'], '°C', 1, temperature, { caseSensitive: true, offset: 273.15 })
register(['celsius'], '°C', 1, temperature, { offset: 273.15 })
register(['F', '°F'], '°F', 5 / 9, temperature, { caseSensitive: true, offset: 255.372_222_222_222_2 })
register(['fahrenheit'], '°F', 5 / 9, temperature, { offset: 255.372_222_222_222_2 })

const angle = dimension('angle')
register(['rad', 'radian', 'radians'], 'rad', 1, angle)
register(['deg', 'degree', 'degrees', '°'], 'deg', Math.PI / 180, angle)
register(['turn', 'turns', 'revolution', 'revolutions'], 'turn', Math.PI * 2, angle)

const frequency = time(-1)
register(['Hz', 'hz', 'hertz'], 'Hz', 1, frequency)
register(['kHz', 'khz', 'kilohertz'], 'kHz', 1_000, frequency)
register(['MHz', 'mhz', 'megahertz'], 'MHz', 1_000_000, frequency)
register(['GHz', 'ghz', 'gigahertz'], 'GHz', 1_000_000_000, frequency)

const current = dimension('current')
register(['A', 'amp', 'amps', 'ampere', 'amperes'], 'A', 1, current, { caseSensitive: true })
register(['mA', 'milliamp', 'milliamps'], 'mA', 0.001, current, { caseSensitive: true })
register(['kA', 'kiloamp', 'kiloamps'], 'kA', 1_000, current, { caseSensitive: true })

const energy = derived({ mass: 1, length: 2, time: -2 })
register(['J', 'joule', 'joules'], 'J', 1, energy, { caseSensitive: true })
register(['kJ', 'kilojoule', 'kilojoules'], 'kJ', 1_000, energy, { caseSensitive: true })
register(['MJ', 'megajoule', 'megajoules'], 'MJ', 1_000_000, energy, { caseSensitive: true })
register(['Wh', 'watthour', 'watthours'], 'Wh', 3_600, energy, { caseSensitive: true })
register(['kWh', 'kilowatthour', 'kilowatthours'], 'kWh', 3_600_000, energy, { caseSensitive: true })
register(['MWh', 'megawatthour', 'megawatthours'], 'MWh', 3_600_000_000, energy, { caseSensitive: true })
register(['cal', 'calorie', 'calories'], 'cal', 4.184, energy)
register(['kcal', 'kilocalorie', 'kilocalories'], 'kcal', 4_184, energy)
register(['BTU', 'btu'], 'BTU', 1_055.055_852_62, energy)

const power = derived({ mass: 1, length: 2, time: -3 })
register(['W', 'watt', 'watts'], 'W', 1, power, { caseSensitive: true })
register(['kW', 'kilowatt', 'kilowatts'], 'kW', 1_000, power, { caseSensitive: true })
register(['MW', 'megawatt', 'megawatts'], 'MW', 1_000_000, power, { caseSensitive: true })
register(['GW', 'gigawatt', 'gigawatts'], 'GW', 1_000_000_000, power, { caseSensitive: true })
register(['hp', 'horsepower'], 'hp', 745.699_871_582_270_2, power)

const voltage = derived({ mass: 1, length: 2, time: -3, current: -1 })
register(['V', 'volt', 'volts'], 'V', 1, voltage, { caseSensitive: true })
register(['mV', 'millivolt', 'millivolts'], 'mV', 0.001, voltage, { caseSensitive: true })
register(['kV', 'kilovolt', 'kilovolts'], 'kV', 1_000, voltage, { caseSensitive: true })

const charge = derived({ current: 1, time: 1 })
register(['coulomb', 'coulombs'], 'C', 1, charge)
register(['Ah', 'amphour', 'amphours'], 'Ah', 3_600, charge, { caseSensitive: true })
register(['mAh'], 'mAh', 3.6, charge, { caseSensitive: true })

const resistance = derived({ mass: 1, length: 2, time: -3, current: -2 })
register(['ohm', 'ohms', 'Ω'], 'Ω', 1, resistance)
register(['kohm', 'kΩ'], 'kΩ', 1_000, resistance)
register(['Mohm', 'MΩ'], 'MΩ', 1_000_000, resistance, { caseSensitive: true })

const pressure = derived({ mass: 1, length: -1, time: -2 })
register(['Pa', 'pascal', 'pascals'], 'Pa', 1, pressure, { caseSensitive: true })
register(['hPa', 'hectopascal', 'hectopascals'], 'hPa', 100, pressure, { caseSensitive: true })
register(['kPa', 'kilopascal', 'kilopascals'], 'kPa', 1_000, pressure, { caseSensitive: true })
register(['MPa', 'megapascal', 'megapascals'], 'MPa', 1_000_000, pressure, { caseSensitive: true })
register(['bar', 'bars'], 'bar', 100_000, pressure)
register(['mbar'], 'mbar', 100, pressure)
register(['psi'], 'psi', 6_894.757_293_168, pressure)
register(['atm', 'atmosphere', 'atmospheres'], 'atm', 101_325, pressure)
register(['torr', 'mmHg'], 'torr', 133.322_368_421, pressure)

export const UNIT_COMPLETION_NAMES: readonly string[] = Object.freeze([
  'percent',
  'mm', 'cm', 'm', 'km', 'in', 'ft', 'yd', 'miles',
  'mm²', 'cm²', 'm²', 'km²', 'ft²', 'acre', 'ha',
  'mL', 'liter', 'm³', 'gallon',
  'mg', 'g', 'kg', 'pounds', 'tonnes',
  'ms', 'seconds', 'minutes', 'hours', 'days', 'weeks', 'months', 'years',
  'm/s', 'km/h', 'mph', 'knots',
  'bit', 'byte', 'KB', 'MB', 'GB', 'TB', 'KiB', 'MiB', 'GiB',
  'kbps', 'Mbps', 'Gbps', 'MB/s', 'GB/s',
  'C', 'F', 'K',
  'deg', 'rad', 'turn',
  'Hz', 'kHz', 'MHz', 'GHz',
  'A', 'mA', 'kA', 'V', 'mV', 'kV', 'ohm', 'kΩ', 'Ah', 'mAh',
  'W', 'kW', 'MW', 'GW', 'hp',
  'J', 'kJ', 'MJ', 'Wh', 'kWh', 'MWh', 'cal', 'kcal', 'BTU',
  'Pa', 'hPa', 'kPa', 'MPa', 'bar', 'psi', 'atm', 'torr',
])

export const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  '$': 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₹': 'INR',
  '₩': 'KRW',
  '₽': 'RUB',
  '₪': 'ILS'
})

export const DEFAULT_CURRENCY_RATES_PER_USD: Readonly<Record<string, number>> = Object.freeze({
  "EUR": 0.867980210051211,
  "AED": 3.672597864768684,
  "AFN": 65.71651766339728,
  "ALL": 80.93915458727541,
  "AMD": 365.6974220987762,
  "ANG": 1.7900355871886122,
  "AOA": 916.7259786476869,
  "ARS": 1491.7628678066142,
  "AUD": 1.4262650811561497,
  "AWG": 1.7897751931255967,
  "AZN": 1.698897665133235,
  "BAM": 1.6975956948181583,
  "BBD": 2.0366287648641612,
  "BDT": 123.48754448398579,
  "BHD": 0.37601770679628505,
  "BIF": 2993.8807395191393,
  "BMD": 1,
  "BND": 1.2827011544136795,
  "BOB": 12.096692995399707,
  "BRL": 5.080635361513758,
  "BSD": 1.0121517229407169,
  "BTN": 95.32158666782398,
  "BWP": 13.61947747591355,
  "BYN": 2.916934293898099,
  "BZD": 2.0363683708011457,
  "CAD": 1.4040447877788387,
  "CDF": 2258.354309521743,
  "CHF": 0.8093307872580505,
  "CLP": 925.1714260914853,
  "CNH": 6.749934901484247,
  "CNY": 6.750542487631283,
  "COP": 3228.443711483378,
  "CRC": 451.46254665393633,
  "CUP": 24.000520788126032,
  "CVE": 95.70349796024652,
  "CZK": 21.014668865549865,
  "DJF": 176.80756878743165,
  "DKK": 6.489974828573909,
  "DOP": 59.26395278187658,
  "DZD": 132.94852877354396,
  "EGP": 50.273413766166136,
  "ERN": 15.290512976304141,
  "ETB": 160.0034719208402,
  "FJD": 2.2264560368023614,
  "FKP": 0.7435378873361688,
  "GBP": 0.7435378873361688,
  "GEL": 2.6186962937245033,
  "GGP": 0.7435378873361688,
  "GHS": 11.63423313948442,
  "GIP": 0.7531637878656368,
  "GMD": 72.14651505945666,
  "GNF": 8749.240517316206,
  "GTQ": 7.608974915371929,
  "GYD": 212.14304313861646,
  "HKD": 7.84983942366114,
  "HNL": 26.75722593524868,
  "HTG": 130.29250933078728,
  "HUF": 315.62364378092184,
  "IDR": 18002.777536672165,
  "ILS": 3.0421838382084894,
  "IMP": 0.7435378873361688,
  "INR": 95.32158666782398,
  "IQD": 1308.8360385383214,
  "IRR": 1365187.0497352662,
  "ISK": 123.30526863987502,
  "JEP": 0.7435378873361688,
  "JMD": 156.42739345542924,
  "JOD": 0.7090269941845326,
  "JPY": 157.46896970749066,
  "KES": 129.18149466192173,
  "KGS": 87.39692735005643,
  "KHR": 4051.228191997223,
  "KMF": 427.42817463761827,
  "KPW": 129.99739605936986,
  "KRW": 1429.4158493186355,
  "KWD": 0.30820241298498396,
  "KYD": 0.837218991406996,
  "KZT": 473.92587449006163,
  "LAK": 22529.29433208923,
  "LBP": 90077.25023869457,
  "LKR": 336.44648902005036,
  "LRD": 181.09539102508464,
  "LSL": 16.44605502994532,
  "LYD": 6.373839076469057,
  "MAD": 9.324537800538149,
  "MDL": 17.457685964760003,
  "MGA": 4298.724069091226,
  "MKD": 53.55351097994966,
  "MMK": 2097.2311431299368,
  "MNT": 3593.1429563405954,
  "MOP": 8.08540925266904,
  "MRO": 39.57208575644476,
  "MRU": 40.037323149032204,
  "MUR": 47.03845152330527,
  "MVR": 15.350664004860691,
  "MWK": 1736.8891589271766,
  "MXN": 17.31221248155542,
  "MYR": 4.092873882475479,
  "MZN": 63.4389375922229,
  "NAD": 16.48103463241038,
  "NGN": 1363.353875531638,
  "NIO": 36.709487023695864,
  "NOK": 9.535804183664613,
  "NPR": 152.5388421143998,
  "NZD": 1.702282787952435,
  "OMR": 0.3845152330526864,
  "PAB": 0.9973092613488413,
  "PEN": 3.392674247027168,
  "PGK": 4.414286954257443,
  "PHP": 61.04678413332176,
  "PKR": 278.5522090096346,
  "PLN": 3.7392587449006163,
  "PYG": 5963.024043051819,
  "QAR": 3.6401354049127685,
  "RON": 4.556982900789862,
  "RSD": 101.92691606631371,
  "RUB": 80.27080982553599,
  "RWF": 1469.1085843242774,
  "SAR": 3.7501084975262566,
  "SBD": 8.047738911552818,
  "SCR": 14.422619564273935,
  "SDG": 599.3750542487631,
  "SEK": 9.546393542227237,
  "SGD": 1.2827011544136795,
  "SHP": 0.7435378873361688,
  "SLE": 24.06214738303967,
  "SOS": 570.2629980036455,
  "SRD": 37.82136967277146,
  "SSP": 5061.192604808611,
  "STN": 21.306310216127073,
  "SVC": 8.73083933686312,
  "SYP": 121.81234267858694,
  "SZL": 16.45065532505859,
  "THB": 33.3694991754188,
  "TJS": 9.2321847061887,
  "TMT": 3.500130197031508,
  "TND": 2.9369846367502825,
  "TOP": 2.3642912941584933,
  "TRY": 47.54795590660533,
  "TTD": 6.746983768770073,
  "TWD": 32.383473656800625,
  "TZS": 2639.883690651853,
  "UAH": 44.750455689610284,
  "UGX": 3741.211700373232,
  "USD": 1,
  "UYU": 40.19095564621127,
  "UZS": 11977.25891849666,
  "VES": 747.3309608540926,
  "VND": 26209.530422706364,
  "VUV": 117.78491450394931,
  "WST": 2.709400225674855,
  "XAF": 569.3602985851924,
  "XAG": 0.01725544657581807,
  "XAU": 0.00024303445881433902,
  "XCD": 2.748198941064144,
  "XCG": 1.7881260307264994,
  "XDR": 0.7324451002517143,
  "XOF": 569.3602985851924,
  "XPD": 0.0007811821890460898,
  "XPF": 103.59343806961202,
  "XPT": 0.0006075861470358476,
  "YER": 237.89601597083586,
  "ZAR": 16.47591354917108,
  "ZMW": 18.93151636142696,
  "ZWG": 26.594913635969103
})


export const CURRENCY_CODES = new Set(Object.keys(DEFAULT_CURRENCY_RATES_PER_USD))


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
    value: unit.factor + (unit.offset ?? 0),
    dimension: { ...unit.dimension },
    displayUnit: { symbol: unit.symbol, factor: unit.factor, offset: unit.offset },
    isUnitLiteral: true,
  }
}

// Custom base dimensions are local to the value, never registered globally.
function dimensionKeys(left: Dimension, right: Dimension): readonly DimensionKey[] {
  const keys = Object.keys(left) as DimensionKey[]
  const otherKeys = Object.keys(right) as DimensionKey[]
  if (keys.length === DIMENSION_KEYS.length && otherKeys.length === DIMENSION_KEYS.length) return DIMENSION_KEYS
  return [...new Set([...keys, ...otherKeys])]
}

export function addDimensions(left: Dimension, right: Dimension): Dimension {
  return Object.fromEntries(dimensionKeys(left, right).map(key => [key, (left[key] ?? 0) + (right[key] ?? 0)])) as Dimension
}

export function subtractDimensions(left: Dimension, right: Dimension): Dimension {
  return Object.fromEntries(dimensionKeys(left, right).map(key => [key, (left[key] ?? 0) - (right[key] ?? 0)])) as Dimension
}

export function scaleDimension(dimension: Dimension, exponent: number): Dimension {
  return Object.fromEntries(Object.entries(dimension).map(([key, power]) => [key, power * exponent])) as Dimension
}

export function dimensionsEqual(left: Dimension, right: Dimension): boolean {
  return dimensionKeys(left, right).every(key => (left[key] ?? 0) === (right[key] ?? 0))
}

export function isDimensionless(dimension: Dimension): boolean {
  return dimensionsEqual(dimension, DIMENSIONLESS)
}
