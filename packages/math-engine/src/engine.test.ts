import assert from 'node:assert/strict'
import test from 'node:test'

import {
  analyzeFunctionGraph,
  BUILTIN_FUNCTION_NAMES,
  getCompatibleConversionCompletions,
  getLanguageCompletions,
  MathDocument,
  changeParameter,
  mergePreview,
  parameterOf,
  renameVariable,
  seekGoal,
  tokenizeForHighlighting,
} from './index.ts'

function hasFeatureNear(
  features: ReturnType<typeof analyzeFunctionGraph>['features'],
  kind: Parameters<typeof features[number]['kinds']['includes']>[0],
  x: number,
  y: number,
  tolerance = 0.02,
): boolean {
  return features.some(
    (feature) =>
      feature.kinds.includes(kind) &&
      Math.abs(feature.x - x) <= tolerance &&
      Math.abs(feature.y - y) <= tolerance,
  )
}

function evaluate(source: string): string[] {
  return new MathDocument(source).getSnapshot().lines.map((line) => line.error ?? line.formatted)
}

test('detects important points for function graphs', () => {
  const quadratic = analyzeFunctionGraph((x) => x * x - 4, -5, 5)
  assert.ok(hasFeatureNear(quadratic.features, 'root', -2, 0))
  assert.ok(hasFeatureNear(quadratic.features, 'root', 2, 0))
  assert.ok(hasFeatureNear(quadratic.features, 'local-minimum', 0, -4))
  assert.ok(hasFeatureNear(quadratic.features, 'y-intercept', 0, -4))

  const cubic = analyzeFunctionGraph((x) => x ** 3 - 3 * x, -3, 3)
  assert.ok(hasFeatureNear(cubic.features, 'local-maximum', -1, 2))
  assert.ok(hasFeatureNear(cubic.features, 'local-minimum', 1, -2))
  assert.ok(hasFeatureNear(cubic.features, 'inflection', 0, 0))
  assert.ok(hasFeatureNear(cubic.features, 'root', 0, 0))
  assert.ok(hasFeatureNear(cubic.features, 'y-intercept', 0, 0))
})

test('does not mistake discontinuities for roots', () => {
  const reciprocal = analyzeFunctionGraph((x) => 1 / x, -2, 2)
  assert.equal(reciprocal.features.some((feature) => feature.kinds.includes('root')), false)
})

test('evaluates arithmetic with standard precedence and constants', () => {
  const results = evaluate(['2 + 3 * 4', '(2 + 3) * 4', '2^3^2', '5!', 'round(pi, 4)'].join('\n'))
  assert.deepEqual(results, ['14', '20', '512', '120', '3.1416'])
})

test('supports binary and hexadecimal number literals', () => {
  const results = evaluate([
    '0b1010',
    '0B1111 + 1',
    '0b1111_0000',
    '0xFF',
    '0X10 + 0b10',
    '0xFF_FF',
    'and(0b1100, 0b1010)',
    'leftShift(0x01, 4)',
    '0b10kg to g',
  ].join('\n'))

  assert.deepEqual(results, ['10', '16', '240', '255', '18', '65,535', '8', '16', '2,000 g'])
  assert.match(evaluate('0b102')[0]!, /Invalid binary literal/)
  assert.match(evaluate('0xGG')[0]!, /Invalid hexadecimal literal/)

  const highlighted = tokenizeForHighlighting('mask = 0b1111_0000 | color = 0xFF00AA')
    .filter((token) => token.kind === 'number')
    .map((token) => token.value)
  assert.deepEqual(highlighted, ['0b1111_0000', '0xFF00AA'])
})

test('resolves variables and applies leading operators to the previous result', () => {
  const results = evaluate(['a = 100', 'b = 50', '', 'a - b', '* 5', '+ 10'].join('\n'))
  assert.deepEqual(results, ['100', '50', '', '50', '250', '260'])
  assert.equal(evaluate('-5')[0], '-5')
})

test('converts metric, imperial, volume, mass, and speed units', () => {
  const results = evaluate([
    '100km to m',
    '100km to miles',
    '120km/h to mph',
    '2 liters to ml',
    '10 pounds to kg',
    '1 month to days',
  ].join('\n'))

  assert.equal(results[0], '100,000 m')
  assert.match(results[1]!, /^62\.137119/)
  assert.match(results[2]!, /^74\.564543/)
  assert.equal(results[3], '2,000 mL')
  assert.match(results[4]!, /^4\.5359237 kg$/)
  assert.match(results[5]!, /^30\.436875 day$/)
})

test('derives compound units dynamically', () => {
  const document = new MathDocument(
    [
      'distance = 450 km',
      'time = 4.5 h',
      'distance / time',
      'download = 20 GB',
      'speed = 100 Mbps',
      'download / speed',
      'voltage = 230 V',
      'current = 10 A',
      'voltage * current',
      'price = 120 EUR/month',
      'price to USD/year',
    ].join('\n'),
    { currencyRates: { USD: 1, EUR: 0.5 } },
  )

  assert.deepEqual(
    document.getSnapshot().lines.map((line) => line.error ?? line.formatted),
    [
      '450 km',
      '4.5 h',
      '100 km/h',
      '20 GB',
      '100 Mbps',
      '26 min 40 sec',
      '230 V',
      '10 A',
      '2.3 kW',
      '120 EUR/month',
      '2,880 USD/year',
    ],
  )
})

