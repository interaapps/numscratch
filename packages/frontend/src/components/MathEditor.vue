<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  getCompatibleConversionCompletions,
  getLanguageCompletions,
  MathDocument,
  changeParameter,
  mergePreview,
  parameterOf,
  type LineResult,
  tokenizeForHighlighting,
  type HighlightToken,
} from '@numscratch/math-engine'
import GraphControls from '@/components/math-editor/GraphControls.vue'
import MathAutocomplete from '@/components/math-editor/MathAutocomplete.vue'
import MathInputPanel from '@/components/math-editor/MathInputPanel.vue'
import MathResults from '@/components/math-editor/MathResults.vue'
import { useEventBus } from '@vueuse/core'
import type { AnalysisMode, EditorSuggestion, MathInputRequest } from '@/components/math-editor/types'
import {
  currencyHistoryRanges,
  useMathGraphs,
} from '@/components/math-editor/useMathGraphs'

const CollectionChart = defineAsyncComponent(() => import('@/components/math-editor/CollectionChart.vue'))
const AnalysisDialog = defineAsyncComponent(() => import('@/components/math-editor/AnalysisDialog.vue'))
const GraphDialog = defineAsyncComponent(() => import('@/components/GraphDialog.vue'))

interface CompletionContext {
  start: number
  end: number
  lineIndex: number
  lineStart: number
  lineEnd: number
}

