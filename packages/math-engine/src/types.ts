export type DimensionKey =
  | 'length'
  | 'mass'
  | 'time'
  | 'temperature'
  | 'current'
  | 'data'
  | 'angle'
  | 'currency'

export type Dimension = Record<DimensionKey, number> & Record<`custom:${string}`, number>

export interface DisplayUnit {
  symbol: string
  factor: number
  /** Offset applied after scaling to obtain the canonical value. */
  offset?: number
}

export interface QuantityValue {
  kind: 'quantity'
  /** The numeric value normalized to SI base units. */
  value: number
  dimension: Dimension
  displayUnit?: DisplayUnit
  /** Marks a bare unit identifier so affine units such as °C can be applied to a scalar. */
  isUnitLiteral?: boolean
}

export interface CurrencyValue {
  kind: 'currency'
  amount: number
  currency: string
}

export interface DateValue {
  kind: 'date'
  timestamp: number
  precision: 'date' | 'minute' | 'second' | 'millisecond'
}

export interface FunctionValue {
  kind: 'function'
  name: string
  parameters: string[]
}

export interface FractionValue {
  kind: 'fraction'
  numerator: number
  denominator: number
}

export interface ComplexValue {
  kind: 'complex'
  real: number
  imaginary: number
}

export interface ListValue {
  kind: 'list'
  items: RuntimeValue[]
}

export interface ObjectValue {
  kind: 'object'
  entries: Record<string, RuntimeValue>
}

export interface ColorValue {
  kind: 'color'
  channels: [number, number, number]
  format: 'rgb' | 'hex' | 'hsl'
}

export type RuntimeValue =
  | ColorValue
  | { kind: 'zoned'; text: string }
  | QuantityValue
  | CurrencyValue
  | DateValue
  | FunctionValue
  | FractionValue
  | ComplexValue
  | ListValue
  | ObjectValue

export interface NumberExpression {
  type: 'number'
  value: number
}

export interface DateExpression {
  type: 'date'
  value: string
}

export interface IdentifierExpression {
  position?: number
  type: 'identifier'
  name: string
  /** Unit syntax created by implicit adjacency, for example `5 hours`. */
  unitLiteral?: boolean
}

export interface PreviousExpression {
  type: 'previous'
  fallbackToZero?: boolean
}

export interface UnaryExpression {
  type: 'unary'
  operator: '+' | '-'
  argument: Expression
}

export interface BinaryExpression {
  type: 'binary'
  operator: '+' | '-' | '*' | '/' | '%' | '^'
  left: Expression
  right: Expression
  implicit?: boolean
}

export interface FactorialExpression {
  type: 'factorial'
  argument: Expression
}

export interface CallExpression {
  position?: number
  type: 'call'
  name: string
  arguments: Expression[]
}

export interface ConversionExpression {
  type: 'conversion'
  value: Expression
  target: Expression
}

export interface ListExpression {
  type: 'list'
  items: Expression[]
}

export interface MemberExpression {
  type: 'member'
  object: Expression
  property: string
}

export type Expression =
  | { type: 'lambda'; parameter: string; body: Expression }
  | { type: 'clock'; source: string }
  | { type: 'color'; hex: string }
  | NumberExpression
  | DateExpression
  | IdentifierExpression
  | PreviousExpression
  | UnaryExpression
  | BinaryExpression
  | FactorialExpression
  | CallExpression
  | ConversionExpression
  | ListExpression
  | MemberExpression

export interface EmptyStatement {
  kind: 'empty'
}

export interface ExpressionStatement {
  kind: 'expression'
  expression: Expression
}

export interface AssignmentStatement {
  unit?: boolean
  kind: 'assignment'
  name: string
  expression: Expression
}

export interface FunctionStatement {
  kind: 'function'
  name: string
  parameters: string[]
  expression: Expression
}

export interface ObjectStartStatement {
  kind: 'object-start'
  name: string
}

export interface ObjectEndStatement {
  kind: 'object-end'
}

export type Statement =
  | EmptyStatement
  | ExpressionStatement
  | AssignmentStatement
  | FunctionStatement
  | ObjectStartStatement
  | ObjectEndStatement

export interface ParsedLine {
  statement: Statement
  dependencies: Set<string>
  unitNames: Set<string>
  usesPrevious: boolean
}

export interface LineResult {
  id: number
  source: string
  value?: RuntimeValue
  formatted: string
  error?: string
  definition?: string
  dependencies?: number[]
  chart?: 'pie' | 'bar' | 'line'
}

export interface EvaluationStats {
  parsedLines: number
  recalculatedLines: number
  cachedLines: number
}

export interface DocumentSnapshot {
  lines: LineResult[]
  stats: EvaluationStats
}

export interface DocumentDefinition {
  name: string
  kind: 'variable' | 'function' | 'object'
  parameters?: string[]
  properties?: string[]
}

export type HighlightTokenKind =
  | 'comment'
  | 'constant'
  | 'currency'
  | 'date'
  | 'function'
  | 'identifier'
  | 'keyword'
  | 'number'
  | 'operator'
  | 'text'
  | 'unit'
  | 'whitespace'

export interface HighlightToken {
  kind: HighlightTokenKind
  value: string
}

export interface LanguageCompletion {
  label: string
  insertText: string
  kind: 'constant' | 'currency' | 'function' | 'keyword' | 'unit'
  detail: string
}
