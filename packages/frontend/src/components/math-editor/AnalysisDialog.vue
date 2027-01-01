<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { changeParameter, displayedNumber, MathDocument, parameterOf, renameVariable, seekGoal, type LineResult } from '@numscratch/math-engine'
import AppDialog from '@/components/AppDialog.vue'
import type { AnalysisMode } from './types'

const props = defineProps<{
  mode: AnalysisMode
  lines: LineResult[]
  initialOutput?: number
  rates?: Readonly<Record<string, number>>
  readOnly?: boolean
}>()
const emit = defineEmits<{ close: [], apply: [source: string] }>()
const variables = computed(() => props.lines.flatMap((line, index) => {
  const param = parameterOf(line)
  return param && (!props.readOnly || param.kind !== 'literal') ? [{ index, param, name: line.definition! }] : []
}))
const definitions = computed(() => props.lines.flatMap(l =>
  l.definition && !l.definition.includes('.') && !/^\s*unit\s/.test(l.source) ? [l.definition] : []))
const outputs = computed(() => props.lines.flatMap((line, index) => {
  if (line.value?.kind !== 'currency' && line.value?.kind !== 'quantity') return []
  if (parameterOf(line)) return []
  return [{ index, label: line.definition ?? line.source, line }]
}))
const output = ref(outputs.value.find(o => o.index === props.initialOutput)?.index ?? outputs.value.at(-1)?.index)
const goalVariables = computed(() => {
  const byId = new Map(props.lines.map(l => [l.id, l]))
  const ids = new Set(output.value === undefined ? [] : props.lines[output.value]?.dependencies)
  for (const id of ids) {
    for (const dependency of byId.get(id)?.dependencies ?? []) ids.add(dependency)
  }
  return variables.value.filter(v => ids.has(props.lines[v.index]!.id))
})
const variable = ref(goalVariables.value[0]?.index)
watch(goalVariables, choices => {
  if (!choices.some(v => v.index === variable.value)) variable.value = choices[0]?.index
})
const target = ref<number | ''>('')
const from = ref(definitions.value[0])
const to = ref('')
const error = ref('')
const solution = ref<number>()
const goalLine = computed(() => output.value === undefined ? undefined : props.lines[output.value])
const goalUnit = computed(() => {
  const value = goalLine.value?.value
  return value?.kind === 'currency' ? value.currency : value?.kind === 'quantity' ? value.displayUnit?.symbol : ''
})
type Scenario = { name: string, values: Record<number, number | ''> }
const scenarios = ref<Scenario[]>([])
function addScenario() {
  scenarios.value.push({ name: 'Scenario ' + (scenarios.value.length + 1), values: Object.fromEntries(variables.value.map(v => [v.index, v.param.value])) })
}
if (props.mode === 'What-if') { addScenario(); addScenario() }
function buildSource(values: Scenario['values']) {
  return props.lines.map((line, index) => {
    const value = values[index]
    if (value === undefined) return line.source
    if (value === '') throw new Error('Enter all values')
    return changeParameter(line, value)
  }).join('\n')
}
const previews = computed(() => scenarios.value.map(scenario => {
  try {
    const source = buildSource(scenario.values)
    const lines = new MathDocument(source, { currencyRates: props.rates }).getSnapshot().lines
    return { source, lines }
  } catch (e) { return { error: (e as Error).message } }
}))
function submit() {
  error.value = ''
  try {
    if (props.mode === 'Rename' && from.value) {
      emit('apply', renameVariable(props.lines, from.value, to.value.trim()))
    } else if (variable.value !== undefined && output.value !== undefined && target.value !== '') {
      if (solution.value !== undefined) emit('apply', buildSource({ [variable.value]: solution.value }))
      else solution.value = seekGoal(props.lines, variable.value, output.value, target.value, { currencyRates: props.rates })
    }
  } catch (e) { error.value = (e as Error).message }
}
watch([variable, output, target, from, to], () => { error.value = ''; solution.value = undefined })
</script>

