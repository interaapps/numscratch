export type AnalysisMode = 'What-if' | 'Goal seek' | 'Rename'

export interface EditorSuggestion {
  label: string
  insertText: string
  kind:
    | 'command'
    | 'constant'
    | 'currency'
    | 'function'
    | 'keyword'
    | 'object'
    | 'property'
    | 'unit'
    | 'variable'
  detail: string
  command?: 'sumAbove'
}

export interface MathInputRequest {
  text: string
  cursorOffset?: number
  action?: 'backspace'
  block?: boolean
}

export type CurrencyHistoryRange = '1Y' | '5Y' | 'MAX'

export type GraphState =
  | {
      kind: 'function'
      name: string
      parameter: string
      source: string
    }
  | {
      kind: 'currency'
      amount: number
      currency: string
      quote: string
    }
