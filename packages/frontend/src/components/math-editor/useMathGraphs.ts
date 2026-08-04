import { computed, ref, shallowRef } from 'vue'
import type { EChartsOption } from 'echarts'
import {
  analyzeFunctionGraph,
  type LineResult,
  type MathDocument,
  type RuntimeValue,
} from '@numscratch/math-engine'
import { fetchExchangeRateHistory } from '@/services/exchange-rates'
import { createLineChartOption, historyStart } from './graph-options'
import type { CurrencyHistoryRange, GraphState } from './types'

export const currencyHistoryRanges: readonly CurrencyHistoryRange[] = ['1Y', '5Y', 'MAX']

function graphNumber(value: RuntimeValue): number {
  if (value.kind === 'quantity') return value.value
  if (value.kind === 'currency') return value.amount
  throw new Error('The function must return a numeric value to be graphed')
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function useMathGraphs(mathDocument: MathDocument) {
  const graphState = ref<GraphState>()
  const graphOption = shallowRef<EChartsOption>()
  const graphLoading = ref(false)
  const graphError = ref<string>()
  const functionMinimum = ref(-10)
  const functionMaximum = ref(10)
  const currencyHistoryRange = ref<CurrencyHistoryRange>('1Y')
  let historyRequestId = 0

  const graphTitle = computed(() => {
    const graph = graphState.value
    if (!graph) return ''
    return graph.kind === 'function'
      ? `${graph.name}(${graph.parameter})`
      : `${graph.amount.toLocaleString('en', { maximumFractionDigits: 10 })} ${graph.currency}`
  })

  const graphSubtitle = computed(() => {
    const graph = graphState.value
    if (!graph) return ''
    return graph.kind === 'function'
      ? graph.source.trim()
      : `Historical value in ${graph.quote} · monthly exchange rates`
  })

  function openGraph(line: LineResult): void {
    const value = line.value
    if (value?.kind === 'function') {
      graphOption.value = undefined
      graphError.value = undefined
      graphLoading.value = false
      if (value.parameters.length !== 1) {
        graphState.value = {
          kind: 'function',
          name: value.name,
          parameter: value.parameters.join(', ') || 'x',
          source: line.source,
        }
        graphError.value = 'Only functions with exactly one parameter can be graphed'
        return
      }
      graphState.value = {
        kind: 'function',
        name: value.name,
        parameter: value.parameters[0]!,
        source: line.source,
      }
      functionMinimum.value = -10
      functionMaximum.value = 10
      updateFunctionGraph()
      return
    }

    if (value?.kind === 'currency') {
      const quote = value.currency === 'USD' ? 'EUR' : 'USD'
      graphState.value = {
        kind: 'currency',
        amount: value.amount,
        currency: value.currency,
        quote,
      }
      currencyHistoryRange.value = '1Y'
      void updateCurrencyGraph()
    }
  }

  function closeGraph(): void {
    historyRequestId += 1
    graphState.value = undefined
    graphOption.value = undefined
    graphError.value = undefined
    graphLoading.value = false
  }

  function updateFunctionGraph(): void {
    const graph = graphState.value
    if (graph?.kind !== 'function') return

    graphOption.value = undefined
    graphError.value = undefined
    const minimum = Number(functionMinimum.value)
    const maximum = Number(functionMaximum.value)
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum >= maximum) {
      graphError.value = 'The minimum must be smaller than the maximum'
      return
    }

    const analysis = analyzeFunctionGraph(
      (x) => graphNumber(mathDocument.evaluateFunction(graph.name, [x])),
      minimum,
      maximum,
    )
    const points = analysis.samples.map(({ x, y }) => [x, y] as [number, number | null])
    if (!analysis.samples.some((sample) => sample.y !== null)) {
      graphError.value = 'The function has no numeric results in this range'
      return
    }

    graphOption.value = createLineChartOption(
      points,
      graph.parameter,
      graph.name,
      undefined,
      analysis.features,
    )
  }

  async function setCurrencyHistoryRange(range: CurrencyHistoryRange): Promise<void> {
    currencyHistoryRange.value = range
    await updateCurrencyGraph()
  }

  async function updateCurrencyGraph(): Promise<void> {
    const graph = graphState.value
    if (graph?.kind !== 'currency') return

    const requestId = ++historyRequestId
    graphLoading.value = true
    graphError.value = undefined
    graphOption.value = undefined
    const today = new Date()
    try {
      const points = await fetchExchangeRateHistory({
        base: graph.currency,
        quote: graph.quote,
        from: historyStart(currencyHistoryRange.value, today),
        to: isoDate(today),
      })
      if (requestId !== historyRequestId || graphState.value !== graph) return

      const formatter = new Intl.NumberFormat('en', {
        style: 'currency',
        currency: graph.quote,
        maximumFractionDigits: 4,
      })
      graphOption.value = createLineChartOption(
        points.map((point) => [point.date, graph.amount * point.rate]),
        'Date',
        `${graph.currency}/${graph.quote}`,
        (value) => formatter.format(value),
      )
    } catch (error) {
      if (requestId !== historyRequestId || graphState.value !== graph) return
      graphError.value =
        error instanceof Error ? error.message : 'Historical exchange rates could not be loaded'
    } finally {
      if (requestId === historyRequestId) graphLoading.value = false
    }
  }

  return {
    closeGraph,
    currencyHistoryRange,
    functionMaximum,
    functionMinimum,
    graphError,
    graphLoading,
    graphOption,
    graphState,
    graphSubtitle,
    graphTitle,
    openGraph,
    setCurrencyHistoryRange,
    updateFunctionGraph,
  }
}
