<script setup lang="ts">
import { computed, ref } from 'vue'
import { getLanguageCompletions, type LanguageCompletion } from '@numscratch/math-engine'
import type { MathInputRequest } from './types'

type LibraryCategory = 'all' | 'examples' | LanguageCompletion['kind']

interface ExampleEntry {
  title: string
  detail: string
  text: string
  icon: string
}

interface LibraryEntry {
  completion: LanguageCompletion
  detail: string
  icon: string
  searchText: string
}

interface MathKey extends MathInputRequest {
  label: string
  ariaLabel: string
  accent?: boolean
}

const emit = defineEmits<{ close: []; input: [request: MathInputRequest] }>()

const query = ref('')
const activeCategory = ref<LibraryCategory>('all')
const categories: ReadonlyArray<{ value: LibraryCategory; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'function', label: 'Functions' },
  { value: 'unit', label: 'Units' },
  { value: 'currency', label: 'Currencies' },
  { value: 'constant', label: 'Constants' },
  { value: 'keyword', label: 'Keywords' },
  { value: 'examples', label: 'Examples' },
]

const examples: readonly ExampleEntry[] = [
  { title: 'Variables', detail: 'Reuse values in later calculations', text: 'price = 120\ntax = price * 0.19\nprice + tax', icon: 'ti-variable' },
  { title: 'Unit conversion', detail: 'Convert compatible measurements', text: 'distance = 100 km\ndistance to miles', icon: 'ti-ruler-measure' },
  { title: 'Download time', detail: 'Combine data and transfer speed', text: 'download = 20 GB\nspeed = 100 Mbps\ndownload / speed', icon: 'ti-download' },
  { title: 'Currency conversion', detail: 'Use live exchange rates', text: 'budget = 1000€\nbudget to USD', icon: 'ti-currency-euro' },
  { title: 'Lists', detail: 'Aggregate and transform values', text: 'expenses = [10, 20, 30]\navg expenses\nexpenses / 5', icon: 'ti-list' },
  { title: 'Objects', detail: 'Group named values', text: 'accounts {\n  checking = 1000€\n  savings = 500€\n}\nsum accounts', icon: 'ti-braces' },
  { title: 'Functions', detail: 'Define and evaluate a function', text: 'f(x) = 10 * x^2\nf(5)', icon: 'ti-chart-function' },
  { title: 'Dates', detail: 'Calculate with calendar values', text: 'today + 30 days\n2026-08-03 - 2026-06-01', icon: 'ti-calendar' },
  { title: 'Electric power', detail: 'Derive units dynamically', text: 'voltage = 230 V\ncurrent = 10 A\nvoltage * current', icon: 'ti-bolt' },
]

const mathKeys: readonly MathKey[] = [
  { label: 'sin', ariaLabel: 'Sine', text: 'sin()', cursorOffset: 4 },
  { label: 'cos', ariaLabel: 'Cosine', text: 'cos()', cursorOffset: 4 },
  { label: 'tan', ariaLabel: 'Tangent', text: 'tan()', cursorOffset: 4 },
  { label: 'ln', ariaLabel: 'Natural logarithm', text: 'ln()', cursorOffset: 3 },
  { label: 'log', ariaLabel: 'Logarithm', text: 'log()', cursorOffset: 4 },
  { label: '√', ariaLabel: 'Square root', text: 'sqrt()', cursorOffset: 5 },
  { label: '(', ariaLabel: 'Open parenthesis', text: '(' },
  { label: ')', ariaLabel: 'Close parenthesis', text: ')' },
  { label: '%', ariaLabel: 'Percent', text: '%' },
  { label: '!', ariaLabel: 'Factorial', text: '!' },
  { label: 'x²', ariaLabel: 'Squared', text: '^2' },
  { label: '⌫', ariaLabel: 'Backspace', text: '', action: 'backspace' },
  { label: '7', ariaLabel: 'Seven', text: '7' },
  { label: '8', ariaLabel: 'Eight', text: '8' },
  { label: '9', ariaLabel: 'Nine', text: '9' },
  { label: '÷', ariaLabel: 'Divide', text: '/', accent: true },
  { label: 'π', ariaLabel: 'Pi', text: 'pi' },
  { label: 'xʸ', ariaLabel: 'Exponent', text: '^' },
  { label: '4', ariaLabel: 'Four', text: '4' },
  { label: '5', ariaLabel: 'Five', text: '5' },
  { label: '6', ariaLabel: 'Six', text: '6' },
  { label: '×', ariaLabel: 'Multiply', text: '*', accent: true },
  { label: '[', ariaLabel: 'Open bracket', text: '[' },
  { label: ']', ariaLabel: 'Close bracket', text: ']' },
  { label: '1', ariaLabel: 'One', text: '1' },
  { label: '2', ariaLabel: 'Two', text: '2' },
  { label: '3', ariaLabel: 'Three', text: '3' },
  { label: '−', ariaLabel: 'Subtract', text: '-', accent: true },
  { label: '{', ariaLabel: 'Open brace', text: '{' },
  { label: '}', ariaLabel: 'Close brace', text: '}' },
  { label: '0', ariaLabel: 'Zero', text: '0' },
  { label: '.', ariaLabel: 'Decimal point', text: '.' },
  { label: ',', ariaLabel: 'Comma', text: ', ' },
  { label: '+', ariaLabel: 'Add', text: '+', accent: true },
  { label: '=', ariaLabel: 'Equals', text: '=', accent: true },
  { label: '↵', ariaLabel: 'New line', text: '\n' },
]

const currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' })

function currencySymbol(currency: string): string {
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).formatToParts(0).find((part) => part.type === 'currency')?.value ?? currency
}

const completions: readonly LibraryEntry[] = getLanguageCompletions().map((completion) => {
  if (completion.kind !== 'currency') {
    return {
      completion,
      detail: completion.detail,
      icon: completion.kind.slice(0, 1).toUpperCase(),
      searchText: `${completion.label} ${completion.detail}`.toLowerCase(),
    }
  }
  const name = currencyNames.of(completion.label) ?? completion.label
  return {
    completion,
    detail: name,
    icon: currencySymbol(completion.label),
    searchText: `${completion.label} ${name}`.toLowerCase(),
  }
})
const filteredCompletions = computed(() => {
  const normalizedQuery = query.value.trim().toLowerCase()
  if (activeCategory.value === 'examples') return []
  return completions.filter(({ completion, searchText }) => {
    const categoryMatches =
      activeCategory.value === 'all' || completion.kind === activeCategory.value
    const queryMatches = normalizedQuery.length === 0 || searchText.includes(normalizedQuery)
    return categoryMatches && queryMatches
  })
})
const filteredExamples = computed(() => {
  if (activeCategory.value !== 'examples') return []
  const normalizedQuery = query.value.trim().toLowerCase()
  return examples.filter((example) =>
    normalizedQuery.length === 0 ||
    `${example.title} ${example.detail} ${example.text}`.toLowerCase().includes(normalizedQuery),
  )
})
const visibleEntryCount = computed(() =>
  activeCategory.value === 'examples' ? filteredExamples.value.length : filteredCompletions.value.length,
)

function insertCompletion(completion: LanguageCompletion): void {
  const closingParenthesis = completion.insertText.indexOf(')')
  emit('input', {
    text: completion.insertText,
    cursorOffset:
      completion.kind === 'function' && closingParenthesis >= 0
        ? closingParenthesis
        : completion.insertText.length,
  })
}

function insertExample(example: ExampleEntry): void {
  emit('input', { text: example.text, cursorOffset: example.text.length, block: true })
}
</script>

