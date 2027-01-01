<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useEventBus } from '@vueuse/core'
import type { AnalysisMode } from './math-editor/types'
import { MathDocument } from '@numscratch/math-engine'
import type { NumscratchDocumentData, Organization } from '@/database/documents'
import AppDialog from '@/components/AppDialog.vue'
import { copyText } from '@/services/clipboard'

type PaletteAction = 'create' | 'toggle-sidebar' | 'math-input' | AnalysisMode

interface PaletteItem {
  id: string
  label: string
  detail: string
  icon: string
  shortcut?: string
  documentId?: string
  searchText?: string
  organization?: Organization
  action?: PaletteAction
}

const props = defineProps<{
  documents: NumscratchDocumentData[]
  activeDocumentId: string
  sidebarCollapsed: boolean
  currencyRates?: Readonly<Record<string, number>>
}>()

const emit = defineEmits<{
  close: []
  create: []
  'math-input': []
  open: [id: string]
  'toggle-sidebar': []
}>()

const query = ref('')
const analysisCommands = useEventBus<AnalysisMode>('numscratch:analysis')
const selectedIndex = ref(0)
const searchInput = ref<HTMLInputElement>()

const actionItems = computed<PaletteItem[]>(() => [
  {
    id: 'action-create',
    label: 'New document',
    detail: 'Create a blank Numscratch document',
    icon: 'ti-file-plus',
    shortcut: 'Ctrl N',
    action: 'create',
  },
  {
    id: 'action-sidebar',
    label: props.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
    detail: 'Toggle the document navigation',
    icon: props.sidebarCollapsed ? 'ti-layout-sidebar-left-expand' : 'ti-layout-sidebar-left-collapse',
    shortcut: 'Ctrl B',
    action: 'toggle-sidebar',
  },
  {
    id: 'action-math-input',
    label: 'Toggle math input',
    detail: 'Open the keypad and language library',
    icon: 'ti-book-2',
    shortcut: 'Ctrl Shift M',
    action: 'math-input',
  },
  ...(props.activeDocumentId ? [
    { id: 'action-what-if', label: 'What-if', detail: 'Compare scenarios side by side', icon: 'ti-columns-3', action: 'What-if' },
    { id: 'action-goal', label: 'Goal seek', detail: 'Find an input for a target result', icon: 'ti-target-arrow', action: 'Goal seek' },
    { id: 'action-rename', label: 'Rename', detail: 'Rename a variable or function throughout this document', icon: 'ti-pencil', action: 'Rename' },
  ] satisfies PaletteItem[] : []),
])

const documentItems = computed<PaletteItem[]>(() =>
  props.documents.map((document) => ({
    id: `document-${document.id}`,
    label: document.title,
    organization: document.organization,
    searchText: [document.content, document.organization?.folder, ...(document.organization?.tags ?? [])].join('\n'),
    detail: document.content.split('\n').find((line) => line.trim())?.trim() || 'Empty document',
    icon: document.ownerId === 'local' ? 'ti-device-laptop' : 'ti-cloud',
    shortcut: document.id === props.activeDocumentId ? 'Current' : undefined,
    documentId: document.id,
  })),
)

const filteredItems = computed(() => {
  const normalizedQuery = query.value.trim().toLowerCase()
  const filter = normalizedQuery.match(/^(is|folder|tag):(.+)$/)
  if (filter) {
    const value = filter[2]!.trim()
    return documentItems.value.filter(({ organization }) => {
      if (filter[1] === 'folder') return organization?.folder.toLowerCase() === value
      if (filter[1] === 'tag') return organization?.tags.some(tag => tag.toLowerCase() === value)
      if (value === 'favorite') return organization?.favorite
      if (value === 'pinned') return organization?.pinned
      return value === 'unfiled' && !organization?.folder
    })
  }
  const items = [...actionItems.value, ...documentItems.value]
  if (!normalizedQuery) return items
  return items.flatMap(item => {
    const text = item.searchText ?? item.detail
    const match = text.toLowerCase().indexOf(normalizedQuery)
    if (match < 0) return item.label.toLowerCase().includes(normalizedQuery) ? [item] : []
    const start = Math.max(text.lastIndexOf('\n', match - 1) + 1, match - 30)
    return [{ ...item, detail: text.slice(start, match + normalizedQuery.length + 80).split('\n')[0]!.trim() }]
  })
})

