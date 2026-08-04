<script setup lang="ts">
defineProps<{
  offlineReady: boolean
  updateAvailable: boolean
  updating: boolean
}>()

const emit = defineEmits<{ dismissOffline: []; update: [] }>()
</script>

<template>
  <aside
    v-if="updateAvailable"
    class="fixed right-4 bottom-4 z-40 flex max-w-sm items-center gap-3 rounded-lg border border-border bg-surface-raised p-3 text-sm text-ink shadow-xl"
    aria-live="polite"
    aria-atomic="true"
  >
    <i class="ti ti-refresh text-lg text-accent" aria-hidden="true" />
    <p class="min-w-0 flex-1">A new Numscratch version is ready.</p>
    <button
      type="button"
      class="shrink-0 rounded-md bg-accent-solid px-3 py-1.5 font-medium text-white transition hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
      :disabled="updating"
      @click="emit('update')"
    >
      {{ updating ? 'Updating…' : 'Update now' }}
    </button>
  </aside>

  <aside
    v-else-if="offlineReady"
    class="fixed right-4 bottom-4 z-40 flex max-w-sm items-center gap-3 rounded-lg border border-border bg-surface p-3 text-sm text-ink-muted shadow-xl"
    role="status"
    aria-live="polite"
    aria-atomic="true"
  >
    <i class="ti ti-wifi-off text-lg text-accent" aria-hidden="true" />
    <p class="min-w-0 flex-1">Numscratch is ready to use offline.</p>
    <button
      type="button"
      class="grid size-7 shrink-0 place-items-center rounded text-ink-muted hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      aria-label="Dismiss offline-ready message"
      title="Dismiss"
      @click="emit('dismissOffline')"
    >
      <i class="ti ti-x" aria-hidden="true" />
    </button>
  </aside>
</template>
