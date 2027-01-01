<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { parameterOf, type LineResult } from '@numscratch/math-engine'
import { copyText } from '@/services/clipboard'

const props = defineProps<{
  lines: LineResult[]
  activeCompletionLine?: number
  highlighted: Set<number>
  allowGoal: boolean
}>()

const emit = defineEmits<{
  openGraph: [line: LineResult]
  change: [index: number, value: number]
  goal: [index: number]
}>()
const rows = computed(() => props.lines.map(line => {
  const parameter = parameterOf(line)
  return {
    line,
    control: parameter?.kind === 'literal' ? undefined : parameter,
    canSeek: !parameter && (line.value?.kind === 'quantity' || line.value?.kind === 'currency'),
    graph: ['function', 'currency', 'list', 'object'].includes(line.value?.kind ?? ''),
  }
}))
const feedback = ref<{ id: number, message: string }>()
let timer: number | undefined
async function copy(line: LineResult) {
  let message = 'Copied'
  try { await copyText(line.formatted) } catch { message = 'Copy failed' }
  feedback.value = { id: line.id, message }
  window.clearTimeout(timer)
  timer = window.setTimeout(() => { feedback.value = undefined }, 1300)
}
onBeforeUnmount(() => window.clearTimeout(timer))

function change(index: number, event: Event) {
  const input = event.target as HTMLInputElement
  if (Number.isFinite(input.valueAsNumber) && input.valueAsNumber !== rows.value[index]?.control?.value) {
    emit('change', index, input.valueAsNumber)
  }
  else if (event.type === 'change') input.value = String(rows.value[index]?.control?.value ?? '')
}
</script>

<template>
  <div aria-label="Calculation results" role="region">
    <div v-for="({ line, control, graph, canSeek }, index) in rows" :key="index"
      class="group/result flex h-[var(--line-height)] min-w-max items-center gap-2 whitespace-nowrap">
      <template v-if="line.error && index !== activeCompletionLine">
        <span class="max-w-[28rem] truncate text-red-700 dark:text-red-400" role="alert" :title="line.error">! {{ line.error }}</span>
      </template>
      <template v-else-if="line.formatted && index !== activeCompletionLine">
        <span aria-hidden="true" class="relative text-ink-subtle">
          <span class="absolute -left-2.5 top-1/2 size-1 -translate-y-1/2 rounded-full bg-accent transition-opacity duration-100 motion-reduce:transition-none"
            :class="highlighted.has(line.id) ? 'opacity-50 delay-200' : 'opacity-0'" />=
        </span>
        <input v-if="control" :type="control.kind === 'slider' ? 'range' : 'number'"
          class="h-6 w-24 rounded border-border bg-surface-muted px-1 text-ink accent-accent focus-visible:outline-accent"
          :aria-label="line.definition" :value="control.value" :min="control.min" :max="control.max"
          :step="control.step ?? (control.kind === 'slider' && [control.min, control.max, control.value].every(Number.isInteger) ? 1 : 'any')"
          @input="change(index, $event)" @change="change(index, $event)" />
        <span v-if="line.value?.kind === 'color'" class="size-4 rounded border border-border"
          :style="{ backgroundColor: line.formatted }" />
        <button v-if="graph" type="button" class="grid size-6 shrink-0 place-items-center rounded text-accent hover:bg-accent-soft"
          :aria-label="'Open chart for ' + (line.definition ?? line.source)" title="Open chart" @click="emit('openGraph', line)">
          <i class="ti ti-chart-line" />
        </button>
        <button type="button" class="max-w-[32rem] truncate rounded px-1 font-medium text-accent hover:bg-accent-soft"
          :title="'Copy ' + line.formatted" @click="copy(line)">
          {{ line.formatted }}
        </button>
        <span v-if="feedback?.id === line.id" role="status" class="text-xs">{{ feedback.message }}</span>
        <button v-if="allowGoal && canSeek"
          type="button" class="size-6 rounded text-ink-muted opacity-0 transition-opacity hover:bg-accent-soft hover:opacity-100 focus:opacity-100 group-hover/result:opacity-50 group-hover/result:hover:opacity-100 group-hover/result:focus:opacity-100"
          title="Goal seek" :aria-label="'Goal seek for line ' + (index + 1)" @click="emit('goal', index)">
          <i class="ti ti-target-arrow" />
        </button>
      </template>
    </div>
  </div>
</template>
