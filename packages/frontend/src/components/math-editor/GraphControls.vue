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
  <fieldset v-if="graph.kind === 'function'" class="flex items-center gap-2 font-mono text-xs text-[#737269]">
    <legend class="sr-only">Visible graph range</legend>
    <label class="flex items-center gap-1.5" :for="minimumId">Min</label>
    <input
      :id="minimumId"
      v-model.number="minimum"
      type="number"
      class="w-20 rounded-md border border-[#d6d5cb] bg-white px-2 py-1.5 text-[#34342f] outline-none focus:border-[#78998f] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
      @change="emit('boundsChange')"
    />
    <label class="flex items-center gap-1.5" :for="maximumId">Max</label>
    <input
      :id="maximumId"
      v-model.number="maximum"
      type="number"
      class="w-20 rounded-md border border-[#d6d5cb] bg-white px-2 py-1.5 text-[#34342f] outline-none focus:border-[#78998f] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
      @change="emit('boundsChange')"
    />
  </fieldset>
  <div v-else class="flex rounded-md border border-[#d6d5cb] bg-[#f7f7f2] p-0.5" role="group" aria-label="History range">
    <button
      v-for="range in ranges"
      :key="range"
      type="button"
      class="rounded px-2.5 py-1 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
      :class="range === activeRange ? 'bg-white text-[#2e6559] shadow-sm' : 'text-[#85847b] hover:text-[#45453f]'"
      :aria-pressed="range === activeRange"
      @click="emit('rangeChange', range)"
    >{{ range }}</button>
  </div>
</template>
