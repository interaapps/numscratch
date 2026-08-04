<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { RouterView, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import DocumentSidebar from '@/components/DocumentSidebar.vue'
import PwaUpdateNotice from '@/components/PwaUpdateNotice.vue'
import SyncMigrationDialog from '@/components/SyncMigrationDialog.vue'
import {
  activatePwaUpdate,
  dismissOfflineReady,
  startPwaUpdateChecks,
  usePwaUpdateState,
} from '@/services/pwa-updates'
import { useWorkspaceStore } from '@/stores/workspace'

const workspace = useWorkspaceStore()
const router = useRouter()
const { offlineReady, updateAvailable, updating } = usePwaUpdateState()
const {
  activeDocumentId,
  errorMessage,
  initialized,
  migrationDocumentCount,
  migrationPromptVisible,
  syncStatus,
  user,
  visibleDocuments,
} = storeToRefs(workspace)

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

async function createDocument(): Promise<void> {
  const id = (await workspace.createDocument()) || activeDocumentId.value
  if (!id) return
  await router.push({ name: 'document', params: { documentId: id } })
}

async function applyPwaUpdate(): Promise<void> {
  if (activeDocumentId.value) await workspace.flushDocument(activeDocumentId.value)
  await activatePwaUpdate()
}

onMounted(() => {
  startPwaUpdateChecks()
  void workspace.initialize()
  window.addEventListener('pagehide', flushActiveDocument)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', flushActiveDocument)
  workspace.dispose()
})
</script>

<template>
  <div class="flex size-full min-w-0 bg-white">
    <DocumentSidebar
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
      @login="workspace.login"
      @logout="workspace.logout"
      @open="openDocument"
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
  </div>
</template>