<template>
  <AppDialog :wide="mode === 'What-if'" :aria-label="mode" @close="emit('close')">
    <section class="analysis max-h-[85dvh] overflow-auto rounded-xl border border-border bg-surface p-5 text-sm text-ink shadow-xl">
      <header class="mb-4 flex items-center justify-between">
        <h2 class="text-lg font-semibold">{{ mode }}</h2>
        <button aria-label="Close" @click="emit('close')"><i class="ti ti-x" /></button>
      </header>
      <p v-if="mode === 'Rename' && !definitions.length">Define a variable first, for example price = 25.</p>
      <p v-else-if="mode !== 'Rename' && !variables.length">Add an input such as price = input(25) or hours = slider(0, 40, 20).</p>
      <template v-else-if="mode === 'What-if'">
        <p class="mb-4 text-ink-muted">Compare values side by side. Only the column you apply changes {{ readOnly ? 'your preview' : 'the document' }}. Closing discards the other scenarios.</p>
        <div class="overflow-x-auto">
          <table class="w-full text-right tabular-nums">
            <thead><tr>
              <th class="text-left">Variable</th><th>Current</th>
              <th v-for="(scenario, i) in scenarios" :key="i">
                <div class="flex items-center gap-1">
                  <input v-model="scenario.name" class="min-w-28" :aria-label="'Scenario name ' + (i + 1)" />
                  <button v-if="scenarios.length > 1" :aria-label="'Remove ' + scenario.name" @click="scenarios.splice(i, 1)"><i class="ti ti-x" /></button>
                </div>
              </th>
            </tr></thead>
            <tbody>
              <tr v-for="v in variables" :key="v.index">
                <th class="text-left">{{ v.name }}</th><td>{{ lines[v.index]?.formatted }}</td>
                <td v-for="(scenario, i) in scenarios" :key="i">
                  <input v-model.number="scenario.values[v.index]" type="number" class="text-right"
                    :step="v.param.step ?? 'any'" :min="v.param.min" :max="v.param.max" :aria-label="scenario.name + ' ' + v.name" />
                </td>
              </tr>
              <tr v-for="item in outputs" :key="item.index" class="text-accent">
                <th class="max-w-56 truncate text-left" :title="item.label">{{ item.label }}</th><td>{{ item.line.formatted }}</td>
                <td v-for="(preview, i) in previews" :key="i">{{ preview.lines?.[item.index]?.error ?? preview.lines?.[item.index]?.formatted ?? '—' }}</td>
              </tr>
              <tr><td colspan="2" /><td v-for="(preview, i) in previews" :key="i">
                <small v-if="preview.error" class="text-red-500">{{ preview.error }}</small>
                <button v-else-if="preview.source" class="primary" :aria-label="'Apply ' + scenarios[i]?.name" @click="emit('apply', preview.source)">Apply</button>
              </td></tr>
            </tbody>
          </table>
        </div>
        <button class="mt-3 text-accent" @click="addScenario">+ Add scenario</button>
      </template>
      <p v-else-if="mode === 'Goal seek' && !outputs.length">Add a calculated result, for example total = hours * price.</p>
      <form v-else class="grid gap-4" @submit.prevent="submit">
        <template v-if="mode === 'Rename'">
          <label>Variable or function<select v-model="from"><option v-for="name in definitions" :key="name">{{ name }}</option></select></label>
          <label>New name<input v-model="to" autofocus required /></label>
        </template>
        <template v-else>
          <label>Result<select v-model="output"><option v-for="o in outputs" :key="o.index" :value="o.index">{{ o.label }}</option></select></label>
          <label>Target {{ goalUnit }}<input v-model.number="target" autofocus required type="number" step="any"
            :placeholder="goalLine ? String(displayedNumber(goalLine.value)) : ''" /></label>
          <label>By changing<select v-model="variable"><option v-for="v in goalVariables" :key="v.index" :value="v.index">{{ v.name }} ({{ lines[v.index]?.formatted }})</option></select></label>
          <p v-if="!goalVariables.length" role="status">This result does not depend on an adjustable variable.</p>
          <p v-if="solution !== undefined && variable !== undefined" class="rounded bg-accent-soft p-3 font-mono text-accent">{{ changeParameter(lines[variable]!, solution) }}</p>
        </template>
        <p v-if="error" role="alert" class="text-red-500">{{ error }}</p>
        <button :disabled="mode === 'Goal seek' && !goalVariables.length" class="primary justify-self-end disabled:opacity-40">{{ mode === 'Rename' ? 'Rename everywhere' : solution === undefined ? 'Find value' : 'Apply value' }}</button>
      </form>
    </section>
  </AppDialog>
</template>

<style scoped>
@reference "../../assets/main.css";
input, select { @apply block w-full min-w-0 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-ink focus:outline-accent; }
label { @apply grid min-w-0 gap-1.5 text-ink-muted; }
button { @apply rounded-md px-2 py-1.5 hover:bg-hover focus-visible:outline-accent; }
.primary { @apply bg-accent-soft px-4 font-medium text-accent hover:bg-accent-hover hover:text-white; }
td, th { @apply border-b border-border p-2 whitespace-nowrap; }
</style>
