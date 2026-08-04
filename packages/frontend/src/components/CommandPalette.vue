<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { MathDocument } from '@numscratch/math-engine'
import type { NumscratchDocumentData } from '@/database/documents'
import AppDialog from '@/components/AppDialog.vue'

type PaletteAction = 'create' | 'toggle-sidebar' | 'math-input'

interface PaletteItem {
  id: string
  label: string
  detail: string
  icon: string
  shortcut?: string
  documentId?: string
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
])

const documentItems = computed<PaletteItem[]>(() =>
  props.documents.map((document) => ({
    id: `document-${document.id}`,
    label: document.title,
    detail: document.content.split('\n').find((line) => line.trim())?.trim() || 'Empty document',
    icon: document.ownerId === 'local' ? 'ti-device-laptop' : 'ti-cloud',
    shortcut: document.id === props.activeDocumentId ? 'Current' : undefined,
    documentId: document.id,
  })),
)

const filteredItems = computed(() => {
  const normalizedQuery = query.value.trim().toLowerCase()
  const items = [...actionItems.value, ...documentItems.value]
  if (!normalizedQuery) return items
  return items.filter((item) =>
    `${item.label} ${item.detail}`.toLowerCase().includes(normalizedQuery),
  )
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
  emit('close')
}

function copyWithFallback(value: string): void {
  const clipboardInput = document.createElement('textarea')
  clipboardInput.value = value
  clipboardInput.setAttribute('readonly', '')
  clipboardInput.style.position = 'fixed'
  clipboardInput.style.opacity = '0'
  document.body.appendChild(clipboardInput)
  clipboardInput.select()
  document.execCommand('copy')
  clipboardInput.remove()
}

async function copyCalculation(): Promise<void> {
  const result = calculationResult.value
  if (!result) return
  try {
    await navigator.clipboard.writeText(result)
  } catch {
    try {
      copyWithFallback(result)
    } catch {
      // The modal still closes if the browser denies both clipboard methods.
    }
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
    <div class="overflow-hidden rounded-xl border border-[#d2d2ca] bg-[#fffffc] shadow-2xl">
      <label class="flex items-center gap-3 border-b border-[#deded8] px-4">
        <i class="ti ti-search text-lg text-[#77766e]" aria-hidden="true" />
        <span class="sr-only">Search documents and commands</span>
        <input
          ref="searchInput"
          v-model="query"
          type="search"
          class="h-13 min-w-0 flex-1 bg-transparent text-sm text-[#34342f] outline-none placeholder:text-[#99988f]"
          placeholder="Search documents and commands…"
          autocomplete="off"
          @keydown="handleKeydown"
        />
        <kbd class="rounded border border-[#d8d7cf] bg-[#f4f4ef] px-1.5 py-0.5 text-[0.62rem] text-[#77766e]">Esc</kbd>
      </label>

      <div class="max-h-[min(27rem,65vh)] overflow-y-auto p-2" role="listbox" aria-label="Search results">
        <button
          v-for="(item, index) in filteredItems"
          :id="`palette-item-${index}`"
          :key="item.id"
          type="button"
          role="option"
          :aria-selected="selectedIndex === index"
          class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#537d72]"
          :class="selectedIndex === index ? 'bg-[#e9f0ec]' : 'hover:bg-black/[0.035]'"
          @click="runItem(item)"
          @mouseenter="selectedIndex = index"
        >
          <span class="grid size-8 shrink-0 place-items-center rounded-md bg-[#f0eee7] text-[#6b665b]" aria-hidden="true">
            <i class="ti text-base" :class="item.icon" />
          </span>
          <span class="min-w-0 flex-1">
            <strong class="block truncate text-sm font-medium text-[#3e3e38]">{{ item.label }}</strong>
            <small class="block truncate text-[0.68rem] text-[#89887f]">{{ item.detail }}</small>
          </span>
          <kbd v-if="item.shortcut" class="shrink-0 rounded border border-[#d8d7cf] bg-white px-1.5 py-0.5 text-[0.62rem] text-[#77766e]">
            {{ item.shortcut }}
          </kbd>
        </button>

        <div
          v-if="calculationResult"
          class="flex items-center gap-3 rounded-lg bg-[#edf3ef] px-3 py-3"
          role="status"
          aria-live="polite"
        >
          <span class="grid size-9 shrink-0 place-items-center rounded-md bg-[#dce9e3] text-[#365f55]" aria-hidden="true">
            <i class="ti ti-calculator text-lg" />
          </span>
          <span class="min-w-0 flex-1">
            <small class="font-mono block truncate text-[0.68rem] text-[#77766e]">{{ query.trim() }}</small>
            <strong class="font-mono block truncate text-base font-semibold text-[#31584f]">
              = {{ calculationResult }}
            </strong>
          </span>
        </div>

        <p v-else-if="filteredItems.length === 0" class="px-4 py-10 text-center text-sm text-[#89887f]">
          No matching documents or commands.
        </p>
      </div>

      <footer class="flex items-center gap-4 border-t border-[#deded8] px-4 py-2 text-[0.62rem] text-[#85847b]">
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
