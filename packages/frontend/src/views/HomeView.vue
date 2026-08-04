<script setup lang="ts">
import { computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouteParams } from '@vueuse/router'
import MathEditor from '@/components/MathEditor.vue'
import { useWorkspaceStore } from '@/stores/workspace'
import {useTitle} from "@vueuse/core";

const workspace = useWorkspaceStore()
const { activeDocument, activeDocumentId, currencyRates, initialized, syncStatus, user, visibleDocuments } =
  storeToRefs(workspace)
const documentIdParam = useRouteParams('documentId')

useTitle(() => `${activeDocument.value?.title || '-'} | numscratch`)

const requestedDocumentId = computed(() =>
  typeof documentIdParam.value === 'string' ? documentIdParam.value : null,
)
const routedDocumentReady = computed(
  () => activeDocument.value?.id === requestedDocumentId.value,
)

watch(
  [requestedDocumentId, visibleDocuments, initialized, syncStatus],
  ([documentId, documents, isInitialized, status]) => {
    if (!isInitialized) return

    if (documentId && documents.some((document) => document.id === documentId)) {
      workspace.selectDocument(documentId)
      return
    }

    // RxDB's live query can publish a newly created document shortly after the
    // insert promise resolves. Keep its route stable during that short window.
    if (documentId && activeDocumentId.value === documentId) return

    const initialCloudSyncRunning = Boolean(user.value) && ['connecting', 'syncing'].includes(status)
    if (documentId && initialCloudSyncRunning && activeDocumentId.value !== documentId) return

    const fallback =
      documents.find((document) => document.id === activeDocumentId.value) ?? documents[0] ?? null
    documentIdParam.value = fallback?.id ?? null
  },
  { immediate: true },
)
</script>

<template>
  <div class="h-full min-w-0">
    <MathEditor
      v-if="activeDocument && routedDocumentReady"
      :key="activeDocument.id"
      :currency-rates="currencyRates"
      :model-value="activeDocument.content"
      @update:model-value="workspace.queueDocumentContent(activeDocument.id, $event)"
    />
    <div v-else class="grid size-full place-items-center text-sm text-ink-subtle">
      {{
        initialized && visibleDocuments.length === 0
          ? 'Create a document to start calculating.'
          : 'Opening your document…'
      }}
    </div>
  </div>
</template>
