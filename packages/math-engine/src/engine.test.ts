import assert from 'node:assert/strict'
import test from 'node:test'

import {
  analyzeFunctionGraph,
  getCompatibleConversionCompletions,
  getLanguageCompletions,
  MathDocument,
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
