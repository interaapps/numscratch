<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    ariaLabel?: string
    titleId?: string
    descriptionId?: string
    wide?: boolean
    fullscreen?: boolean
    closeOnEscape?: boolean
  }>(),
  {
    ariaLabel: undefined,
    titleId: undefined,
    descriptionId: undefined,
    wide: false,
    fullscreen: false,
    closeOnEscape: true,
  },
)

const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLElement>()
let previouslyFocused: HTMLElement | null = null
let previousBodyOverflow = ''

const focusableSelector = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function focusableElements(): HTMLElement[] {
  return [...(dialog.value?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])].filter(
    (element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true',
  )
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.closeOnEscape) {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key !== 'Tab') return

  const elements = focusableElements()
  if (elements.length === 0) {
    event.preventDefault()
    dialog.value?.focus()
    return
  }
  const first = elements[0]!
  const last = elements.at(-1)!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(() => {
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  void nextTick(() => {
    const initialFocus = dialog.value?.querySelector<HTMLElement>('[autofocus]')
    ;(initialFocus ?? focusableElements()[0] ?? dialog.value)?.focus()
  })
})

onBeforeUnmount(() => {
  document.body.style.overflow = previousBodyOverflow
  previouslyFocused?.focus()
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-[100]"
      :class="fullscreen ? 'bg-surface' : 'grid place-items-center bg-overlay p-6 backdrop-blur-[2px]'"
    >
      <div
        ref="dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="titleId ? undefined : ariaLabel"
        :aria-labelledby="titleId"
        :aria-describedby="descriptionId"
        :tabindex="-1"
        :class="fullscreen ? 'size-full' : wide ? 'w-full min-w-0 max-w-4xl' : 'w-full min-w-0 max-w-md'"
        @keydown="handleKeydown"
      >
        <slot />
      </div>
    </div>
  </Teleport>
</template>
