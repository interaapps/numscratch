import assert from 'node:assert/strict'
import test from 'node:test'

import { getLanguageCompletions, MathDocument, tokenizeForHighlighting } from './index.ts'

function evaluate(source: string): string[] {
  return new MathDocument(source).getSnapshot().lines.map((line) => line.error ?? line.formatted)
}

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

test('evaluates currencies with symbols and ISO codes', () => {
  const results = evaluate(['100€ to USD', '$100 to EUR', '25 GBP + 10 GBP'].join('\n'))
  assert.equal(results[0], '108.6956521739 USD')
  assert.equal(results[1], '92 EUR')
  assert.equal(results[2], '35 GBP')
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