const calculationResult = computed(() => {
  const expression = query.value.trim()
  if (!expression || filteredItems.value.length > 0) return null

  try {
    const calculation = new MathDocument(expression, { currencyRates: props.currencyRates })
    const result = calculation
      .getSnapshot()
      .lines.filter((line) => line.source.trim().length > 0)
      .at(-1)
    if (!result || result.error || !result.formatted || result.value?.kind === 'function') return null
    return result.formatted
  } catch {
    return null
  }
})

watch(filteredItems, () => {
  selectedIndex.value = 0
})

function runItem(item: PaletteItem): void {
  if (item.documentId) emit('open', item.documentId)
  else if (item.action === 'create') emit('create')
  else if (item.action === 'toggle-sidebar') emit('toggle-sidebar')
  else if (item.action === 'math-input') emit('math-input')
  else if (item.action) analysisCommands.emit(item.action)
  emit('close')
}

async function copyCalculation(): Promise<void> {
  const result = calculationResult.value
  if (!result) return
  try {
    await copyText(result)
  } catch {
    // The modal still closes if the browser denies both clipboard methods.
  }
  emit('close')
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    selectedIndex.value = (selectedIndex.value + 1) % Math.max(filteredItems.value.length, 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    selectedIndex.value =
      (selectedIndex.value - 1 + filteredItems.value.length) % Math.max(filteredItems.value.length, 1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const item = filteredItems.value[selectedIndex.value]
    if (item) runItem(item)
    else if (calculationResult.value) void copyCalculation()
  }
}

void nextTick(() => searchInput.value?.focus())
</script>

<template>
  <AppDialog aria-label="Search Numscratch" @close="emit('close')">
    <div class="overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
      <label class="flex items-center gap-3 border-b border-border px-4">
        <i class="ti ti-search text-lg text-ink-muted" aria-hidden="true" />
        <span class="sr-only">Search documents and commands</span>
        <input
          ref="searchInput"
          v-model="query"
          type="search"
          class="h-13 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-subtle"
          placeholder="Search documents and commands…"
          autocomplete="off"
          @keydown="handleKeydown"
        />
        <kbd class="rounded border border-border bg-surface-muted px-1.5 py-0.5 text-[0.62rem] text-ink-muted">Esc</kbd>
      </label>

      <div class="max-h-[min(27rem,65vh)] overflow-y-auto p-2" role="listbox" aria-label="Search results">
        <button
          v-for="(item, index) in filteredItems"
          :id="`palette-item-${index}`"
          :key="item.id"
          type="button"
          role="option"
          :aria-selected="selectedIndex === index"
          class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
          :class="selectedIndex === index ? 'bg-accent-soft' : 'hover:bg-hover'"
          @click="runItem(item)"
          @mouseenter="selectedIndex = index"
        >
          <span class="grid size-8 shrink-0 place-items-center rounded-md bg-warm-soft text-warm" aria-hidden="true">
            <i class="ti text-base" :class="item.icon" />
          </span>
          <span class="min-w-0 flex-1">
            <strong class="block truncate text-sm font-medium text-ink">{{ item.label }}</strong>
            <small class="block truncate text-[0.68rem] text-ink-subtle">{{ item.detail }}</small>
          </span>
          <kbd v-if="item.shortcut" class="shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 text-[0.62rem] text-ink-muted">
            {{ item.shortcut }}
          </kbd>
        </button>

        <div
          v-if="calculationResult"
          class="flex items-center gap-3 rounded-lg bg-accent-soft px-3 py-3"
          role="status"
          aria-live="polite"
        >
          <span class="grid size-9 shrink-0 place-items-center rounded-md bg-accent-soft-strong text-accent" aria-hidden="true">
            <i class="ti ti-calculator text-lg" />
          </span>
          <span class="min-w-0 flex-1">
            <small class="font-mono block truncate text-[0.68rem] text-ink-muted">{{ query.trim() }}</small>
            <strong class="font-mono block truncate text-base font-semibold text-accent">
              = {{ calculationResult }}
            </strong>
          </span>
        </div>

        <p v-else-if="filteredItems.length === 0" class="px-4 py-10 text-center text-sm text-ink-subtle">
          No matching documents or commands.
        </p>
      </div>

      <footer class="flex items-center gap-4 border-t border-border px-4 py-2 text-[0.62rem] text-ink-subtle">
        <template v-if="filteredItems.length > 0">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Open</span>
          <span class="ml-auto">Alt ↑/↓ Switch documents</span>
        </template>
        <span v-else-if="calculationResult"><kbd>↵</kbd> Copy result and close</span>
        <span v-else>Try a calculation, conversion, document, or command</span>
      </footer>
    </div>
  </AppDialog>
</template>
