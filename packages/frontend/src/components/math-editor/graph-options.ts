import type { EChartsOption } from 'echarts'
import type { FunctionFeatureKind, FunctionGraphFeature } from '@numscratch/math-engine'

export type ChartPoint = [number | string, number | null]

const featureLabels: Record<FunctionFeatureKind, string> = {
  root: 'Root',
  'local-minimum': 'Local minimum',
  'local-maximum': 'Local maximum',
  inflection: 'Inflection point',
  'y-intercept': 'Y-intercept',
}

function featureLabel(feature: FunctionGraphFeature): string {
  return feature.kinds.map((kind) => featureLabels[kind]).join(' · ')
}

function featureColor(feature: FunctionGraphFeature): string {
  if (feature.kinds.includes('local-maximum')) return '#b14b3b'
  if (feature.kinds.includes('local-minimum')) return '#456d91'
  if (feature.kinds.includes('root')) return '#b7791f'
  if (feature.kinds.includes('inflection')) return '#8b5a91'
  return '#77746b'
}

function graphCoordinate(value: number): string {
  return value.toLocaleString('en', { maximumFractionDigits: 6 })
}

export function createLineChartOption(
  points: ChartPoint[],
  xAxisName: string,
  seriesName: string,
  valueFormatter?: (value: number) => string,
  features: FunctionGraphFeature[] = [],
): EChartsOption {
  return {
    animationDuration: 350,
    grid: { left: 72, right: 30, top: 28, bottom: 94 },
    tooltip: {
      trigger: 'axis',
      valueFormatter: valueFormatter
        ? (value) => valueFormatter(Number(value))
        : (value) => Number(value).toLocaleString('en', { maximumFractionDigits: 8 }),
    },
    xAxis: {
      type: typeof points[0]?.[0] === 'string' ? 'time' : 'value',
      name: xAxisName,
      nameLocation: 'middle',
      nameGap: 34,
      axisLine: { lineStyle: { color: '#aaa99f' } },
      splitLine: { lineStyle: { color: '#eeeee8' } },
    },
    yAxis: {
      type: 'value',
      scale: true,
      axisLabel: valueFormatter ? { formatter: (value: number) => valueFormatter(value) } : undefined,
      axisLine: { show: true, lineStyle: { color: '#aaa99f' } },
      splitLine: { lineStyle: { color: '#e8e8e1' } },
    },
    dataZoom: [
      { type: 'inside', filterMode: 'none' },
      {
        type: 'slider',
        height: 20,
        bottom: 12,
        borderColor: '#deded8',
        fillerColor: 'rgba(54,95,85,0.12)',
      },
    ],
    series: [
      {
        name: seriesName,
        type: 'line',
        data: points,
        showSymbol: false,
        connectNulls: false,
        sampling: 'lttb',
        lineStyle: { color: '#365f55', width: 2.5 },
        itemStyle: { color: '#365f55' },
        areaStyle: { color: 'rgba(54,95,85,0.08)' },
        markPoint:
          features.length > 0
            ? {
                symbol: 'circle',
                symbolSize: 14,
                tooltip: { trigger: 'item' },
                data: features.map((feature) => ({
                  name: featureLabel(feature),
                  coord: [feature.x, feature.y],
                  value: feature.y,
                  tooltip: {
                    formatter: `${featureLabel(feature)}<br />x: ${graphCoordinate(feature.x)}<br />y: ${graphCoordinate(feature.y)}`,
                  },
                  itemStyle: {
                    color: featureColor(feature),
                    borderColor: '#fffffc',
                    borderWidth: 2,
                  },
                  label: { show: false },
                })),
              }
            : undefined,
      },
    ],
  }
}

export function historyStart(range: '1Y' | '5Y' | 'MAX', today: Date): string {
  if (range === 'MAX') return '1999-01-04'
  const start = new Date(today)
  start.setUTCFullYear(start.getUTCFullYear() - (range === '1Y' ? 1 : 5))
  return start.toISOString().slice(0, 10)
}
