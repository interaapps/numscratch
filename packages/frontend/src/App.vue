<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import type { NumscratchDocumentData } from '@/database/documents'
import { storeToRefs } from 'pinia'
import DocumentSidebar from '@/components/DocumentSidebar.vue'
import CommandPalette from '@/components/CommandPalette.vue'
import PwaUpdateNotice from '@/components/PwaUpdateNotice.vue'
import SyncMigrationDialog from '@/components/SyncMigrationDialog.vue'
import ShareDocumentDialog from '@/components/ShareDocumentDialog.vue'
import {
  activatePwaUpdate,
  dismissOfflineReady,
  startPwaUpdateChecks,
  usePwaUpdateState,
} from '@/services/pwa-updates'
import { useWorkspaceStore } from '@/stores/workspace'

const workspace = useWorkspaceStore()
const router = useRouter()
const route = useRoute()
const SIDEBAR_COLLAPSED_KEY = 'numscratch.sidebarCollapsed'
const sidebarCollapsed = ref(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true')
const commandPaletteOpen = ref(false)
const sharedDocumentId = ref<string | null>(null)
const { offlineReady, updateAvailable, updating } = usePwaUpdateState()
const {
  activeDocumentId,
  currencyRates,
  errorMessage,
  initialized,
  migrationDocumentCount,
  migrationPromptVisible,
  syncStatus,
  user,
  visibleDocuments,
} = storeToRefs(workspace)
const isSharedRoute = computed(
  () => route.name === 'shared-document' || route.path.startsWith('/share/'),
)
const sharedDocument = computed<NumscratchDocumentData | null>(() =>
  visibleDocuments.value.find((document) => document.id === sharedDocumentId.value) ?? null,
)

const syncIcon = computed(() => {
  switch (syncStatus.value) {
    case 'syncing':
      return 'ti-cloud-upload'
    case 'synced':
      return 'ti-cloud-check'
    case 'offline':
      return 'ti-cloud-off'
    case 'error':
      return 'ti-cloud-exclamation'
    default:
      return 'ti-cloud'
  }
})

const syncLabel = computed(() => {
  switch (syncStatus.value) {
    case 'syncing':
      return 'Syncing changes'
    case 'synced':
      return 'All changes synced'
    case 'offline':
      return 'Offline — changes stay on this device'
    case 'error':
      return 'Sync needs attention'
    default:
      return 'Connecting to the cloud'
  }
})

function flushActiveDocument(): void {
  if (activeDocumentId.value) void workspace.flushDocument(activeDocumentId.value)
}

function openDocument(id: string): void {
  void router.push({ name: 'document', params: { documentId: id } })
}

function openShareDialog(id: string): void {
  sharedDocumentId.value = id
  void workspace.flushDocument(id)
}

async function createDocument(): Promise<void> {
  const id = (await workspace.createDocument()) || activeDocumentId.value
  if (!id) return
  await router.push({ name: 'document', params: { documentId: id } })
}

async function duplicateDocument(id: string) {
  const copy = await workspace.duplicateDocument(id)
  if (copy) openDocument(copy)
}

function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value
  localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed.value))
}

function toggleMathInput(): void {
  window.dispatchEvent(new CustomEvent('numscratch:toggle-math-input'))
}

function switchDocument(direction: -1 | 1): void {
  const documents = visibleDocuments.value
  if (documents.length < 2) return
  const currentIndex = Math.max(0, documents.findIndex((document) => document.id === activeDocumentId.value))
  const nextIndex = (currentIndex + direction + documents.length) % documents.length
  const nextDocument = documents[nextIndex]
  if (nextDocument) openDocument(nextDocument.id)
}

function handleGlobalShortcut(event: KeyboardEvent): void {
  if (isSharedRoute.value) return
  if (event.defaultPrevented || event.repeat) return
  const commandKey = event.ctrlKey || event.metaKey
  if (commandKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    commandPaletteOpen.value = true
  } else if (commandKey && event.key.toLowerCase() === 'n') {
    event.preventDefault()
    commandPaletteOpen.value = false
    void createDocument()
  } else if (commandKey && event.key.toLowerCase() === 'b') {
    event.preventDefault()
    toggleSidebar()
  } else if (commandKey && event.shiftKey && event.key.toLowerCase() === 'm') {
    event.preventDefault()
    commandPaletteOpen.value = false
    toggleMathInput()
  } else if (event.altKey && !commandKey && event.key === 'ArrowUp') {
    event.preventDefault()
    commandPaletteOpen.value = false
    switchDocument(-1)
  } else if (event.altKey && !commandKey && event.key === 'ArrowDown') {
    event.preventDefault()
    commandPaletteOpen.value = false
    switchDocument(1)
  }
}

async function applyPwaUpdate(): Promise<void> {
  if (activeDocumentId.value) await workspace.flushDocument(activeDocumentId.value)
  await activatePwaUpdate()
}

onMounted(() => {
  startPwaUpdateChecks()
  if (!isSharedRoute.value) void workspace.initialize()
  window.addEventListener('pagehide', flushActiveDocument)
  window.addEventListener('keydown', handleGlobalShortcut)
})

watch(isSharedRoute, (shared) => {
  if (!shared) void workspace.initialize()
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', flushActiveDocument)
  window.removeEventListener('keydown', handleGlobalShortcut)
  workspace.dispose()
})
</script>

<template>
  <div class="flex size-full min-w-0 bg-surface">
    <DocumentSidebar
      v-if="!isSharedRoute"
      :collapsed="sidebarCollapsed"
      :documents="visibleDocuments"
      :active-document-id="activeDocumentId"
      :initialized="initialized"
      :error-message="errorMessage"
      :user="user"
      :sync-status="syncStatus"
      :sync-icon="syncIcon"
      :sync-label="syncLabel"
      @create="createDocument"
      @delete="workspace.deleteDocument"
      @duplicate="duplicateDocument"
      @organize="workspace.organizeDocument"
      @login="workspace.login"
      @logout="workspace.logout"
      @open="openDocument"
      @search="commandPaletteOpen = true"
      @share="openShareDialog"
      @toggle="toggleSidebar"
    />

    <main class="h-full min-w-0 flex-1">
      <RouterView />
    </main>

    <SyncMigrationDialog
      v-if="migrationPromptVisible"
      :document-count="migrationDocumentCount"
      @accept="workspace.acceptMigration"
      @decline="workspace.declineMigration"
    />

    <PwaUpdateNotice
      :offline-ready="offlineReady"
      :update-available="updateAvailable"
      :updating="updating"
      @dismiss-offline="dismissOfflineReady"
      @update="applyPwaUpdate"
    />

    <CommandPalette
      v-if="commandPaletteOpen && !isSharedRoute"
      :documents="visibleDocuments"
      :currency-rates="currencyRates"
      :active-document-id="activeDocumentId"
      :sidebar-collapsed="sidebarCollapsed"
      @close="commandPaletteOpen = false"
      @create="createDocument"
      @math-input="toggleMathInput"
      @open="openDocument"
      @toggle-sidebar="toggleSidebar"
    />

    <ShareDocumentDialog
      v-if="sharedDocument && !isSharedRoute"
      :document-id="sharedDocument.id"
      :document-title="sharedDocument.title"
      :sync-status="syncStatus"
      @close="sharedDocumentId = null"
    />
  </div>
</template>