<template>
  <section
    id="math-input-panel"
    class="relative z-20 flex h-[min(23rem,70vh)] min-h-0 w-full shrink-0 flex-col border-t border-[#d3d2ca] bg-[#f9f9f5] shadow-[0_-18px_45px_rgb(35_35_31_/_13%)]"
    role="region"
    aria-labelledby="math-input-panel-title"
    @keydown.esc="emit('close')"
  >
    <header class="flex shrink-0 items-center justify-between border-b border-[#deded8] px-4 py-2.5">
      <div class="flex min-w-0 items-center gap-2.5">
        <span class="grid size-7 place-items-center rounded-md bg-[#e7eee9] text-[#365f55]" aria-hidden="true">
          <i class="ti ti-book-2 text-base" />
        </span>
        <div class="min-w-0">
          <h2 id="math-input-panel-title" class="text-sm font-semibold text-[#34342f]">Math input</h2>
          <p class="text-[0.68rem] text-[#85847b]">Insert symbols, functions, units, and currencies</p>
        </div>
      </div>
      <button
        type="button"
        class="grid size-8 place-items-center rounded-md text-[#737269] hover:bg-black/5 hover:text-[#34342f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72]"
        aria-label="Close math input"
        title="Close"
        @click="emit('close')"
      >
        <i class="ti ti-chevron-down text-lg" aria-hidden="true" />
      </button>
    </header>

    <div class="grid min-h-0 flex-1 grid-cols-[minmax(22rem,0.9fr)_minmax(24rem,1.25fr)] max-[900px]:grid-cols-1 max-[900px]:overflow-y-auto">
      <fieldset class="min-w-0 overflow-y-auto border-r border-[#deded8] p-4 max-[900px]:border-r-0 max-[900px]:border-b">
        <div class="grid grid-cols-6 gap-1.5">
          <button
            v-for="key in mathKeys"
            :key="`${key.label}-${key.ariaLabel}`"
            type="button"
            class="font-mono grid min-h-10 place-items-center rounded-md border border-[#deded8] bg-[#fffffc] px-1 text-sm font-medium text-[#45453f] shadow-sm transition hover:border-[#b9c9c3] hover:bg-[#f0f5f2] active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
            :class="key.accent ? 'text-[#2e6559]' : undefined"
            :aria-label="key.ariaLabel"
            :title="key.ariaLabel"
            @click="emit('input', key)"
          >
            {{ key.label }}
          </button>
        </div>
      </fieldset>

      <section class="flex min-h-0 min-w-0 flex-col p-4" aria-labelledby="math-library-title">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">

          <div class="flex flex-wrap gap-1 overflow-x-auto" role="group" aria-label="Library category">
            <button
              v-for="category in categories"
              :key="category.value"
              type="button"
              class="shrink-0 rounded-md px-2.5 py-1 text-[0.7rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
              :class="activeCategory === category.value ? 'bg-[#365f55] text-white' : 'bg-black/[0.035] text-[#696860] hover:bg-black/[0.065]'"
              :aria-pressed="activeCategory === category.value"
              @click="activeCategory = category.value"
            >
              {{ category.label }}
            </button>
          </div>

          <label class="relative min-w-44 flex-1 sm:max-w-64">
            <span class="sr-only">Search math library</span>
            <i class="ti ti-search pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-[#9a998f]" aria-hidden="true" />
            <input
              v-model="query"
              type="search"
              class="font-mono w-full rounded-md border border-[#d6d5cb] bg-[#fffffc] py-1.5 pr-2.5 pl-8 text-xs text-[#45453f] outline-none placeholder:text-[#aaa99f] focus:border-[#78998f] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
              placeholder="Search library…"
            />
          </label>
        </div>

        <div
          id="math-library-panel"
          class="min-h-0 flex-1 overflow-y-auto pr-1"
          role="region"
          aria-label="Library entries"
          tabindex="0"
        >
          <p class="sr-only" aria-live="polite">{{ visibleEntryCount }} library entries</p>
          <div v-if="activeCategory === 'examples' && filteredExamples.length > 0" class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
            <button
              v-for="example in filteredExamples"
              :key="example.title"
              type="button"
              class="group min-w-0 rounded-lg border border-[#deded8] bg-[#fffffc] p-3 text-left transition-colors hover:border-[#b9c9c3] hover:bg-[#f5f8f6] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
              :aria-label="`Insert ${example.title} example`"
              @click="insertExample(example)"
            >
              <span class="mb-2 flex items-center gap-2">
                <span class="grid size-7 place-items-center rounded-md bg-[#e7eee9] text-[#365f55]" aria-hidden="true">
                  <i class="ti text-base" :class="example.icon" />
                </span>
                <strong class="text-xs font-semibold text-[#45453f]">{{ example.title }}</strong>
              </span>
              <small class="mb-2 block text-[0.65rem] text-[#85847b]">{{ example.detail }}</small>
              <code class="font-mono block overflow-hidden text-[0.65rem] leading-relaxed whitespace-pre text-[#67675f]">{{ example.text }}</code>
            </button>
          </div>
          <div v-else-if="filteredCompletions.length > 0" class="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-1.5">
            <button
              v-for="entry in filteredCompletions"
              :key="`${entry.completion.kind}-${entry.completion.label}`"
              type="button"
              class="group flex min-w-0 items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left transition-colors hover:border-[#d8dfdc] hover:bg-[#fffffc] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#537d72]"
              @click="insertCompletion(entry.completion)"
            >
              <span class="grid size-6 shrink-0 place-items-center rounded bg-[#eeeae1] text-[0.62rem] font-bold text-[#806148] uppercase" aria-hidden="true">
                {{ entry.icon }}
              </span>
              <span class="min-w-0">
                <strong class="font-mono block truncate text-xs font-medium text-[#45453f]">{{ entry.completion.label }}</strong>
                <small class="block truncate text-[0.62rem] text-[#929188]">{{ entry.detail }}</small>
              </span>
            </button>
          </div>
          <p v-else class="py-8 text-center text-xs text-[#929188]">No matching library entries.</p>
        </div>
      </section>
    </div>
  </section>
</template>