const props = defineProps<{
  modelValue: string
  currencyRates?: Readonly<Record<string, number>>
  readOnly?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const source = ref(props.modelValue)
const mathDocument = new MathDocument(props.modelValue, { currencyRates: props.currencyRates })
const snapshot = shallowRef(mathDocument.getSnapshot())
const editorPane = ref<HTMLDivElement>()
const editor = ref<HTMLTextAreaElement>()
const inputPanelButton = ref<HTMLButtonElement>()
const highlightLayer = ref<HTMLPreElement>()
const results = ref<HTMLDivElement>()
const suggestions = ref<EditorSuggestion[]>([])
const selectedSuggestion = ref(0)
const completionContext = ref<CompletionContext>()
const autocompletePosition = ref({ left: '1rem', top: '3rem' })
const inputPanelOpen = ref(false)
let lastPointerClientY: number | undefined
let timeRefreshTimer: ReturnType<typeof window.setTimeout> | undefined

const {
  closeGraph,
  currencyHistoryRange,
  functionMaximum,
  functionMinimum,
  graphError,
  graphLoading,
  graphOption,
  graphState,
  graphSubtitle,
  graphTitle,
  openGraph,
  setCurrencyHistoryRange,
  updateFunctionGraph,
} = useMathGraphs(mathDocument)

const chartLine = shallowRef<LineResult>()
const analysis = ref<{ mode: AnalysisMode, initialOutput?: number }>()
useEventBus<AnalysisMode>('numscratch:analysis').on(mode => {
  if (!props.readOnly) analysis.value = { mode }
})
const hoverIndex = ref(-1)
const hoveredLineTop = ref(0)
const highlighted = computed(() => {
  const hovered = snapshot.value.lines[hoverIndex.value]
  const ids = new Set(hovered?.dependencies)
  if (hovered) for (const line of snapshot.value.lines) {
    if (line.dependencies?.includes(hovered.id)) ids.add(line.id)
  }
  return ids
})
const interactive = computed(() => snapshot.value.lines.some(line => {
  const param = parameterOf(line)
  return param && param.kind !== 'literal'
}))

function showGraph(line: LineResult) {
  if (line.value?.kind === 'object' || line.value?.kind === 'list') chartLine.value = line
  else openGraph(line)
}
function applySource(next: string) {
  analysis.value = undefined
  source.value = next
  snapshot.value = mathDocument.update(next)
  if (!props.readOnly) emit('update:modelValue', next)
  scheduleTimeRefresh()
  closeAutocomplete()
  void nextTick(syncScroll)
}
function adjust(index: number, value: number) {
  const lines = snapshot.value.lines
  const line = lines[index]
  if (!line || parameterOf(line)?.kind === 'literal') return
  const next = lines.map(l => l.source)
  next[index] = changeParameter(line, value)
  applySource(next.join('\n'))
}
const highlightedTokens = computed(() => tokenizeForHighlighting(source.value))
const definitionNames = computed(
  () => new Set(snapshot.value.lines.flatMap((line) => (line.definition ? [line.definition] : []))),
)

function highlightClass(token: HighlightToken): string {
  if (token.kind === 'identifier' && definitionNames.value.has(token.value)) {
    return 'syntax-variable'
  }
  return `syntax-${token.kind}`
}

function updateDocument(): void {
  snapshot.value = mathDocument.update(source.value)
  scheduleTimeRefresh()
  emit('update:modelValue', source.value)
  void nextTick(() => {
    syncScroll()
    refreshAutocomplete()
  })
}

function scheduleTimeRefresh(): void {
  if (timeRefreshTimer !== undefined) window.clearTimeout(timeRefreshTimer)
  timeRefreshTimer = undefined
  const interval = mathDocument.getTimeRefreshInterval()
  if (!interval) return

  const delay = interval === 1_000
    ? Math.max(25, 1_000 - (Date.now() % 1_000) + 5)
    : interval
  timeRefreshTimer = window.setTimeout(() => {
    snapshot.value = mathDocument.refreshTime()
    scheduleTimeRefresh()
  }, delay)
}

function syncScroll(): void {
  if (!editor.value) return
  if (results.value) results.value.scrollTop = editor.value.scrollTop
  if (highlightLayer.value) {
    highlightLayer.value.scrollTop = editor.value.scrollTop
    highlightLayer.value.scrollLeft = editor.value.scrollLeft
  }
  if (lastPointerClientY !== undefined) updateHoveredLine(lastPointerClientY)
  updateAutocompletePosition()
}

function updateHoveredLine(clientY: number): void {
  const textarea = editor.value
  if (!textarea) return
  const styles = window.getComputedStyle(textarea)
  const lineHeight = Number.parseFloat(styles.lineHeight)
  const paddingTop = Number.parseFloat(styles.paddingTop)
  const documentY = clientY - textarea.getBoundingClientRect().top + textarea.scrollTop
  hoverIndex.value = Math.max(0, Math.floor((documentY - paddingTop) / lineHeight))
  hoveredLineTop.value = paddingTop + hoverIndex.value * lineHeight - textarea.scrollTop
}

function handleWorkspacePointer(event: MouseEvent): void {
  lastPointerClientY = event.clientY
  updateHoveredLine(event.clientY)
}

function hideHoveredLine(): void {
  hoverIndex.value = -1
  lastPointerClientY = undefined
}

function getLineContext(caret: number): CompletionContext {
  const beforeCaret = source.value.slice(0, caret)
  const lineStart = beforeCaret.lastIndexOf('\n') + 1
  const nextBreak = source.value.indexOf('\n', caret)
  return {
    start: caret,
    end: caret,
    lineIndex: beforeCaret.split('\n').length - 1,
    lineStart,
    lineEnd: nextBreak === -1 ? source.value.length : nextBreak,
  }
}

function documentSuggestions(lineIndex: number): EditorSuggestion[] {
  return mathDocument.getDefinitionsBefore(lineIndex).map((definition) => ({
    label: definition.name,
    insertText:
      definition.kind === 'function'
        ? `${definition.name}()`
        : definition.name,
    kind: definition.kind,
    detail:
      definition.kind === 'function'
        ? `Function (${definition.parameters?.join(', ') ?? ''})`
        : definition.kind === 'object'
          ? 'Object defined above'
          : 'Variable defined above',
  }))
}

function refreshAutocomplete(): void {
  const textarea = editor.value
  if (!textarea || textarea.selectionStart !== textarea.selectionEnd) {
    closeAutocomplete()
    return
  }

  const caret = textarea.selectionStart
  const context = getLineContext(caret)
  const linePrefix = source.value.slice(context.lineStart, caret)
  const commandMatch = linePrefix.match(/^\s*\/([\p{L}\p{N}_-]*)$/u)

  if (commandMatch) {
    const query = (commandMatch[1] ?? '').toLowerCase()
    const variables = mathDocument
      .getDefinitionsBefore(context.lineIndex)
      .filter((definition) => definition.kind === 'variable')
    const command: EditorSuggestion = {
      label: '/sumAbove',
      insertText: '',
      kind: 'command',
      detail:
        variables.length > 0
          ? `Insert ${variables.length} variable${variables.length === 1 ? '' : 's'} as a sum`
          : 'Insert 0 because no variables are defined above',
      command: 'sumAbove',
    }
    suggestions.value = command.label.slice(1).toLowerCase().includes(query) ? [command] : []
    completionContext.value = {
      ...context,
      start: context.lineStart + linePrefix.search(/\S|$/),
      end: caret,
    }
    selectedSuggestion.value = 0
    void nextTick(updateAutocompletePosition)
    return
  }

  const conversionMatch = linePrefix.match(/\bto\s+([\p{L}\p{N}_°²³/Ω]*)$/u)
  if (conversionMatch) {
    const query = (conversionMatch[1] ?? '').toLowerCase()
    const sourceBeforeTo = linePrefix.slice(0, conversionMatch.index).trimEnd()
    const precedingLines = source.value.split('\n').slice(0, context.lineIndex)
    const probe = new MathDocument([...precedingLines, sourceBeforeTo].join('\n'), {
      currencyRates: props.currencyRates,
    })
    const probeValue = probe.getSnapshot().lines.at(-1)?.value
    const available = probeValue
      ? getCompatibleConversionCompletions(probeValue)
      : getLanguageCompletions().filter(
          (suggestion) => suggestion.kind === 'unit' || suggestion.kind === 'currency',
        )

    suggestions.value = available
      .filter((suggestion) => suggestion.label.toLowerCase().includes(query))
      .sort((left, right) => {
        const leftStarts = left.label.toLowerCase().startsWith(query) ? 0 : 1
        const rightStarts = right.label.toLowerCase().startsWith(query) ? 0 : 1
        return leftStarts - rightStarts || left.label.localeCompare(right.label)
      })
      .slice(0, 60)
    if (suggestions.value.length === 0) {
      closeAutocomplete()
      return
    }
    completionContext.value = {
      ...context,
      start: caret - (conversionMatch[1]?.length ?? 0),
      end: caret,
    }
    selectedSuggestion.value = 0
    void nextTick(updateAutocompletePosition)
    return
  }

  const memberMatch = linePrefix.match(/([\p{L}_][\p{L}\p{N}_]*)\.([\p{L}\p{N}_]*)$/u)
  if (memberMatch) {
    const objectName = memberMatch[1]!
    const query = (memberMatch[2] ?? '').toLowerCase()
    const object = mathDocument
      .getDefinitionsBefore(context.lineIndex)
      .find((definition) => definition.kind === 'object' && definition.name === objectName)
    suggestions.value = (object?.properties ?? [])
      .filter((property) => property.toLowerCase().includes(query))
      .map((property) => ({
        label: property,
        insertText: property,
        kind: 'property' as const,
        detail: `Property of ${objectName}`,
      }))
      .slice(0, 8)
    if (suggestions.value.length === 0) {
      closeAutocomplete()
      return
    }
    completionContext.value = {
      ...context,
      start: caret - (memberMatch[2]?.length ?? 0),
      end: caret,
    }
    selectedSuggestion.value = 0
    void nextTick(updateAutocompletePosition)
    return
  }

  const wordMatch = linePrefix.match(/[\p{L}_][\p{L}\p{N}_]*$/u)
  if (!wordMatch) {
    closeAutocomplete()
    return
  }

  const query = wordMatch[0].toLowerCase()
  const allSuggestions: EditorSuggestion[] = [
    ...documentSuggestions(context.lineIndex),
    ...getLanguageCompletions(),
  ]
  const uniqueSuggestions = new Map<string, EditorSuggestion>()
  for (const suggestion of allSuggestions) {
    if (!uniqueSuggestions.has(suggestion.label)) uniqueSuggestions.set(suggestion.label, suggestion)
  }

  suggestions.value = [...uniqueSuggestions.values()]
    .filter((suggestion) => suggestion.label.toLowerCase().includes(query))
    .sort((left, right) => {
      const leftStarts = left.label.toLowerCase().startsWith(query) ? 0 : 1
      const rightStarts = right.label.toLowerCase().startsWith(query) ? 0 : 1
      return leftStarts - rightStarts || left.label.localeCompare(right.label)
    })
    .slice(0, 8)

  if (suggestions.value.length === 0) {
    closeAutocomplete()
    return
  }

  completionContext.value = {
    ...context,
    start: caret - wordMatch[0].length,
    end: caret,
  }
  selectedSuggestion.value = 0
  void nextTick(updateAutocompletePosition)
}

function updateAutocompletePosition(): void {
  const textarea = editor.value
  const pane = editorPane.value
  const context = completionContext.value
  if (!textarea || !pane || !context || suggestions.value.length === 0) return

  const styles = window.getComputedStyle(textarea)
  const fontSize = Number.parseFloat(styles.fontSize)
  const lineHeight = Number.parseFloat(styles.lineHeight)
  const paddingLeft = Number.parseFloat(styles.paddingLeft)
  const paddingTop = Number.parseFloat(styles.paddingTop)
  const textBeforeCaret = source.value.slice(context.lineStart, context.end)
  const estimatedCharacterWidth = fontSize * 0.6
  const menuWidth = Math.min(340, Math.max(220, pane.clientWidth - 16))
  const menuHeight = Math.min(suggestions.value.length, 6) * 44 + 8

  let left = paddingLeft + textBeforeCaret.length * estimatedCharacterWidth - textarea.scrollLeft
  let top = paddingTop + (context.lineIndex + 1) * lineHeight - textarea.scrollTop + 4
  left = Math.max(8, Math.min(left, pane.clientWidth - menuWidth - 8))
  if (top + menuHeight > pane.clientHeight) {
    top = paddingTop + context.lineIndex * lineHeight - textarea.scrollTop - menuHeight - 4
  }

  autocompletePosition.value = {
    left: `${left}px`,
    top: `${Math.max(8, top)}px`,
  }
}

function closeAutocomplete(): void {
  suggestions.value = []
  completionContext.value = undefined
  selectedSuggestion.value = 0
}

function replaceSourceRange(
  start: number,
  end: number,
  replacement: string,
  selectionStart: number,
  selectionEnd = selectionStart,
): void {
  const previousScrollTop = editor.value?.scrollTop ?? 0
  const previousScrollLeft = editor.value?.scrollLeft ?? 0
  source.value = `${source.value.slice(0, start)}${replacement}${source.value.slice(end)}`
  snapshot.value = mathDocument.update(source.value)
  scheduleTimeRefresh()
  emit('update:modelValue', source.value)
  closeAutocomplete()
  void nextTick(() => {
    const textarea = editor.value
    if (!textarea) return
    textarea.setSelectionRange(selectionStart, selectionEnd)
    textarea.focus({ preventScroll: true })
    textarea.scrollTop = previousScrollTop
    textarea.scrollLeft = previousScrollLeft
    syncScroll()
  })
}

function insertIndentation(): void {
  const textarea = editor.value
  if (!textarea) return

  const start = textarea.selectionStart
  const end = textarea.selectionEnd

  if (start === end) {
    replaceSourceRange(start, end, '  ', start + 2)
    return
  }

  const firstLineStart = source.value.lastIndexOf('\n', start - 1) + 1
  const selectedText = source.value.slice(firstLineStart, end)
  const indentedText = selectedText.replace(/^/gm, '  ')
  const addedCharacters = indentedText.length - selectedText.length

  replaceSourceRange(
    firstLineStart,
    end,
    indentedText,
    start + 2,
    end + addedCharacters,
  )
}

function applySuggestion(suggestion: EditorSuggestion): void {
  const context = completionContext.value
  if (!context) return

  if (suggestion.command === 'sumAbove') {
    const variableNames = mathDocument
      .getDefinitionsBefore(context.lineIndex)
      .filter((definition) => definition.kind === 'variable')
      .map((definition) => definition.name)
    const indentation = source.value.slice(context.lineStart, context.lineEnd).match(/^\s*/)?.[0] ?? ''
    const replacement = `${indentation}${variableNames.join(' + ') || '0'}`
    replaceSourceRange(
      context.lineStart,
      context.lineEnd,
      replacement,
      context.lineStart + replacement.length,
    )
    return
  }

  const replacement = suggestion.insertText
  const caretOffset = suggestion.kind === 'function' ? Math.max(1, replacement.indexOf(')')) : replacement.length
  replaceSourceRange(
    context.start,
    context.end,
    replacement,
    context.start + caretOffset,
  )
}

function applyPanelInput(request: MathInputRequest): void {
  const textarea = editor.value
  if (!textarea) return

  let start = textarea.selectionStart
  const end = textarea.selectionEnd
  if (request.action === 'backspace') {
    if (start === end && start > 0) {
      const previousCharacter = source.value.charCodeAt(start - 1)
      const deletesSurrogatePair =
        previousCharacter >= 0xdc00 &&
        previousCharacter <= 0xdfff &&
        start > 1 &&
        source.value.charCodeAt(start - 2) >= 0xd800 &&
        source.value.charCodeAt(start - 2) <= 0xdbff
      start -= deletesSurrogatePair ? 2 : 1
    }
    replaceSourceRange(start, end, '', start)
    return
  }

  if (request.block) {
    const prefix = start > 0 && source.value[start - 1] !== '\n' ? '\n' : ''
    const suffix = end < source.value.length && source.value[end] !== '\n' ? '\n' : ''
    const replacement = `${prefix}${request.text}${suffix}`
    replaceSourceRange(start, end, replacement, start + prefix.length + request.text.length)
    return
  }

  const cursorOffset = request.cursorOffset ?? request.text.length
  replaceSourceRange(start, end, request.text, start + cursorOffset)
}

function toggleInputPanel(): void {
  inputPanelOpen.value = !inputPanelOpen.value
  closeAutocomplete()
}

function closeInputPanel(restoreFocus = false): void {
  inputPanelOpen.value = false
  if (restoreFocus) void nextTick(() => inputPanelButton.value?.focus())
}

function handleMathInputShortcut(): void {
  if (props.readOnly) return
  toggleInputPanel()
  if (!inputPanelOpen.value) editor.value?.focus()
}

onMounted(() => {
  window.addEventListener('numscratch:toggle-math-input', handleMathInputShortcut)
  scheduleTimeRefresh()
})
onBeforeUnmount(() => {
  window.removeEventListener('numscratch:toggle-math-input', handleMathInputShortcut)
  if (timeRefreshTimer !== undefined) window.clearTimeout(timeRefreshTimer)
})

function handleKeydown(event: KeyboardEvent): void {
  if (props.readOnly) return
  if (event.key === 'Tab') {
    event.preventDefault()
    insertIndentation()
    return
  }

  if (suggestions.value.length === 0) {
    if (event.key === 'Escape' && inputPanelOpen.value) {
      event.preventDefault()
      closeInputPanel()
    }
    return
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    selectedSuggestion.value = (selectedSuggestion.value + 1) % suggestions.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    selectedSuggestion.value =
      (selectedSuggestion.value - 1 + suggestions.value.length) % suggestions.value.length
  } else if (event.key === 'Enter') {
    event.preventDefault()
    applySuggestion(suggestions.value[selectedSuggestion.value]!)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeAutocomplete()
  } else if (
    ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)
  ) {
    closeAutocomplete()
  }
}

