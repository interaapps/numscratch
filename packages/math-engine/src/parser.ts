import { CURRENCY_SYMBOLS, getUnit } from './units.ts'
import { basedNumberKind, parseNumberLiteral, readBasedNumberLiteral } from './numeric-literals.ts'
import type { Expression, ParsedLine, Statement } from './types.ts'

type TokenKind = 'clock' | 'color' | 'number' | 'date' | 'identifier' | 'operator' | 'eof'

interface Token {
  kind: TokenKind
  value: string
  position: number
}

export class SyntaxErrorWithPosition extends Error {
  readonly position: number

  constructor(message: string, position: number) {
    super(`${message} at column ${position + 1}`)
    this.name = 'SyntaxError'
    this.position = position
  }
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let cursor = 0

  while (cursor < source.length) {
    const rest = source.slice(cursor)
    const whitespace = rest.match(/^\s+/)
    if (whitespace) {
      cursor += whitespace[0].length
      continue
    }

    const color = rest.match(/^#([a-f\d]{6}|[a-f\d]{3})(?![\w])(?=\s+to\s+(?:rgb|hsl|hex)\b)/i)
    if (color || (rest.startsWith('#') && tokens.at(-1)?.value === '=' && /^#(?:[a-f\d]{6}|[a-f\d]{3})\s*$/i.test(rest))) {
      const value = color?.[0] ?? rest.trim()
      tokens.push({ kind: 'color', value, position: cursor })
      cursor += value.length
      continue
    }
    if (rest.startsWith('#') || /^\?\s*(?:#.*)?$/.test(rest)) break

    const clock = rest.match(/^(?:\d{4}-\d\d-\d\d[T ])?\d{1,2}:\d\d\s+[\w+/-]+\s+to\s+[\w+/-]+/i)
    if (clock) {
      tokens.push({ kind: 'clock', value: clock[0], position: cursor })
      cursor += clock[0].length
      continue
    }
    const pair = rest.match(/^(?:=>|\.\.|>=|<=|==|!=)/)
    if (pair) {
      tokens.push({ kind: 'operator', value: pair[0], position: cursor })
      cursor += 2
      continue
    }

    const date = rest.match(
      /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)?(?![\d:])/,
    )
    if (date) {
      tokens.push({ kind: 'date', value: date[0], position: cursor })
      cursor += date[0].length
      continue
    }

    const basedNumber = readBasedNumberLiteral(rest)
    if (basedNumber) {
      tokens.push({ kind: 'number', value: basedNumber, position: cursor })
      cursor += basedNumber.length
      continue
    }

    const invalidBasedNumber = basedNumberKind(rest)
    if (invalidBasedNumber) {
      throw new SyntaxErrorWithPosition(`Invalid ${invalidBasedNumber} literal`, cursor)
    }

    const number = rest.match(/^(?:\d+(?:\.(?!\.)\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
    if (number) {
      tokens.push({ kind: 'number', value: number[0], position: cursor })
      cursor += number[0].length
      continue
    }

    const symbolicUnit = rest.match(/^(?:°C|°F|°)/)
    if (symbolicUnit) {
      tokens.push({
        kind: 'identifier',
        value: symbolicUnit[0] === '°' ? 'deg' : symbolicUnit[0],
        position: cursor,
      })
      cursor += symbolicUnit[0].length
      continue
    }

    const identifier = rest.match(/^[\p{L}_][\p{L}\p{N}_]*/u)
    if (identifier) {
      tokens.push({ kind: 'identifier', value: identifier[0], position: cursor })
      cursor += identifier[0].length
      continue
    }

    const currency = CURRENCY_SYMBOLS[rest[0] ?? '']
    if (currency) {
      tokens.push({ kind: 'identifier', value: currency, position: cursor })
      cursor += 1
      continue
    }

    const character = rest[0]
    if (character === '%') {
      const previous = tokens.at(-1)
      const following = rest.slice(1).match(/^\s*([^\s]?)/)?.[1] ?? ''
      const followsValue =
        previous?.kind === 'number' ||
        previous?.kind === 'date' ||
        previous?.kind === 'identifier' ||
        previous?.value === ')' ||
        previous?.value === ']' ||
        previous?.value === '!'
      const startsRightOperand = Boolean(following && /[\p{L}\p{N}_.([]/u.test(following))
      if (followsValue && (!startsRightOperand || /^%\s*of\b/i.test(rest))) {
        tokens.push({ kind: 'identifier', value: 'percent', position: cursor })
        cursor += 1
        continue
      }
    }
    if (character && '+-*/^%!=(),.[]{}<>'.includes(character)) {
      tokens.push({ kind: 'operator', value: character, position: cursor })
      cursor += 1
      continue
    }

    if (character === '×' || character === '÷') {
      tokens.push({
        kind: 'operator',
        value: character === '×' ? '*' : '/',
        position: cursor,
      })
      cursor += 1
      continue
    }

    throw new SyntaxErrorWithPosition(`Unexpected character "${character}"`, cursor)
  }

  tokens.push({ kind: 'eof', value: '', position: source.length })
  return tokens
}

class Parser {
  private cursor = 0
  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  parseStatement(): Statement {
    if (this.current().kind === 'eof') return { kind: 'empty' }

    if (this.current().value === '}') {
      this.advance()
      this.expectEnd()
      return { kind: 'object-end' }
    }

    if (this.current().kind === 'identifier' && this.peek().value === '{') {
      const name = this.advance().value
      this.advance()
      this.expectEnd()
      return { kind: 'object-start', name }
    }

    const unit = this.current().value === 'unit' && this.peek().kind === 'identifier'
    if (unit) this.advance()
    if (
      this.current().kind === 'identifier' &&
      this.peek().value === '='
    ) {
      const name = this.advance().value
      this.expect('=')
      const expression = this.parseConversion()
      this.expectEnd()
      return { kind: 'assignment', name, expression, unit }
    }

    if (unit) throw new SyntaxErrorWithPosition('Expected a unit definition', this.current().position)
    const functionHeader = this.tryFunctionHeader()
    if (functionHeader) {
      const expression = this.parseConversion()
      this.expectEnd()
      return {
        kind: 'function',
        name: functionHeader.name,
        parameters: functionHeader.parameters,
        expression,
      }
    }

    let expression: Expression
    const first = this.current()
    if (first.kind === 'operator' && ['+', '-', '*', '/', '%', '^'].includes(first.value)) {
      const operator = this.advance().value as '+' | '-' | '*' | '/' | '%' | '^'
      expression = {
        type: 'binary',
        operator,
        left: { type: 'previous', fallbackToZero: operator === '+' || operator === '-' },
        right: this.parseConversion(),
      }
    } else {
      expression = this.parseConversion()
    }

    this.expectEnd()
    return { kind: 'expression', expression }
  }

  private tryFunctionHeader(): { name: string; parameters: string[] } | undefined {
    const start = this.cursor
    if (this.current().kind !== 'identifier' || this.peek().value !== '(') return undefined

    const name = this.advance().value
    this.advance()
    const parameters: string[] = []

    if (this.current().value !== ')') {
      while (true) {
        if (this.current().kind !== 'identifier') {
          this.cursor = start
          return undefined
        }
        parameters.push(this.advance().value)
        if (!this.match(',')) break
      }
    }

    if (!this.match(')') || !this.match('=')) {
      this.cursor = start
      return undefined
    }

    if (new Set(parameters).size !== parameters.length) {
      throw new SyntaxErrorWithPosition('Function parameters must be unique', this.current().position)
    }

    return { name, parameters }
  }

  private parseConversion(): Expression {
    if (this.current().kind === 'identifier' && this.peek().value === '=>') {
      const parameter = this.advance().value
      this.advance()
      return { type: 'lambda', parameter, body: this.parseConversion() }
    }
    if (this.current().value.toLowerCase() === 'what' && this.peek().value.toLowerCase() === 'is') {
      this.advance()
      this.advance()
    }
    const value = this.parseAdditive()
    const comparison = this.current().value
    if (['>', '<', '>=', '<=', '==', '!='].includes(comparison)) {
      this.advance()
      return { type: 'call', name: comparison, arguments: [value, this.parseAdditive()] }
    }
    if (this.current().value.toLowerCase() === 'is') {
      this.advance()
      for (const word of ['what', 'percent', 'of']) {
        if (this.current().value.toLowerCase() !== word) throw new SyntaxErrorWithPosition('Expected ' + word, this.current().position)
        this.advance()
      }
      return { type: 'call', name: 'asPercent', arguments: [value, this.parseAdditive()] }
    }
    if (this.current().kind === 'identifier' && this.current().value.toLowerCase() === 'to') {
      this.advance()
      if (this.current().kind === 'eof') {
        throw new SyntaxErrorWithPosition('Expected a conversion target', this.current().position)
      }
      const target = this.parseAdditive()
      if (this.current().value === 'in' && this.peek().value === 'percent') {
        this.advance()
        this.advance()
        return { type: 'call', name: 'percentChange', arguments: [value, target] }
      }
      return { type: 'conversion', value, target }
    }
    return value
  }

  private parseAdditive(): Expression {
    let expression = this.parseMultiplicative()
    while (this.current().value === '+' || this.current().value === '-') {
      const operator = this.advance().value as '+' | '-'
      expression = {
        type: 'binary',
        operator,
        left: expression,
        right: this.parseMultiplicative(),
      }
    }
    return expression
  }

  private parseMultiplicative(): Expression {
    let expression = this.parseImplicitProduct()
    while (true) {
      const token = this.current()
      if (token.value.toLowerCase() === 'of') {
        this.advance()
        expression = { type: 'call', name: 'percentOf', arguments: [expression, this.parseImplicitProduct()] }
        continue
      }
      if (token.value !== '*' && token.value !== '/' && token.value !== '%') break
      const operator = this.advance().value as '*' | '/' | '%'
      expression = {
        type: 'binary',
        operator,
        left: expression,
        right: this.parseImplicitProduct(),
      }
    }
    return expression
  }

  private parseImplicitProduct(): Expression {
    let expression = this.parseUnary()
    while (true) {
      const token = this.current()
      if (this.startsPrimary(token) && !['to', 'of', 'is'].includes(token.value.toLowerCase()) &&
          !(token.value === 'in' && this.peek().value === 'percent')) {
        const right = this.parseUnary()
        if (right.type === 'identifier' && getUnit(right.name)) right.unitLiteral = true
        expression = {
          type: 'binary',
          operator: '*',
          left: expression,
          right,
          implicit: true,
        }
        continue
      }
      break
    }
    return expression
  }

  private parseUnary(): Expression {
    if (this.current().value === '+' || this.current().value === '-') {
      const operator = this.advance().value as '+' | '-'
      return { type: 'unary', operator, argument: this.parseUnary() }
    }
    return this.parsePower()
  }

  private parsePower(): Expression {
    let expression = this.parsePostfix()
    if (this.match('^')) {
      expression = {
        type: 'binary',
        operator: '^',
        left: expression,
        right: this.parseUnary(),
      }
    }
    return expression
  }

  private parsePostfix(): Expression {
    let expression = this.parsePrimary()
    while (true) {
      if (this.match('!')) {
        expression = { type: 'factorial', argument: expression }
        continue
      }
      if (this.match('.')) {
        const property = this.current()
        if (property.kind !== 'identifier') {
          throw new SyntaxErrorWithPosition('Expected a property name', property.position)
        }
        this.advance()
        expression = { type: 'member', object: expression, property: property.value }
        continue
      }
      break
    }
    return expression
  }

  private parsePrimary(): Expression {
    const token = this.advance()
    if (token.kind === 'clock') return { type: 'clock', source: token.value }
    if (token.kind === 'color') return { type: 'color', hex: token.value.slice(1) }
    if (token.kind === 'number') return { type: 'number', value: parseNumberLiteral(token.value) }
    if (token.kind === 'date') return { type: 'date', value: token.value }

    if (token.kind === 'identifier') {
      if (this.match('(')) {
        const args: Expression[] = []
        if (this.current().value !== ')') {
          do {
            args.push(this.parseConversion())
          } while (this.match(','))
        }
        this.expect(')')
        return { type: 'call', name: token.value, position: token.position, arguments: args }
      }

      if (
        ['sum', 'avg', 'mean', 'min', 'max', 'count', 'first', 'last', 'values'].includes(
          token.value.toLowerCase(),
        ) &&
        this.startsPrimary(this.current())
      ) {
        return { type: 'call', name: token.value, position: token.position, arguments: [this.parsePostfix()] }
      }
      return { type: 'identifier', name: token.value, position: token.position }
    }

    if (token.value === '[') {
      const items: Expression[] = []
      if (this.current().value !== ']') {
        do {
          items.push(this.parseConversion())
          if (items.length === 1 && this.match('..')) {
            items.push(this.parseConversion())
            if (this.match('..')) items.push(this.parseConversion())
            this.expect(']')
            return { type: 'call', name: 'sequence', arguments: items }
          }
        } while (this.match(','))
      }
      this.expect(']')
      return { type: 'list', items }
    }

    if (token.value === '(') {
      const expression = this.parseConversion()
      this.expect(')')
      return expression
    }

    throw new SyntaxErrorWithPosition('Expected a number, name, or parenthesized expression', token.position)
  }

  private startsPrimary(token: Token): boolean {
    return (
      token.kind === 'number' ||
      token.kind === 'date' ||
      token.kind === 'identifier' ||
      token.value === '(' ||
      token.value === '['
    )
  }

  private current(): Token {
    return this.tokens[this.cursor] ?? this.tokens[this.tokens.length - 1]!
  }

  private peek(): Token {
    return this.tokens[this.cursor + 1] ?? this.tokens[this.tokens.length - 1]!
  }

  private advance(): Token {
    const token = this.current()
    if (token.kind !== 'eof') this.cursor += 1
    return token
  }

  private match(value: string): boolean {
    if (this.current().value !== value) return false
    this.advance()
    return true
  }

  private expect(value: string): void {
    if (!this.match(value)) {
      throw new SyntaxErrorWithPosition(`Expected "${value}"`, this.current().position)
    }
  }

  private expectEnd(): void {
    if (this.current().kind !== 'eof') {
      throw new SyntaxErrorWithPosition(`Unexpected token "${this.current().value}"`, this.current().position)
    }
  }
}

function collectDependencies(
  expression: Expression,
  dependencies: Set<string>,
  boundNames: Set<string>,
): boolean {
  switch (expression.type) {
    case 'lambda':
      return collectDependencies(expression.body, dependencies, new Set([...boundNames, expression.parameter]))
    case 'clock':
      if (!/^\d{4}-/.test(expression.source)) dependencies.add('today')
      return false
    case 'number':
    case 'color':
    case 'date':
      return false
    case 'previous':
      return true
    case 'identifier':
      if (!expression.unitLiteral && !boundNames.has(expression.name)) dependencies.add(expression.name)
      return false
    case 'unary':
    case 'factorial':
      return collectDependencies(expression.argument, dependencies, boundNames)
    case 'binary':
      // Always visit both operands, including after a continuation operator.
      const left = collectDependencies(expression.left, dependencies, boundNames)
      return collectDependencies(expression.right, dependencies, boundNames) || left
    case 'call': {
      if (!boundNames.has(expression.name)) dependencies.add(expression.name)
      return expression.arguments.reduce(
        (usesPrevious, argument) =>
          collectDependencies(argument, dependencies, boundNames) || usesPrevious,
        false,
      )
    }
    case 'conversion':
      collectDependencies(expression.target, dependencies, boundNames)
      return collectDependencies(expression.value, dependencies, boundNames)
    case 'list':
      return expression.items.reduce(
        (usesPrevious, item) =>
          collectDependencies(item, dependencies, boundNames) || usesPrevious,
        false,
      )
    case 'member':
      return collectDependencies(expression.object, dependencies, boundNames)
  }
}

function collectUnitNames(
  expression: Expression,
  unitNames: Set<string>,
  conversionTarget = false,
): void {
  switch (expression.type) {
    case 'lambda':
      collectUnitNames(expression.body, unitNames, conversionTarget)
      return
    case 'clock':
    case 'color':
    case 'number':
    case 'date':
    case 'previous':
      return
    case 'identifier':
      if (expression.unitLiteral || (conversionTarget && getUnit(expression.name))) {
        unitNames.add(expression.name)
      }
      return
    case 'unary':
    case 'factorial':
      collectUnitNames(expression.argument, unitNames, conversionTarget)
      return
    case 'binary':
      collectUnitNames(expression.left, unitNames, conversionTarget)
      collectUnitNames(expression.right, unitNames, conversionTarget)
      return
    case 'call':
      expression.arguments.forEach((argument) =>
        collectUnitNames(argument, unitNames, conversionTarget),
      )
      return
    case 'conversion':
      collectUnitNames(expression.value, unitNames)
      collectUnitNames(expression.target, unitNames, true)
      return
    case 'list':
      expression.items.forEach((item) => collectUnitNames(item, unitNames, conversionTarget))
      return
    case 'member':
      collectUnitNames(expression.object, unitNames, conversionTarget)
  }
}

export function parseLine(source: string): ParsedLine {
  const statement = new Parser(tokenize(source)).parseStatement()
  const dependencies = new Set<string>()
  const unitNames = new Set<string>()
  let usesPrevious = false

  if (statement.kind === 'assignment' || statement.kind === 'expression') {
    usesPrevious = collectDependencies(statement.expression, dependencies, new Set())
    collectUnitNames(statement.expression, unitNames)
  } else if (statement.kind === 'function') {
    usesPrevious = collectDependencies(
      statement.expression,
      dependencies,
      new Set(statement.parameters),
    )
    collectUnitNames(statement.expression, unitNames)
  }

  return { statement, dependencies, unitNames, usesPrevious }
}
