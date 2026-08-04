<script setup lang="ts">
import AppDialog from '@/components/AppDialog.vue'

defineProps<{ documentCount: number }>()
const emit = defineEmits<{ accept: []; decline: [] }>()
</script>

<template>
  <AppDialog
    title-id="sync-local-title"
    description-id="sync-local-description"
    :close-on-escape="false"
  >
    <section class="rounded-xl border border-neutral-300 bg-[#fffffc] p-5 shadow-2xl">
      <div class="mb-4 flex items-start gap-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f0e8dc] text-[#806148]">
          <i class="ti ti-cloud-upload text-xl" aria-hidden="true" />
        </span>
        <div>
          <h2 id="sync-local-title" class="text-base font-semibold text-neutral-800">
            Sync local documents?
          </h2>
          <p id="sync-local-description" class="mt-1 text-sm leading-relaxed text-neutral-600">
            Your account has no cloud documents yet. Upload {{ documentCount }} local
            {{ documentCount === 1 ? 'document' : 'documents' }} so they are available on your
            other devices.
          </p>
        </div>
      </div>
      <div class="flex justify-end gap-2">
        <button
          autofocus
          type="button"
          class="rounded-md px-3 py-2 text-sm text-neutral-600 transition hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72]"
          @click="emit('decline')"
        >
          Keep local
        </button>
        <button
          type="button"
          class="rounded-md bg-[#365f55] px-3 py-2 text-sm text-white transition hover:bg-[#2e5149] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72]"
          @click="emit('accept')"
        >
          Sync documents
        </button>
      </div>
    </section>
  </AppDialog>
</template>
