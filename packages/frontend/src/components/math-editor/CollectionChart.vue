<script setup lang="ts">
import { computed, ref } from 'vue'
import type { EChartsOption } from 'echarts'
import { displayedNumber, type LineResult } from '@numscratch/math-engine'
import GraphDialog from '@/components/GraphDialog.vue'

const props = defineProps<{ line: LineResult }>()
defineEmits<{ close: [] }>()
const type = ref(props.line.chart ?? 'bar')
const chart = computed<{ option?: EChartsOption, error?: string }>(() => {
  const value = props.line.value
  const entries = value?.kind === 'object' ? Object.entries(value.entries)
    : value?.kind === 'list' ? value.items.map((item, index) => [String(index + 1), item] as const) : []
  const first = entries[0]?.[1]
  if (!first) return { error: 'Add values to this collection first.' }
  const labels = entries.map(([label]) => label)
  const data: number[] = []
  for (const [, item] of entries) {
    if (item.kind === 'quantity' && first.kind === 'quantity' &&
        JSON.stringify(item.dimension) === JSON.stringify(first.dimension)) {
      data.push(displayedNumber({ ...item, displayUnit: first.displayUnit }))
    } else if (item.kind === 'currency' && first.kind === 'currency' && item.currency === first.currency) {
      data.push(item.amount)
    } else return { error: 'Use numeric values with compatible units or a single currency.' }
  }
  if (!data.every(Number.isFinite)) return { error: 'Chart values must be finite.' }
  if (type.value === 'pie' && (data.some(n => n < 0) || data.every(n => n === 0))) {
    return { error: 'Pie charts need non-negative values with a positive total.' }
  }
  const unit = first.kind === 'currency' ? first.currency : first.kind === 'quantity' ? first.displayUnit?.symbol : ''
  const tooltip = { renderMode: 'richText' as const }
  if (type.value === 'pie') return { option: {
    tooltip, color: ['#059669', '#6366f1', '#d97706', '#0891b2', '#db2777', '#84cc16', '#9333ea'],
    series: [{ type: 'pie', radius: ['32%', '68%'], name: unit,
      data: labels.map((name, i) => ({ name, value: data[i]! })),
      label: { formatter: '{b}  {d}%' } }],
  } }
  return { option: {
    tooltip, grid: { left: 70, right: 40, bottom: 60 },
    xAxis: { type: 'category', data: labels }, yAxis: { type: 'value', name: unit },
    series: [{ type: type.value, data, name: unit, barMaxWidth: 96 }],
  } }
})
</script>

<template>
  <GraphDialog :title="line.definition ?? 'Collection'" :subtitle="line.source" :option="chart.option"
    :error="chart.error" @close="$emit('close')">
    <template #controls>
      <select v-model="type" class="rounded-md border border-border bg-surface px-2 py-1 text-sm" aria-label="Chart type">
        <option value="bar">Bar</option><option value="line">Line</option><option value="pie">Pie</option>
      </select>
    </template>
  </GraphDialog>
</template>
