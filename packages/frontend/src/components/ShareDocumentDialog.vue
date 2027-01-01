<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AppDialog from '@/components/AppDialog.vue'
import { ApiError, apiRequest } from '@/services/api'
import { copyText } from '@/services/clipboard'
import type { SyncStatus } from '@/services/document-sync'

interface DocumentShare {
  token: string
  documentId: string
  createdAt: number
}

const props = defineProps<{
  documentId: string
  documentTitle: string
  syncStatus: SyncStatus
}>()
const emit = defineEmits<{ close: [] }>()

const share = ref<DocumentShare | null>(null)
const presentationMode = ref(false)
const loading = ref(true)
const saving = ref(false)
const copied = ref(false)
const errorMessage = ref('')

const shareUrl = computed(() => {
  if (!share.value) return ''
  const url = new URL(`/share/${share.value.token}`, window.location.origin)
  if (presentationMode.value) url.searchParams.set('presentation', '1')
  return url.toString()
})
const canCreate = computed(() => props.syncStatus === 'synced' && !saving.value)

async function loadShare(): Promise<void> {
  try {
    share.value = await apiRequest<DocumentShare | null>(`/shares/document/${props.documentId}`)
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) {
      errorMessage.value = error instanceof Error ? error.message : 'Could not load sharing settings'
    }
  } finally {
    loading.value = false
  }
}

async function createShare(): Promise<void> {
  if (!canCreate.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    share.value = await apiRequest<DocumentShare>('/shares', {
      method: 'POST',
      body: JSON.stringify({ documentId: props.documentId }),
    })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not create the share link'
  } finally {
    saving.value = false
  }
}

async function copyShareUrl(): Promise<void> {
  try {
    await copyText(shareUrl.value)
    copied.value = true
    window.setTimeout(() => (copied.value = false), 2_000)
  } catch {
    errorMessage.value = 'The browser blocked clipboard access'
  }
}

async function revokeShare(): Promise<void> {
  if (!share.value || saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    await apiRequest<{ success: true }>(`/shares/${share.value.token}`, { method: 'DELETE' })
    share.value = null
    presentationMode.value = false
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not revoke the share link'
  } finally {
    saving.value = false
  }
}

function selectShareUrl(event: FocusEvent): void {
  if (event.currentTarget instanceof HTMLInputElement) event.currentTarget.select()
}

onMounted(() => void loadShare())
</script>

<template>
  <AppDialog title-id="share-document-title" description-id="share-document-description" @close="emit('close')">
    <section class="rounded-xl border border-border bg-surface p-5 shadow-2xl">
      <header class="flex items-start gap-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft-strong text-accent" aria-hidden="true">
          <i class="ti ti-share-3 text-lg" />
        </span>
        <span class="min-w-0 flex-1">
          <h2 id="share-document-title" class="truncate text-base font-semibold text-ink">Share “{{ documentTitle }}”</h2>
          <p id="share-document-description" class="mt-1 text-sm leading-relaxed text-ink-muted">
            Anyone with the link can try input() and slider() controls locally. Your document stays unchanged.
          </p>
        </span>
        <button
          type="button"
          class="grid size-8 place-items-center rounded-md text-ink-muted hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
          aria-label="Close sharing settings"
          @click="emit('close')"
        >
          <i class="ti ti-x" aria-hidden="true" />
        </button>
      </header>

      <div v-if="loading" class="grid place-items-center py-10 text-sm text-ink-subtle" role="status">
        Loading sharing settings…
      </div>

      <div v-else-if="share" class="mt-5 space-y-4">
        <label class="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
          <input v-model="presentationMode" type="checkbox" class="mt-0.5 size-4 accent-accent" />
          <span>
            <strong class="block text-sm font-medium text-ink">Presentation mode</strong>
            <small class="mt-0.5 block text-xs leading-relaxed text-ink-subtle">Hide the sidebar so the calculation fills the screen.</small>
          </span>
        </label>

        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-ink-muted">Share link</span>
          <span class="flex gap-2">
            <input
              :value="shareUrl"
              readonly
              class="font-mono min-w-0 flex-1 rounded-md border border-border bg-surface-muted px-3 py-2 text-xs text-ink outline-none focus-visible:outline-2 focus-visible:outline-accent"
              aria-label="Share link"
              @focus="selectShareUrl"
            />
            <button
              type="button"
              class="shrink-0 rounded-md bg-accent-solid px-3 text-sm font-medium text-white hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              @click="copyShareUrl"
            >
              {{ copied ? 'Copied' : 'Copy link' }}
            </button>
          </span>
        </label>

        <div class="flex items-center justify-between border-t border-border pt-4">
          <span class="flex items-center gap-2 text-xs text-accent">
            <i class="ti ti-broadcast text-base" aria-hidden="true" /> Live updates are enabled
          </span>
          <button
            type="button"
            class="rounded-md px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-700 disabled:opacity-50"
            :disabled="saving"
            @click="revokeShare"
          >
            Revoke link
          </button>
        </div>
      </div>

      <div v-else class="mt-5">
        <div class="rounded-lg border border-border bg-surface-muted p-4 text-sm text-ink-muted">
          <p v-if="syncStatus !== 'synced'">Wait until this document has finished syncing before creating its link.</p>
          <p v-else>The link follows your live changes. Add input(85 EUR) or slider(0, 100, 50) to let visitors try their own values.</p>
        </div>
        <button
          type="button"
          class="mt-4 w-full rounded-md bg-accent-solid px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!canCreate"
          @click="createShare"
        >
          {{ saving ? 'Creating link…' : 'Create share link' }}
        </button>
      </div>

      <p v-if="errorMessage" class="mt-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
    </section>
  </AppDialog>
</template>
