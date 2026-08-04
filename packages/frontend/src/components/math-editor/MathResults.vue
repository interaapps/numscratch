<script setup lang="ts">
import type { LineResult, RuntimeValue } from '@numscratch/math-engine'

defineProps<{
  lines: LineResult[]
  activeCompletionLine?: number
}>()

const emit = defineEmits<{ openGraph: [line: LineResult] }>()

function canOpenGraph(value: RuntimeValue | undefined): boolean {
  return value?.kind === 'function' || value?.kind === 'currency'
}
</script>

<template>
  <div aria-label="Calculation results" role="region">
    <div
      v-for="(line, lineIndex) in lines"
      :key="line.id"
      class="flex h-[var(--line-height)] min-w-max items-baseline gap-[0.65rem] whitespace-nowrap"
      :title="lineIndex === activeCompletionLine ? undefined : line.error"
    >
      <span v-if="line.error && lineIndex !== activeCompletionLine" class="w-3 text-red-700 select-none dark:text-red-400" aria-hidden="true">!</span>
      <span v-else-if="line.formatted" class="w-3 text-ink-subtle select-none" aria-hidden="true">=</span>
      <button
        v-if="!line.error && lineIndex !== activeCompletionLine && canOpenGraph(line.value)"
        type="button"
        class="group/result -mx-1 inline-flex items-center gap-1.5 rounded px-1 font-medium text-accent transition-colors hover:bg-accent-soft hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        :aria-label="line.value?.kind === 'function' ? `${line.formatted}. Open function graph` : `${line.formatted}. Open currency history`"
        :title="line.value?.kind === 'function' ? 'Open function graph' : 'Open currency history'"
        @click="emit('openGraph', line)"
      >
        <span>{{ line.formatted }}</span>
        <i class="ti ti-chart-line translate-y-px text-xs opacity-0 transition-opacity group-hover/result:opacity-70 group-focus-visible/result:opacity-70" aria-hidden="true" />
      </button>
      <span
        v-else
        class="font-medium"
        :class="line.error && lineIndex !== activeCompletionLine
          ? 'max-w-[28rem] overflow-hidden text-ellipsis text-red-700 dark:text-red-400'
          : 'text-accent'"
        :role="line.error && lineIndex !== activeCompletionLine ? 'alert' : undefined"
      >{{ lineIndex === activeCompletionLine ? '' : line.error || line.formatted }}</span>
    </div>
  </div>
</template>