test('binds adjacent quantities in a divisor before applying division', () => {
  const results = evaluate([
    '20 GB / 100 Mbps',
    '20GB / 100Mbps',
    '20 GB / (100 Mbps)',
    '450 km / 4.5 h',
    '230 V / 10 A',
  ].join('\n'))

  assert.deepEqual(results, [
    '26 min 40 sec',
    '26 min 40 sec',
    '26 min 40 sec',
    '100 km/h',
    '23 Ω',
  ])
})

test('supports data, temperature, pressure, angle, frequency, and energy units', () => {
  const results = evaluate(
    [
      '1 GB to MB',
      '8 bit to byte',
      '100 MB/s to Mbps',
      '0 C to F',
      '32 F to C',
      '273.15 K to C',
      '1 bar to kPa',
      '180 deg to rad',
      'sin(90 deg)',
      '1000 / seconds',
      '2 GHz to MHz',
      '1 kWh to MJ',
      '230 V / (10 A)',
    ].join('\n'),
  )

  assert.deepEqual(results, [
    '1,000 MB',
    '1 B',
    '800 Mbps',
    '32 °F',
    '0 °C',
    '0 °C',
    '100 kPa',
    '3.1415926536 rad',
    '1',
    '1 kHz',
    '2,000 MHz',
    '3.6 MJ',
    '23 Ω',
  ])
})

test('provides geometry helpers with dimensional results', () => {
  const results = evaluate(
    [
      'area(3m, 4m)',
      'squareArea(5m)',
      'triangleArea(3m, 4m)',
      'circleArea(1m)',
      'perimeter(3m, 4m)',
      'circumference(1m)',
      'volume(2m, 3m, 4m)',
      'sphereVolume(1m)',
      'cylinderVolume(1m, 2m)',
    ].join('\n'),
  )

  assert.deepEqual(results, [
    '12 m²',
    '25 m²',
    '6 m²',
    '3.1415926536 m²',
    '14 m',
    '6.2831853072 m',
    '24 m³',
    '4.1887902048 m³',
    '6.2831853072 m³',
  ])
})

test('lists only compatible units after a conversion keyword', () => {
  const distance = new MathDocument('100 km').getSnapshot().lines[0]!.value!
  const distanceTargets = getCompatibleConversionCompletions(distance).map(({ label }) => label)
  assert.ok(distanceTargets.includes('m'))
  assert.ok(distanceTargets.includes('miles'))
  assert.ok(!distanceTargets.includes('kg'))

  const dataRate = new MathDocument('100 MB/s').getSnapshot().lines[0]!.value!
  const dataRateTargets = getCompatibleConversionCompletions(dataRate).map(({ label }) => label)
  assert.ok(dataRateTargets.includes('Mbps'))
  assert.ok(dataRateTargets.includes('GB/s'))
  assert.ok(!dataRateTargets.includes('km/h'))
})

test('evaluates currencies with symbols and ISO codes', () => {
  const document = new MathDocument(
    ['100€ to USD', '$100 to EUR', '25 GBP + 10 GBP'].join('\n'),
    { currencyRates: { USD: 1, EUR: 0.92, GBP: 0.79 } },
  )
  const results = document.getSnapshot().lines.map((line) => line.error ?? line.formatted)
  assert.equal(results[0], '108.6956521739 USD')
  assert.equal(results[1], '92 EUR')
  assert.equal(results[2], '35 GBP')
})

test('uses the first currency for mixed currency and scalar arithmetic', () => {
  const document = new MathDocument(
    [
      '10 EUR + 5',
      '10 EUR + 5 USD',
      '10 EUR + 5 USD + 5 GBP',
      '5 + 10 EUR',
      '20 USD - 5 EUR',
      '5 - 10 EUR',
      '10 EUR + 5m',
    ].join('\n'),
    { currencyRates: { USD: 1, EUR: 0.5, GBP: 0.25 } },
  )

  assert.deepEqual(
    document.getSnapshot().lines.map((line) => line.error ?? line.formatted),
    ['15 EUR', '12.5 EUR', '22.5 EUR', '15 EUR', '10 USD', '-5 EUR', 'Expected a unitless number'],
  )
})

test('updates only currency-dependent lines when exchange rates change', () => {
  const document = new MathDocument(
    ['amount = 100 USD', 'amount to EUR', 'distance = 10m', 'distance to cm'].join('\n'),
    { currencyRates: { USD: 1, EUR: 0.5 } },
  )
  const next = document.setCurrencyRates({ USD: 1, EUR: 0.8 })

  assert.deepEqual(
    next.lines.map((line) => line.error ?? line.formatted),
    ['100 USD', '80 EUR', '10 m', '1,000 cm'],
  )
  assert.equal(next.stats.parsedLines, 0)
  assert.equal(next.stats.recalculatedLines, 2)
  assert.ok(next.stats.cachedLines >= 2)
})

test('supports date arithmetic and date differences', () => {
  const document = new MathDocument(
    ['today + 30 days', '2026-08-03 - 2026-06-01', 'today + 1 month'].join('\n'),
    { now: () => new Date(2026, 7, 4, 12) },
  )
  const results = document.getSnapshot().lines.map((line) => line.error ?? line.formatted)
  assert.deepEqual(results, ['2026-09-03', '63 day', '2026-09-04'])
})