function handleBlur(): void {
  window.setTimeout(closeAutocomplete, 100)
}

watch(
  () => props.modelValue,
  (value, previous) => {
    if (value === source.value) return
    analysis.value = undefined
    chartLine.value = undefined
    if (props.readOnly) {
      value = mergePreview(previous, snapshot.value.lines, value, { currencyRates: props.currencyRates })
    }
    const selectionStart = editor.value?.selectionStart
    const selectionEnd = editor.value?.selectionEnd
    source.value = value
    snapshot.value = mathDocument.update(value)
    scheduleTimeRefresh()
    closeAutocomplete()
    void nextTick(() => {
      if (selectionStart !== undefined && selectionEnd !== undefined) {
        editor.value?.setSelectionRange(
          Math.min(selectionStart, value.length),
          Math.min(selectionEnd, value.length),
        )
      }
      syncScroll()
    })
  },
)

watch(
  () => props.currencyRates,
  (rates) => {
    if (!rates) return
    snapshot.value = mathDocument.setCurrencyRates(rates)
  },
)
</script>

<template>
  <section
    class="relative flex h-full w-full min-w-0 flex-col overflow-hidden text-ink [--line-height:2rem]"
    aria-label="Numscratch calculator"
  >
    <div
      class="relative grid min-h-0 w-full min-w-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(min(45%,18rem),1fr)] max-[760px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
      @mouseleave="hideHoveredLine"
      @mousemove="handleWorkspacePointer"
    >
      <div
        class="pointer-events-none absolute inset-x-0 top-0 z-[3] h-[var(--line-height)] bg-line-hover transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none"
        :class="hoverIndex >= 0 ? 'opacity-100' : 'opacity-0'"
        :style="{ transform: `translateY(${hoveredLineTop}px)` }"
        aria-hidden="true"
      />
      <div ref="editorPane" class="relative min-h-0 min-w-0 overflow-hidden border-r border-border">
        <pre
          ref="highlightLayer"
          class="font-mono pointer-events-none absolute inset-0 z-[1] m-0 block h-full w-full overflow-hidden border-0 bg-transparent px-4 py-3 text-[0.9rem] leading-[var(--line-height)] font-normal whitespace-pre text-ink [tab-size:2]"
          aria-hidden="true"
        ><code class="font-mono"><span
          v-for="(token, index) in highlightedTokens"
          :key="index"
          :class="highlightClass(token)"
        >{{ token.value }}</span><span v-if="source.endsWith('\n')">&#8203;</span></code></pre>
        <textarea
          ref="editor"
          v-model="source"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          :aria-controls="suggestions.length > 0 ? 'math-autocomplete' : undefined"
          :aria-activedescendant="suggestions.length > 0 ? `math-suggestion-${selectedSuggestion}` : undefined"
          :aria-expanded="suggestions.length > 0"
          aria-label="Math expressions"
          autocomplete="off"
          autocapitalize="off"
          placeholder="Type a calculation…"
          spellcheck="false"
          :readonly="readOnly"
          wrap="off"
          class="font-mono absolute inset-0 z-[2] m-0 block h-full w-full resize-none border-0 bg-transparent px-4 py-3 text-[0.9rem] leading-[var(--line-height)] font-normal whitespace-pre text-transparent caret-caret outline-0 [tab-size:2] [-webkit-text-fill-color:transparent] selection:bg-selection placeholder:text-ink-subtle [&::placeholder]:[-webkit-text-fill-color:var(--app-ink-subtle)]"
          @blur="handleBlur"
          @click="closeAutocomplete"
          @input="updateDocument"
          @keydown="handleKeydown"
          @scroll="syncScroll"
        />

        <MathAutocomplete
          v-if="suggestions.length > 0"
          :suggestions="suggestions"
          :selected-index="selectedSuggestion"
          :position="autocompletePosition"
          @highlight="selectedSuggestion = $event"
          @select="applySuggestion"
        />
      </div>

      <div
        ref="results"
        class="font-mono min-h-0 min-w-0 overflow-x-auto overflow-y-hidden bg-surface px-4 py-3 text-[0.9rem] leading-[var(--line-height)] text-ink-muted"
      >
        <MathResults
          :lines="snapshot.lines"
          :active-completion-line="suggestions.length > 0 ? completionContext?.lineIndex : undefined"
          :highlighted="highlighted"
          :allow-goal="!readOnly || interactive"
          @change="adjust"
          @goal="analysis = { mode: 'Goal seek', initialOutput: $event }"
          @open-graph="showGraph"
        />
      </div>
    </div>

    <div v-if="readOnly && interactive" class="absolute bottom-4 left-4 z-30 flex items-center gap-2">
      <button type="button" class="grid size-9 place-items-center rounded-full border border-border bg-surface-raised text-ink-muted hover:text-accent"
        title="What-if" aria-label="What-if" @click="analysis = { mode: 'What-if' }">
        <i class="ti ti-columns-3" aria-hidden="true" />
      </button>
      <button v-if="source !== modelValue" type="button" class="rounded-full border border-border bg-surface-raised px-3 py-2 text-xs text-ink-muted hover:text-accent"
        @click="applySource(modelValue)">Reset preview</button>
    </div>
    <button
      v-show="!inputPanelOpen && !readOnly"
      ref="inputPanelButton"
      type="button"
      class="absolute bottom-4 left-4 z-30 grid size-11 place-items-center rounded-full border border-border bg-surface-raised text-accent shadow-xl transition-[opacity,background-color,color,transform] duration-200 hover:-translate-y-0.5 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
      :aria-expanded="inputPanelOpen"
      aria-controls="math-input-panel"
      aria-label="Open math input"
      title="Open math input"
      @click="toggleInputPanel"
    >
      <i class="ti ti-book-2 text-xl" aria-hidden="true" />
    </button>

    <Transition
      enter-active-class="transition-transform duration-200 ease-out"
      enter-from-class="translate-y-full"
      leave-active-class="transition-transform duration-150 ease-in"
      leave-to-class="translate-y-full"
    >
      <MathInputPanel
        v-if="inputPanelOpen"
        @close="closeInputPanel(true)"
        @input="applyPanelInput"
      />
    </Transition>

    <AnalysisDialog v-if="analysis" v-bind="analysis" :lines="snapshot.lines" :rates="currencyRates"
      :read-only="readOnly" @close="analysis = undefined" @apply="applySource" />
    <CollectionChart v-if="chartLine" :line="chartLine" @close="chartLine = undefined" />
    <GraphDialog
      v-if="graphState"
      :title="graphTitle"
      :subtitle="graphSubtitle"
      :option="graphOption"
      :loading="graphLoading"
      :error="graphError"
      @close="closeGraph"
    >
      <template #controls>
        <GraphControls
          v-model:minimum="functionMinimum"
          v-model:maximum="functionMaximum"
          :graph="graphState"
          :ranges="currencyHistoryRanges"
          :active-range="currencyHistoryRange"
          @bounds-change="updateFunctionGraph"
          @range-change="setCurrencyHistoryRange"
        />
      </template>
    </GraphDialog>
  </section>
</template>

<style scoped>
@reference "../assets/main.css";

.syntax-comment {
  @apply text-syntax-comment italic;
}

.syntax-number {
  @apply text-syntax-number;
}

.syntax-date {
  @apply text-syntax-date;
}

.syntax-operator {
  @apply font-semibold text-syntax-operator;
}

.syntax-keyword {
  @apply font-semibold text-syntax-keyword;
}

.syntax-function {
  @apply text-syntax-function;
}

.syntax-variable,
.syntax-identifier {
  @apply text-syntax-identifier;
}

.syntax-unit {
  @apply text-syntax-unit;
}

.syntax-currency {
  @apply font-semibold text-syntax-keyword;
}

.syntax-constant {
  @apply text-syntax-date;
}
</style>
