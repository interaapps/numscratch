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
    class="fixed right-4 bottom-4 z-40 flex max-w-sm items-center gap-3 rounded-lg border border-[#c9d6d2] bg-[#fffffc] p-3 text-sm text-[#45453f] shadow-xl"
    aria-live="polite"
    aria-atomic="true"
  >
    <i class="ti ti-refresh text-lg text-[#365f55]" aria-hidden="true" />
    <p class="min-w-0 flex-1">A new Numscratch version is ready.</p>
    <button
      type="button"
      class="shrink-0 rounded-md bg-[#365f55] px-3 py-1.5 font-medium text-white transition hover:bg-[#2e5149] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72] disabled:cursor-wait disabled:opacity-60"
      :disabled="updating"
      @click="emit('update')"
    >
      {{ updating ? 'Updating…' : 'Update now' }}
    </button>
  </aside>

  <aside
    v-else-if="offlineReady"
    class="fixed right-4 bottom-4 z-40 flex max-w-sm items-center gap-3 rounded-lg border border-[#d9d7cf] bg-[#fffffc] p-3 text-sm text-[#56564f] shadow-xl"
    role="status"
    aria-live="polite"
    aria-atomic="true"
  >
    <i class="ti ti-wifi-off text-lg text-[#365f55]" aria-hidden="true" />
    <p class="min-w-0 flex-1">Numscratch is ready to use offline.</p>
    <button
      type="button"
      class="grid size-7 shrink-0 place-items-center rounded text-[#737269] hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72]"
      aria-label="Dismiss offline-ready message"
      title="Dismiss"
      @click="emit('dismissOffline')"
    >
      <i class="ti ti-x" aria-hidden="true" />
    </button>
  </aside>
</template>