test('supports precise date-times and incrementally refreshes live time expressions', () => {
  let current = new Date(2026, 6, 15, 10, 25, 30, 123)
  const document = new MathDocument(
    ['staticValue = 42', 'past = now - 1h', 'past + 1s'].join('\n'),
    { now: () => new Date(current) },
  )

  assert.deepEqual(
    document.getSnapshot().lines.map((line) => line.error ?? line.formatted),
    ['42', '2026-07-15T09:25:30', '2026-07-15T09:25:31'],
  )
  assert.equal(document.getTimeRefreshInterval(), 1_000)

  current = new Date(2026, 6, 15, 10, 25, 31, 373)
  const refreshed = document.refreshTime()
  assert.deepEqual(
    refreshed.lines.map((line) => line.error ?? line.formatted),
    ['42', '2026-07-15T09:25:31', '2026-07-15T09:25:32'],
  )
  assert.equal(refreshed.stats.parsedLines, 0)
  assert.equal(refreshed.stats.recalculatedLines, 2)
  assert.ok(refreshed.stats.cachedLines >= 1)

  const millisecondDocument = new MathDocument('now - 1ms', {
    now: () => new Date(2026, 6, 15, 10, 25, 30, 123),
  })
  assert.equal(millisecondDocument.getSnapshot().lines[0]!.formatted, '2026-07-15T10:25:30.122')
  assert.equal(millisecondDocument.getTimeRefreshInterval(), 50)

  assert.deepEqual(evaluate([
    '2026-07-15T10:25',
    '2026-07-15T10:25:30',
    '2026-07-15T10:25:30.125',
  ].join('\n')), [
    '2026-07-15T10:25',
    '2026-07-15T10:25:30',
    '2026-07-15T10:25:30.125',
  ])
  assert.deepEqual(tokenizeForHighlighting('at = 2026-07-15T10:25').at(-1), {
    kind: 'date',
    value: '2026-07-15T10:25',
  })
})

test('supports percentages without replacing modulo arithmetic', () => {
  assert.deepEqual(evaluate([
    '100 + 21%',
    '100 - 21%',
    '50% + 10%',
    '10 % 3',
    '10%3',
  ].join('\n')), ['121%', '79%', '60%', '1', '1'])
  assert.deepEqual(tokenizeForHighlighting('100 + 21 %').at(-1), {
    kind: 'unit',
    value: '%',
  })
})

test('preserves currencies and units in rounding helpers', () => {
  assert.deepEqual(evaluate([
    'round(10€)',
    'round(10.6 EUR)',
    'round(10.567 USD, 2)',
    'floor(10.9 GBP)',
    'ceil(10.1m)',
    'trunc(-10.9kg)',
    'abs(-10.5 EUR)',
    'sign(-10 EUR)',
    'roundTo(10.567 EUR, 2)',
    'floorTo(10.567m, 2)',
    'ceilTo(10.561kg, 2)',
    'significant(1234.56m, 3)',
    'precision(1.23456kg, 3)',
  ].join('\n')), [
    '10 EUR',
    '11 EUR',
    '10.57 USD',
    '10 GBP',
    '11 m',
    '-10 kg',
    '10.5 EUR',
    '-1',
    '10.57 EUR',
    '10.56 m',
    '10.57 kg',
    '1,230 m',
    '1.235 kg',
  ])
})

test('allows unit words as variables while keeping adjacent unit syntax', () => {
  assert.deepEqual(evaluate([
    'hours = 7',
    'years = 2',
    'hours + years',
    '5 hours',
    '3 years',
  ].join('\n')), ['7', '2', '9', '5 h', '3 year'])
})

test('normalizes repeated units and places currency first in compound products', () => {
  const document = new MathDocument(
    ['a = 10m', 'b = 5m', 'a*b*450€'].join('\n'),
    { currencyRates: { USD: 1, EUR: 1 } },
  )
  assert.equal(document.getSnapshot().lines[2]!.formatted, '22,500 EUR·m²')
})

test('supports user-defined and predefined functions', () => {
  const results = evaluate([
    'factor = 10',
    'f(x) = factor * x',
    'f(5)',
    'sqrt(144)',
    'min(8, 3, 10)',
    'max(8, 3, 10)',
    'avg(2, 4, 9)',
  ].join('\n'))
  assert.deepEqual(results, ['10', 'ƒ f(x)', '50', '12', '3', '10', '5'])
})

