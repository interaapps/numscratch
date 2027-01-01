export { renameVariable } from './rename.ts'
export { mergePreview, changeParameter, displayedNumber, parameterOf, seekGoal, type Parameter } from './scenarios.ts'
export { MathDocument } from './document.ts'
export {
  BUILTIN_FUNCTION_NAMES,
  CONSTANT_NAMES,
  EvaluationError,
  evaluateExpression,
} from './evaluator.ts'
export { formatNumber, formatValue } from './format.ts'
export { analyzeFunctionGraph } from './function-analysis.ts'
export {
  getCompatibleConversionCompletions,
  getLanguageCompletions,
  tokenizeForHighlighting,
} from './language.ts'
export { parseLine, SyntaxErrorWithPosition } from './parser.ts'
export {
  CURRENCY_CODES,
  CURRENCY_SYMBOLS,
  DEFAULT_CURRENCY_RATES_PER_USD,
} from './units.ts'
export type {
  DocumentDefinition,
  DocumentSnapshot,
  EvaluationStats,
  LineResult,
  RuntimeValue,
  ComplexValue,
  FractionValue,
  HighlightToken,
  HighlightTokenKind,
  LanguageCompletion,
} from './types.ts'
export type {
  FunctionFeatureKind,
  FunctionGraphAnalysis,
  FunctionGraphFeature,
  FunctionGraphSample,
} from './function-analysis.ts'
export type { EvaluatorOptions } from './evaluator.ts'
