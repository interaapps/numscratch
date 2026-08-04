<script setup lang="ts">
import type { NumscratchDocumentData } from '@/database/documents'
import type { AccountUser } from '@/stores/workspace'
import type { SyncStatus } from '@/services/document-sync'

defineProps<{
  documents: NumscratchDocumentData[]
  activeDocumentId: string
  initialized: boolean
  errorMessage: string
  user: AccountUser | null
  syncStatus: SyncStatus
  syncIcon: string
  syncLabel: string
}>()

const emit = defineEmits<{
  create: []
  delete: [id: string]
  login: []
  logout: []
  open: [id: string]
}>()
</script>

<template>
  <nav class="flex w-70 shrink-0 flex-col border-r border-neutral-300 bg-[#f7f7f2]" aria-label="Documents">
    <header class="flex items-center justify-between px-4 py-4">
      <span class="text-xl tracking-tight">numscratch</span>
      <button
        type="button"
        class="grid size-8 place-items-center rounded-md text-neutral-500 transition-colors hover:bg-black/5 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72] disabled:opacity-40"
        aria-label="New document"
        title="New document"
        :disabled="!initialized"
        @click="emit('create')"
      >
        <i class="ti ti-plus text-lg" aria-hidden="true" />
      </button>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
      <p v-if="!initialized" class="px-2 py-3 text-xs text-neutral-500" role="status">
        Opening local documents…
      </p>
      <ul v-else class="space-y-0.5">
        <li
          v-for="document in documents"
          :key="document.id"
          class="group flex items-center rounded-md transition-colors"
          :class="document.id === activeDocumentId ? 'bg-black/[0.06]' : 'hover:bg-black/[0.035]'"
        >
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#537d72]"
            :aria-current="document.id === activeDocumentId ? 'page' : undefined"
            @click="emit('open', document.id)"
          >
            <i
              class="ti shrink-0 text-sm text-neutral-400"
              :class="document.ownerId === 'local' ? 'ti-device-laptop' : 'ti-cloud'"
              aria-hidden="true"
            />
            <span class="truncate text-sm text-neutral-700">{{ document.title }}</span>
          </button>
          <button
            type="button"
            class="mr-1 grid size-7 shrink-0 place-items-center rounded text-neutral-400 opacity-0 transition hover:bg-black/5 hover:text-red-700 focus:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#537d72] group-hover:opacity-100"
            :aria-label="`Delete ${document.title}`"
            title="Delete document"
            @click="emit('delete', document.id)"
          >
            <i class="ti ti-trash text-sm" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </div>

    <p
      v-if="errorMessage"
      class="mx-3 mb-2 rounded-md bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-800"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <div class="border-t border-neutral-300 p-3">
      <button
        v-if="!user"
        type="button"
        class="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-neutral-700 transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72]"
        @click="emit('login')"
      >
        <i class="ti ti-login text-base text-neutral-500" aria-hidden="true" />
        <span>Sign in to sync</span>
      </button>

      <div v-else class="flex items-center gap-2 rounded-md px-2 py-1.5">
        <span
          class="grid size-8 shrink-0 place-items-center rounded-full bg-[#e7e2d7] text-sm font-semibold text-[#6e6048]"
          aria-hidden="true"
        >{{ user.displayName.slice(0, 1).toUpperCase() }}</span>
        <span class="min-w-0 flex-1">
          <strong class="block truncate text-xs font-semibold text-neutral-700">{{ user.displayName }}</strong>
          <small class="block truncate text-[0.65rem] text-neutral-500">@{{ user.name }}</small>
        </span>
        <span class="grid size-7 place-items-center text-neutral-500" :title="syncLabel" role="status">
          <span class="sr-only">{{ syncLabel }}</span>
          <i class="ti text-base" :class="[syncIcon, { 'animate-pulse': syncStatus === 'syncing' }]" aria-hidden="true" />
        </span>
        <button
          type="button"
          class="grid size-7 place-items-center rounded text-neutral-400 transition hover:bg-black/5 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72]"
          aria-label="Sign out"
          title="Sign out"
          @click="emit('logout')"
        >
          <i class="ti ti-logout text-base" aria-hidden="true" />
        </button>
      </div>
    </div>
  </nav>
</template>