test('supports scientific calculator functions', () => {
  const results = evaluate([
    'cbrt(27)',
    'root(81, 4)',
    'square(5)',
    'cube(3)',
    'inv(4)',
    'trunc(-3.8)',
    'sign(-9m)',
    'clamp(12, 0, 10)',
    'sec(0)',
    'csc(pi / 2)',
    'cot(pi / 4)',
    'asec(2) to deg',
    'acsc(2) to deg',
    'acot(1) to deg',
    'sinh(0)',
    'cosh(0)',
    'tanh(0)',
    'asinh(0)',
    'acosh(1)',
    'atanh(0)',
    'atan2(1, 1) to deg',
    'log10(1000)',
    'log2(32)',
    'log1p(0)',
    'expm1(0)',
    'hypot(3m, 4m)',
    'gcd(-48, 18)',
    'lcm(48, 18)',
    'mod(17, 5)',
    'factorial(6)',
    'comb(5, 2)',
    'perm(5, 2)',
    'nCr(5, 2)',
    'nPr(5, 2)',
    'cbrt([1, 8, 27])',
  ].join('\n'))

  assert.deepEqual(results, [
    '3',
    '3',
    '25',
    '27',
    '0.25',
    '-3',
    '-1',
    '10',
    '1',
    '1',
    '1',
    '60 deg',
    '30 deg',
    '45 deg',
    '0',
    '1',
    '0',
    '0',
    '0',
    '0',
    '45 deg',
    '3',
    '5',
    '0',
    '0',
    '5 m',
    '6',
    '144',
    '2',
    '720',
    '10',
    '20',
    '10',
    '20',
    '[1, 2, 3]',
  ])
})

test('validates scientific function domains and dimensions', () => {
  const results = evaluate([
    'root(-16, 2)',
    'root(16, 3m)',
    'hypot(3m, 4s)',
    'comb(4, 5)',
  ].join('\n'))

  assert.match(results[0]!, /undefined for negative real numbers/)
  assert.match(results[1]!, /unitless integer/)
  assert.equal(results[2], 'Incompatible dimensions')
  assert.match(results[3]!, /Selection must be an integer/)
})

test('supports extended trigonometry, logarithms, and scalar utilities', () => {
  const results = evaluate([
    'pow2(5)',
    'pow10(3)',
    'exp2(5)',
    'sinc(0)',
    'versin(0)',
    'coversin(pi / 2)',
    'haversin(pi)',
    'exsec(0)',
    'logBase(81, 3)',
    'ilogb(17)',
    'modPositive(-3, 5)',
    'roundTo(1.235, 2)',
    'floorTo(1.239, 2)',
    'ceilTo(1.231, 2)',
    'significant(1234.56, 3)',
    'precision(1.23456, 3)',
    'clamp01(1.5)',
    'wrap(370, 0, 360)',
    'snap(13, 5)',
    'degToRad(180)',
    'radToDeg(pi)',
    'gradToRad(200)',
    'radToGrad(pi)',
  ].join('\n'))

  assert.deepEqual(results, [
    '25', '1,000', '32', '1', '0', '0', '1', '0', '4', '4', '2',
    '1.24', '1.23', '1.24', '1,230', '1.235', '1', '10', '15',
    '3.1415926536 rad', '180', '3.1415926536 rad', '200',
  ])
})

test('supports number theory and statistics helpers', () => {
  const results = evaluate([
    'isPrime(97)',
    'nextPrime(97)',
    'prevPrime(97)',
    'primeFactors(360)',
    'divisors(12)',
    'numDivisors(12)',
    'sumDivisors(12)',
    'totient(12)',
    'mobius(30)',
    'isEven(12)',
    'isOdd(13)',
    'isMultiple(21, 7)',
    'median([1, 8, 3, 4])',
    'mode([1, 2, 2, 3, 3])',
    'variance([1, 2, 3])',
    'sampleVariance([1, 2, 3])',
    'stddev([2, 2, 2])',
    'range(1, 6, 2)',
    'quartile([1, 2, 3, 4, 5], 2)',
    'iqr([1, 2, 3, 4, 5])',
    'percentile([1, 2, 3, 4, 5], 75)',
    'zscore([1, 2, 3], 2)',
    'covariance([1, 2, 3], [2, 4, 6])',
    'correlation([1, 2, 3], [2, 4, 6])',
    'geometricMean([1, 4, 16])',
    'harmonicMean([1, 2, 4])',
    'weightedMean([10, 20], [1, 3])',
    'rms([3, 4])',
    'mad([1, 2, 100])',
  ].join('\n'))

  assert.deepEqual(results, [
    '1', '101', '89', '[2, 2, 2, 3, 3, 5]', '[1, 2, 3, 4, 6, 12]',
    '6', '28', '4', '-1', '1', '1', '1', '3.5', '[2, 3]',
    '0.6666666667', '1', '0', '[1, 3, 5]', '3', '2', '4', '0',
    '1.3333333333', '1', '4', '1.7142857143', '17.5', '3.5355339059', '1',
  ])
})

test('supports fractions and complex numbers', () => {
  const results = evaluate([
    'fraction(6, 8)',
    'fraction(1, 2) + fraction(1, 3)',
    'decimalToFraction(0.125)',
    'numerator(fraction(6, 8))',
    'denominator(fraction(6, 8))',
    'mixedFraction(fraction(7, 3))',
    'rect(3, 4)',
    'real(rect(3, 4))',
    'imag(rect(3, 4))',
    'conj(rect(3, 4))',
    'arg(rect(0, 1)) to deg',
    'complexAbs(rect(3, 4))',
    'polar(2, 0)',
  ].join('\n'))

  assert.deepEqual(results, [
    '3/4', '5/6', '1/8', '3', '4', '[2, 1/3]', '3 + 4i',
    '3', '4', '3 - 4i', '90 deg', '5', '2',
  ])
})

