<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useRouteParams } from '@vueuse/router'
import MathEditor from '@/components/MathEditor.vue'
import { apiRequest } from '@/services/api'
import { fetchExchangeRates, readCachedExchangeRates } from '@/services/exchange-rates'

interface SharedDocument {
  id: string
  title: string
  content: string
  updatedAt: number
  revision: string
}

type LiveStatus = 'connecting' | 'live' | 'offline'

const route = useRoute()
const shareTokenParam = useRouteParams('shareToken')
const document = shallowRef<SharedDocument | null>(null)
const currencyRates = shallowRef<Readonly<Record<string, number>>>(readCachedExchangeRates())
const loading = ref(true)
const errorMessage = ref('')
const liveStatus = ref<LiveStatus>('connecting')
let eventSource: EventSource | undefined

const shareToken = computed(() =>
  typeof shareTokenParam.value === 'string' ? shareTokenParam.value : '',
)
const presentationMode = computed(() => route.query.presentation === '1')
const liveLabel = computed(() => {
  if (liveStatus.value === 'live') return 'Live'
  if (liveStatus.value === 'offline') return 'Offline — reconnecting'
  return 'Connecting'
})

async function loadDocument(): Promise<void> {
  try {
    document.value = await apiRequest<SharedDocument>(`/shares/${shareToken.value}`)
    openEventStream()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'This shared document is unavailable'
  } finally {
    loading.value = false
  }
}

function openEventStream(): void {
  eventSource?.close()
  liveStatus.value = navigator.onLine ? 'connecting' : 'offline'
  eventSource = new EventSource(`/api/v1/shares/${shareToken.value}/stream`)
  eventSource.onopen = () => (liveStatus.value = 'live')
  eventSource.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data) as {
        type?: string
        document?: SharedDocument
      }
      if (message.type === 'DOCUMENT' && message.document) {
        document.value = message.document
        liveStatus.value = 'live'
      } else if (message.type === 'UNAVAILABLE') {
        errorMessage.value = 'This share link is no longer available'
        eventSource?.close()
      }
    } catch {
      // Keepalive and malformed events do not replace the last valid document.
    }
  }
  eventSource.onerror = () => {
    liveStatus.value = navigator.onLine ? 'connecting' : 'offline'
  }
}

function handleOnline(): void {
  if (document.value && eventSource?.readyState === EventSource.CLOSED) openEventStream()
}

function handleOffline(): void {
  liveStatus.value = 'offline'
}

onMounted(() => {
  void loadDocument()
  void fetchExchangeRates().then((rates) => (currencyRates.value = rates)).catch(() => undefined)
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
})

onBeforeUnmount(() => {
  eventSource?.close()
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
})
</script>

<template>
  <div class="flex size-full min-w-0 bg-surface">
    <aside
      v-if="!presentationMode"
      class="hidden w-70 shrink-0 flex-col md:flex border-r border-border bg-surface-muted"
      aria-label="Shared document"
    >
      <header class="border-b border-border px-5 py-5">
        <RouterLink to="/" class="text-xl tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-accent">
          numscratch
        </RouterLink>
      </header>
      <div class="min-h-0 flex-1 p-3">
        <div class="rounded-lg bg-active p-3">
          <span class="flex items-center gap-2 text-xs font-medium text-ink-muted">
            <i class="ti ti-eye" aria-hidden="true" /> Shared calculator
          </span>
          <strong class="mt-2 block break-words text-sm font-semibold text-ink">
            {{ document?.title ?? 'Shared document' }}
          </strong>
        </div>
      </div>
      <footer class="space-y-2 border-t border-border p-3">
        <span class="flex items-center gap-2 rounded-md px-2 py-2 text-xs text-ink-muted" role="status">
          <span
            class="size-2 rounded-full"
            :class="liveStatus === 'live' ? 'bg-emerald-500' : liveStatus === 'offline' ? 'bg-amber-500' : 'animate-pulse bg-blue-500'"
            aria-hidden="true"
          />
          {{ liveLabel }}
        </span>
        <RouterLink
          :to="{ name: 'shared-document', params: { shareToken }, query: { presentation: '1' } }"
          class="flex items-center gap-2 rounded-md px-2 py-2 text-xs font-medium text-accent hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          <i class="ti ti-presentation" aria-hidden="true" /> Open presentation mode
        </RouterLink>
      </footer>
    </aside>

    <main class="relative min-w-0 flex-1">
      <div v-if="loading" class="grid size-full place-items-center text-sm text-ink-subtle" role="status">
        Opening shared document…
      </div>
      <div v-else-if="errorMessage" class="grid size-full place-items-center p-8 text-center">
        <div>
          <i class="ti ti-link-off text-3xl text-red-700 dark:text-red-400" aria-hidden="true" />
          <h1 class="mt-3 text-lg font-semibold text-ink">Shared document unavailable</h1>
          <p class="mt-1 text-sm text-ink-muted">{{ errorMessage }}</p>
        </div>
      </div>
      <MathEditor
        v-else-if="document"
        :key="shareToken"
        :model-value="document.content"
        :currency-rates="currencyRates"
        read-only
      />
    </main>
  </div>
</template>
