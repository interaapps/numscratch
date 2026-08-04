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