test('supports polynomial and numerical analysis helpers', () => {
  const results = evaluate([
    'f(x) = x^2 - 4',
    'evaluatePolynomial([1, 0, -4], 3)',
    'quadratic(1, 0, -4)',
    'roots([1, 0, -4])',
    'derivative(f, 3)',
    'integral(f, 0, 2)',
    'limit(f, 2)',
    'newton(f, 3)',
    'bisect(f, 0, 3)',
    'secant(f, 0, 3)',
    'solve(f, 3)',
    'diff([1, 4, 9, 16])',
    'interpolate([0, 10], [0, 100], 2.5)',
  ].join('\n'))

  assert.equal(results[0], 'ƒ f(x)')
  assert.equal(results[1], '5')
  assert.equal(results[2], '[-2, 2]')
  assert.equal(results[3], '[-2, 2]')
  assert.match(results[4]!, /^6(?:\.0+)?$/)
  assert.match(results[5]!, /^-5\.333333/)
  assert.equal(results[6], '0')
  assert.match(results[7]!, /^2(?:\.0+)?$/)
  assert.match(results[8]!, /^2(?:\.0+)?$/)
  assert.match(results[9]!, /^2(?:\.0+)?$/)
  assert.match(results[10]!, /^2(?:\.0+)?$/)
  assert.equal(results[11], '[3, 5, 7]')
  assert.equal(results[12], '25')
})

test('supports extended geometry, vectors, and matrices', () => {
  const results = evaluate([
    'rectangleArea(3m, 4m)',
    'ellipseArea(2m, 3m)',
    'trapezoidArea(2m, 4m, 3m)',
    'sectorArea(2m, 90deg)',
    'polygonArea([[0m, 0m], [4m, 0m], [4m, 3m]])',
    'cubeVolume(3m)',
    'coneVolume(2m, 3m)',
    'pyramidVolume(12m^2, 3m)',
    'prismVolume(12m^2, 3m)',
    'distance2D([0m, 0m], [3m, 4m])',
    'midpoint([0, 2], [4, 6])',
    'dot([1, 2, 3], [4, 5, 6])',
    'cross([1, 0, 0], [0, 1, 0])',
    'magnitude([3, 4])',
    'normalize([3, 4])',
    'angleBetween([1, 0], [0, 1]) to deg',
    'projection([2, 2], [1, 0])',
    'det([[1, 2], [3, 4]])',
    'transpose([[1, 2], [3, 4]])',
    'trace([[1, 2], [3, 4]])',
    'rank([[1, 2], [2, 4]])',
    'identity(2)',
    'multiplyMatrix([[1, 2]], [[3], [4]])',
    'addMatrix([[1, 2]], [[3, 4]])',
    'inverseMatrix([[1, 0], [0, 2]])',
  ].join('\n'))

  assert.equal(results[0], '12 m²')
  assert.match(results[1]!, /^18\.849555/)
  assert.equal(results[2], '9 m²')
  assert.match(results[3]!, /^3\.141592/)
  assert.equal(results[4], '6 m²')
  assert.equal(results[5], '27 m³')
  assert.match(results[6]!, /^12\.56637/)
  assert.equal(results[7], '12 m³')
  assert.equal(results[8], '36 m³')
  assert.equal(results[9], '5 m')
  assert.equal(results[10], '[2, 4]')
  assert.equal(results[11], '32')
  assert.equal(results[12], '[0, 0, 1]')
  assert.equal(results[13], '5')
  assert.equal(results[14], '[0.6, 0.8]')
  assert.equal(results[15], '90 deg')
  assert.equal(results[16], '[2, 0]')
  assert.equal(results[17], '-2')
  assert.equal(results[18], '[[1, 3], [2, 4]]')
  assert.equal(results[19], '5')
  assert.equal(results[20], '1')
  assert.equal(results[21], '[[1, 0], [0, 1]]')
  assert.equal(results[22], '[[11]]')
  assert.equal(results[23], '[[4, 6]]')
  assert.equal(results[24], '[[1, 0], [0, 0.5]]')
})

test('supports comparisons, bit operations, and random collection helpers', () => {
  const results = evaluate([
    'equals(2, 2)',
    'approxEquals(0.1 + 0.2, 0.3)',
    'compare(2, 3)',
    'between(2, 1, 3)',
    'and(6, 3)',
    'or(4, 1)',
    'xor(7, 3)',
    'not(0)',
    'leftShift(1, 3)',
    'rightShift(8, 2)',
    'unsignedRightShift(-1, 31)',
    'bitCount(15)',
    'leadingZeros(1)',
    'trailingZeros(8)',
    'repeat(7, 3)',
    'count(shuffle([1, 2, 3]))',
    'count(sample([1, 2, 3], 2))',
  ].join('\n'))

  assert.deepEqual(results, [
    '1', '1', '-1', '1', '2', '5', '4', '-1', '8', '2', '1',
    '4', '31', '3', '[7, 7, 7]', '3', '2',
  ])
})

test('dispatches every advertised built-in function', () => {
  for (const name of BUILTIN_FUNCTION_NAMES) {
    const [result] = evaluate(`${name}()`)
    assert.doesNotMatch(result!, /^Unknown function:/, `${name} is advertised but not implemented`)
  }
})

