<script setup lang="ts">
import { useId } from 'vue'
import type { CurrencyHistoryRange, GraphState } from './types'

defineProps<{
  graph: GraphState
  ranges: readonly CurrencyHistoryRange[]
  activeRange: CurrencyHistoryRange
}>()

const minimum = defineModel<number>('minimum', { required: true })
const maximum = defineModel<number>('maximum', { required: true })
const emit = defineEmits<{ rangeChange: [range: CurrencyHistoryRange]; boundsChange: [] }>()
const minimumId = useId()
const maximumId = useId()
</script>

<template>
  <fieldset v-if="graph.kind === 'function'" class="flex items-center gap-2 font-mono text-xs text-ink-muted">
    <legend class="sr-only">Visible graph range</legend>
    <label class="flex items-center gap-1.5" :for="minimumId">Min</label>
    <input
      :id="minimumId"
      v-model.number="minimum"
      type="number"
      class="w-20 rounded-md border border-border bg-surface px-2 py-1.5 text-ink outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      @change="emit('boundsChange')"
    />
    <label class="flex items-center gap-1.5" :for="maximumId">Max</label>
    <input
      :id="maximumId"
      v-model.number="maximum"
      type="number"
      class="w-20 rounded-md border border-border bg-surface px-2 py-1.5 text-ink outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      @change="emit('boundsChange')"
    />
  </fieldset>
  <div v-else class="flex rounded-md border border-border bg-surface-muted p-0.5" role="group" aria-label="History range">
    <button
      v-for="range in ranges"
      :key="range"
      type="button"
      class="rounded px-2.5 py-1 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      :class="range === activeRange ? 'bg-surface text-accent shadow-sm' : 'text-ink-subtle hover:text-ink'"
      :aria-pressed="range === activeRange"
      @click="emit('rangeChange', range)"
    >{{ range }}</button>
  </div>
</template>
