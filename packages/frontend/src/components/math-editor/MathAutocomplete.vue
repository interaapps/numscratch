<script setup lang="ts">
import type { CSSProperties } from 'vue'
import type { EditorSuggestion } from './types'

defineProps<{
  suggestions: EditorSuggestion[]
  selectedIndex: number
  position: CSSProperties
}>()

const emit = defineEmits<{
  highlight: [index: number]
  select: [suggestion: EditorSuggestion]
}>()
</script>

<template>
  <div
    id="math-autocomplete"
    class="font-mono absolute z-[5] max-h-[17.5rem] w-[min(21.25rem,calc(100%-1rem))] overflow-y-auto rounded-lg border border-[#d6d5cb] bg-[rgb(255_255_252_/_98%)] p-1 shadow-[0_12px_32px_rgb(39_39_33_/_14%)]"
    :style="position"
    role="listbox"
    aria-label="Suggestions"
  >
    <button
      v-for="(suggestion, index) in suggestions"
      :id="`math-suggestion-${index}`"
      :key="`${suggestion.kind}-${suggestion.label}`"
      class="grid w-full grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 rounded-[0.3rem] border-0 bg-transparent px-2 py-[0.4rem] text-left text-[#3b3b35] aria-selected:bg-[#eeeee7]"
      type="button"
      role="option"
      tabindex="-1"
      :aria-selected="index === selectedIndex"
      @mouseenter="emit('highlight', index)"
      @mousedown.prevent="emit('select', suggestion)"
    >
      <span class="grid size-[1.4rem] place-items-center rounded-sm bg-[#f0e8dc] text-[0.65rem] font-bold text-[#806148] uppercase">
        {{ suggestion.kind === 'command' ? '/' : suggestion.kind.slice(0, 1) }}
      </span>
      <span class="flex min-w-0 flex-col gap-[0.1rem]">
        <strong class="overflow-hidden text-[0.76rem] font-semibold text-ellipsis whitespace-nowrap">
          {{ suggestion.label }}
        </strong>
        <small class="overflow-hidden text-[0.62rem] text-ellipsis whitespace-nowrap text-[#8d8c82]">
          {{ suggestion.detail }}
        </small>
      </span>
      <span class="text-[0.58rem] text-[#aaa99f] uppercase max-[760px]:hidden">
        {{ suggestion.kind }}
      </span>
    </button>
  </div>
</template>