test('exposes the extended mathematical constants', () => {
  const results = evaluate([
    'approxEquals(tau, 2 * pi)',
    'approxEquals(phi, (1 + sqrt(5)) / 2)',
    'approxEquals(sqrt2, sqrt(2))',
    'approxEquals(sqrt1_2, 1 / sqrt(2))',
    'approxEquals(ln2, ln(2))',
    'approxEquals(ln10, ln(10))',
    'approxEquals(log2e, log2(e))',
    'approxEquals(log10e, log10(e))',
  ].join('\n'))

  assert.deepEqual(results, Array.from({ length: 8 }, () => '1'))
  const completions = new Set(getLanguageCompletions().map((completion) => completion.label))
  for (const name of ['tau', 'phi', 'sqrt2', 'sqrt1_2', 'ln2', 'ln10', 'log2e', 'log10e']) {
    assert.ok(completions.has(name), `${name} must be available in autocomplete`)
  }
})

test('evaluates user-defined functions for graph sampling', () => {
  const document = new MathDocument(['factor = 3', 'f(x) = factor * x^2'].join('\n'))
  const firstResult = document.evaluateFunction('f', [-2])
  assert.equal(firstResult.kind, 'quantity')
  if (firstResult.kind === 'quantity') assert.equal(firstResult.value, 12)

  document.update(['factor = 4', 'f(x) = factor * x^2'].join('\n'))
  const updatedResult = document.evaluateFunction('f', [2])
  assert.equal(updatedResult.kind, 'quantity')
  if (updatedResult.kind === 'quantity') assert.equal(updatedResult.value, 16)
  assert.throws(() => document.evaluateFunction('missing', [1]), /Unknown function/)
})

test('invalidates only changed lines and their dependents', () => {
  const initial = ['a = 100', 'b = 50', 'a - b', '* 5', 'sqrt(144)'].join('\n')
  const document = new MathDocument(initial)
  const next = document.update(['a = 100', 'b = 40', 'a - b', '* 5', 'sqrt(144)'].join('\n'))

  assert.deepEqual(
    next.lines.map((line) => line.error ?? line.formatted),
    ['100', '40', '60', '300', '12'],
  )
  assert.equal(next.stats.parsedLines, 1)
  assert.equal(next.stats.recalculatedLines, 3)
  assert.ok(next.stats.cachedLines >= 2)
})

test('reports syntax, dimensional, and circular dependency errors per line', () => {
  const results = evaluate(['1 +', '1m + 1kg', 'a = b + 1', 'b = a + 1'].join('\n'))
  assert.match(results[0]!, /Expected/)
  assert.equal(results[1], 'Incompatible dimensions')
  assert.equal(results[2], 'Circular dependency detected')
  assert.equal(results[3], 'Circular dependency detected')
})

test('exposes semantic highlighting tokens and language completions', () => {
  const tokens = tokenizeForHighlighting('distance = sqrt(100km) # convert\n100€ to USD')
  const meaningfulTokens = tokens
    .filter((token) => token.kind !== 'whitespace')
    .map((token) => `${token.kind}:${token.value}`)

  assert.deepEqual(meaningfulTokens, [
    'identifier:distance',
    'operator:=',
    'function:sqrt',
    'operator:(',
    'number:100',
    'unit:km',
    'operator:)',
    'comment:# convert',
    'number:100',
    'currency:€',
    'keyword:to',
    'currency:USD',
  ])
  assert.ok(getLanguageCompletions().some((completion) => completion.label === 'sqrt'))
  assert.ok(getLanguageCompletions().some((completion) => completion.label === 'sinh'))
  assert.ok(getLanguageCompletions().some((completion) => completion.label === 'comb'))
  assert.ok(getLanguageCompletions().some((completion) => completion.label === 'km/h'))
})

test('lists only definitions visible above a requested line', () => {
  const document = new MathDocument(['a = 1', 'f(x) = x * 2', 'b = 3', 'a + b'].join('\n'))
  assert.deepEqual(document.getDefinitionsBefore(2), [
    { name: 'a', kind: 'variable' },
    { name: 'f', kind: 'function', parameters: ['x'] },
  ])
  assert.deepEqual(
    document.getDefinitionsBefore(3).map((definition) => definition.name),
    ['a', 'f', 'b'],
  )
})

test('supports named object blocks, property access, and object aggregation', () => {
  const results = evaluate(
    [
      'accounts {',
      '  checking = 1000€',
      '  brokerage = 500€',
      '}',
      '',
      'sum accounts',
      'avg accounts',
      'accounts.checking + 500€',
      'count accounts',
      'values accounts',
      'half = accounts / 2',
      'sum half',
    ].join('\n'),
  )

  assert.deepEqual(results, [
    '{ checking: 1,000 EUR, brokerage: 500 EUR }',
    '1,000 EUR',
    '500 EUR',
    '',
    '',
    '1,500 EUR',
    '750 EUR',
    '1,500 EUR',
    '2',
    '[1,000 EUR, 500 EUR]',
    '{ checking: 500 EUR, brokerage: 250 EUR }',
    '750 EUR',
  ])

  const document = new MathDocument(
    ['accounts {', 'checking = 1000€', 'brokerage = 500€', '}', 'accounts.'].join('\n'),
  )
  assert.deepEqual(document.getDefinitionsBefore(4), [
    {
      name: 'accounts',
      kind: 'object',
      properties: ['checking', 'brokerage'],
    },
  ])
})

test('supports lists, collection helpers, and element-wise arithmetic', () => {
  const results = evaluate(
    [
      'expenses = [10, 20, 30]',
      'sum expenses',
      'avg expenses',
      'min expenses',
      'max expenses',
      'count expenses',
      'first expenses',
      'last expenses',
      'divided = expenses / 5',
      'sum divided',
      '[1m, 2m] to cm',
    ].join('\n'),
  )

  assert.deepEqual(results, [
    '[10, 20, 30]',
    '60',
    '20',
    '10',
    '30',
    '3',
    '10',
    '30',
    '[2, 4, 6]',
    '12',
    '[100 cm, 200 cm]',
  ])
})

test('object properties may depend on sibling properties', () => {
  const results = evaluate(
    ['invoice {', 'subtotal = 200 EUR', 'tax = subtotal * 0.2', '}', 'sum invoice'].join('\n'),
  )
  assert.deepEqual(results, [
    '{ subtotal: 200 EUR, tax: 40 EUR }',
    '200 EUR',
    '40 EUR',
    '',
    '240 EUR',
  ])
})

test('changing an object property invalidates only the object and its dependents', () => {
  const initial = [
    'accounts {',
    'checking = 1000€',
    'brokerage = 500€',
    '}',
    'sum accounts',
    'unrelated = [1, 2, 3]',
    'sum unrelated',
  ].join('\n')
  const document = new MathDocument(initial)
  const next = document.update(initial.replace('1000€', '1200€'))

  assert.equal(next.lines[4]?.formatted, '1,700 EUR')
  assert.equal(next.stats.parsedLines, 1)
  assert.equal(next.stats.recalculatedLines, 3)
  assert.ok(next.stats.cachedLines >= 3)
})

test('reports malformed collection structures clearly', () => {
  const results = evaluate(['values = [1, 2', '}', '[1, 2] + [3]'].join('\n'))
  assert.match(results[0]!, /Expected "]"/)
  assert.equal(results[1], 'Unexpected closing brace')
  assert.equal(results[2], 'Lists must have the same length')
})

test('continuation lines retain dependencies on the right operand', () => {
  const doc = new MathDocument('tax = 2\n100\n+ tax')
  const result = doc.update('tax = 4\n100\n+ tax')
  assert.equal(result.lines[2]!.formatted, '104')
  assert.deepEqual(result.lines[2]!.dependencies, [result.lines[0]!.id, result.lines[1]!.id])
})

test('function calls use lexical scope and properties stay inside their objects', () => {
  assert.deepEqual(evaluate('x = 10\ng(t) = x + t\nf(x) = g(1)\nf(3)\no {\nx = 9\n}\nx\no.x').slice(3),
    ['11', '{ x: 9 }', '9', '', '10', '9'])
  assert.match(evaluate('obj {\na = 1\n}\nobj.constructor').at(-1)!, /Unknown property/)
})

test('percentage questions preserve modulo, precedence, units and currency', () => {
  assert.deepEqual(evaluate([
    '20% of 150 EUR', 'what is 25% of 40 kg + 2 kg?', '50 is what % of 200',
    '100 to 150 in %', '100 EUR to 90 EUR in %', '10%3', '200 EUR + 10%',
    '200 EUR - 10%', 'asPercent(2 m, 400 cm)', 'percentChange(0, 10)',
  ].join('\n')), ['30 EUR', '12 kg', '25%', '50%', '-10%', '1', '220 EUR', '180 EUR', '50%', 'Division by zero'])
})

test('finance accepts annual rates and positive payments including zero interest', () => {
  assert.deepEqual(evaluate([
    'compoundInterest(1000 EUR, 10%, 2)', 'simpleInterest(1000, 10%, 2)',
    'presentValue(1210, 10%, 2)', 'pmt(0%, 2, 2400 EUR)',
    'round(pmt(4%, 30, 300000 EUR), 2)', 'pmt(0%, 2, 2400, 1)',
  ].join('\n')), ['1,210 EUR', '1,200', '1,000', '100 EUR', '1,432.25 EUR', '1,200'])
  assert.match(evaluate('pmt(1%, 0, 100)')[0]!, /positive/)
})

test('calendar math clamps leap days and respects inclusive business dates', () => {
  assert.deepEqual(evaluate([
    '2024-01-31 + 1 month', '2024-02-29 + 1 year', '2026-03-29 + 1 day',
    '2026-03-30 - 2026-03-28', 'workdays(2026-01-05, 2026-01-11)',
    'workdays(2026-01-11, 2026-01-05, [2026-01-05, 2026-01-05, 2026-01-10])',
  ].join('\n')), ['2024-02-29', '2025-02-28', '2026-03-30', '2 day', '5', '-4'])
  let now = new Date(2026, 11, 31, 23)
  const doc = new MathDocument('today\nNOW', { now: () => now })
  assert.equal(now.getHours(), 23)
  now = new Date(2027, 0, 1)
  assert.equal(doc.refreshTime().lines[0]!.formatted, '2027-01-01')
})

test('clock conversions account for seasonal offsets and reject DST gaps and overlaps', () => {
  const result = evaluate([
    '2026-01-15T14:00 Berlin to Tokyo', '2026-07-15 14:00 Europe/Berlin to Asia/Tokyo',
    '2026-01-01T22:00 UTC to Tokyo', '2026-03-29T02:30 Berlin to UTC',
    '2026-10-25T02:30 Berlin to UTC',
  ].join('\n'))
  assert.deepEqual(result.slice(0, 3), ['2026-01-15 22:00 Tokyo', '2026-07-15 21:00 Asia/Tokyo', '2026-01-02 07:00 Tokyo'])
  assert.match(result[3]!, /skipped/)
  assert.match(result[4]!, /Ambiguous/)
})

test('inclusive sequences, lambda scopes and original numeric map coexist', () => {
  const source = 'limitValue = 2\nxs = filter([1..5], x => x > limitValue)\nmap(xs, x => x * 10)'
  const doc = new MathDocument(source)
  assert.equal(doc.getSnapshot().lines[2]!.formatted, '[30, 40, 50]')
  assert.equal(doc.update(source.replace('= 2', '= 4')).lines[2]!.formatted, '[50]')
  assert.deepEqual(evaluate('map([3..1], square)\nmap(5, 0, 10, 0, 100)\n[1..7..2]\nfilter([1..4], isEven)'),
    ['[9, 4, 1]', '50', '[1, 3, 5, 7]', '[2, 4]'])
  assert.match(evaluate('[1..100000000]')[0]!, /10,000/)
})

test('custom units are document-local, dimension checked and invalidate conversion targets', () => {
  const source = 'unit pizza = 8 slices\nunit box = 2 pizza\n16 slices to pizza\n2 box to slices\nunit tray = 3 cupsCustom\n1 pizza to tray'
  const doc = new MathDocument(source)
  const lines = doc.getSnapshot().lines
  assert.equal(lines[2]!.formatted, '2 pizza')
  assert.equal(lines[3]!.formatted, '32 slices')
  assert.match(lines[5]!.error!, /Incompatible/)
  assert.equal(doc.update(source.replace('8 slices', '4 slices')).lines[2]!.formatted, '4 pizza')
  assert.equal(doc.update('2 slices').lines[0]!.error, 'Unknown name: slices')
  assert.equal(evaluate('unit stride = 75 cm\n4 stride to m')[1], '3 m')
})

test('color expressions, comments, chart hints and regression coefficients', () => {
  assert.deepEqual(evaluate('#abc to rgb\n#abc comment\nrgb(255,87,51) to hex\n#f00 to hsl'),
    ['rgb(170, 187, 204)', '', '#ff5733', 'hsl(0, 100%, 50%)'])
  assert.deepEqual(evaluate('fit = linearRegression([1..3], [3, 5, 7])\nfit.slope\nfit.intercept\nfit.r2').slice(1), ['2', '1', '1'])
  assert.match(evaluate('linearRegression([2,2],[4,5])')[0]!, /different/)
  const lines = new MathDocument('bar([1,2])\npie([3,5])\nline([2..4])\n1 bar to kPa').getSnapshot().lines
  assert.deepEqual(lines.map(l => l.chart), ['bar', 'pie', 'line', undefined])
  assert.equal(lines[3]!.formatted, '100 kPa')
})

test('controls replace only numeric tokens and visitor edits respect live changes', () => {
  const source = '  hours = slider(0, 80, 40, 1) # hours\nrate = input(85 EUR)\nweekly = hours * rate'
  const lines = new MathDocument(source).getSnapshot().lines
  assert.equal(parameterOf(lines[0]!)?.step, 1)
  assert.throws(() => changeParameter(lines[0]!, 81))
  assert.equal(changeParameter(lines[1]!, 90), 'rate = input(90 EUR)')
  const edited = source.replace('40, 1', '55, 1')
  const preview = new MathDocument(edited).getSnapshot().lines
  assert.equal(mergePreview(source, preview, source.replace('85', '90')), edited.replace('85', '90'))
  assert.equal(mergePreview(source, preview, source.replace('80', '45')), source.replace('80', '45'))
  assert.equal(seekGoal(lines, 0, 2, 4250), 50)
  assert.throws(() => seekGoal(lines, 0, 2, 4251), /No matching/)
  assert.equal(lines[2]!.formatted, '3,400 EUR')
})

test('goal seek works on ordinary assignments and rejects independent targets', () => {
  const lines = new MathDocument('price = 25 EUR\ncustomers = 100\ncosts = 500 EUR\nprofit = price * customers - costs').getSnapshot().lines
  assert.equal(seekGoal(lines, 1, 3, 5000), 220)
  assert.throws(() => seekGoal(lines, 1, 2, 42), /No matching/)
})

test('rename respects object properties, function arguments, lambdas, comments and units', () => {
  const source = '  x = 2 # x\nf(x) = x\ng(a) = x + a\nobj {\nx = 1\ny = x\n}\nx + obj.x\nmap([1..3], x => x + 1)'
  const lines = new MathDocument(source).getSnapshot().lines
  assert.equal(renameVariable(lines, 'x', 'price'), source.replace('  x =', '  price =').replace('= x + a', '= price + a').replace('x + obj', 'price + obj'))
  assert.throws(() => renameVariable(lines, 'x', 'a'), /local name/)
  assert.throws(() => renameVariable(lines, 'x', 'obj'), /already/)
  assert.equal(renameVariable(new MathDocument('m = 5\n2 m to cm\nm + 1').getSnapshot().lines, 'm', 'amount'),
    'amount = 5\n2 m to cm\namount + 1')
})
