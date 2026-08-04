<script setup lang="ts">
import type { NumscratchDocumentData } from '@/database/documents'
import type { AccountUser } from '@/stores/workspace'
import type { SyncStatus } from '@/services/document-sync'

defineProps<{
  collapsed: boolean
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
  search: []
  share: [id: string]
  toggle: []
}>()
</script>

<template>
  <nav
    class="flex shrink-0 flex-col overflow-hidden border-r border-border bg-surface-muted transition-[width] duration-200 ease-out"
    :class="collapsed ? 'w-16' : 'w-70'"
    aria-label="Documents"
  >
    <header class="flex h-16 shrink-0 items-center gap-1 px-3" :class="collapsed ? 'justify-center' : undefined">
      <span v-if="!collapsed" class="min-w-0 flex-1 truncate text-xl tracking-tight">numscratch</span>
      <button
        v-if="!collapsed"
        type="button"
        class="grid size-8 place-items-center rounded-md text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
        aria-label="New document"
        title="New document (Ctrl+N)"
        :disabled="!initialized"
        @click="emit('create')"
      >
        <i class="ti ti-plus text-lg" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-md text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
        :title="`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)`"
        @click="emit('toggle')"
      >
        <i
          class="ti text-lg"
          :class="collapsed ? 'ti-layout-sidebar-left-expand' : 'ti-layout-sidebar-left-collapse'"
          aria-hidden="true"
        />
      </button>
    </header>

    <button
      type="button"
      class="mb-1 flex shrink-0 items-center rounded-md text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      :class="collapsed ? 'mx-auto size-9 justify-center' : 'mx-2 gap-2.5 px-2.5 py-2 text-sm'"
      aria-label="Search documents and commands"
      title="Search documents and commands (Ctrl+K)"
      @click="emit('search')"
    >
      <i class="ti ti-search text-base" aria-hidden="true" />
      <span v-if="!collapsed" class="flex-1 text-left">Search</span>
      <kbd v-if="!collapsed" class="rounded border border-border bg-surface-raised/60 px-1.5 py-0.5 text-[0.6rem] text-ink-muted">Ctrl K</kbd>
    </button>

    <button
      v-if="collapsed"
      type="button"
      class="mx-auto mb-2 grid size-9 shrink-0 place-items-center rounded-md text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
      aria-label="New document"
      title="New document (Ctrl+N)"
      :disabled="!initialized"
      @click="emit('create')"
    >
      <i class="ti ti-plus text-lg" aria-hidden="true" />
    </button>

    <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
      <p v-if="!initialized && !collapsed" class="px-2 py-3 text-xs text-ink-muted" role="status">
        Opening local documents…
      </p>
      <span v-else-if="!initialized" class="grid place-items-center py-3 text-ink-subtle" role="status">
        <span class="sr-only">Opening local documents…</span>
        <i class="ti ti-loader-2 animate-spin" aria-hidden="true" />
      </span>
      <ul v-else class="space-y-0.5">
        <li
          v-for="document in documents"
          :key="document.id"
          class="group flex items-center rounded-md transition-colors"
          :class="document.id === activeDocumentId ? 'bg-active' : 'hover:bg-hover'"
        >
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center rounded-md py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
            :class="collapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'"
            :aria-current="document.id === activeDocumentId ? 'page' : undefined"
            :aria-label="collapsed ? document.title : undefined"
            :title="collapsed ? document.title : undefined"
            @click="emit('open', document.id)"
          >
            <i
              class="ti shrink-0 text-sm text-ink-subtle"
              :class="document.ownerId === 'local' ? 'ti-device-laptop' : 'ti-cloud'"
              aria-hidden="true"
            />
            <span v-if="!collapsed" class="truncate text-sm text-ink">{{ document.title }}</span>
          </button>
          <button
            v-if="!collapsed && document.ownerId !== 'local'"
            type="button"
            class="grid size-7 shrink-0 place-items-center rounded text-ink-subtle opacity-0 transition hover:bg-hover hover:text-accent focus:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent group-hover:opacity-100"
            :aria-label="`Share ${document.title}`"
            title="Share document"
            @click="emit('share', document.id)"
          >
            <i class="ti ti-share-3 text-sm" aria-hidden="true" />
          </button>
          <button
            v-if="!collapsed"
            type="button"
            class="mr-1 grid size-7 shrink-0 place-items-center rounded text-ink-subtle opacity-0 transition hover:bg-hover hover:text-red-700 focus:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent group-hover:opacity-100"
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
      v-if="errorMessage && !collapsed"
      class="mx-3 mb-2 rounded-md bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-800"
      role="alert"
    >
      {{ errorMessage }}
    </p>
    <span
      v-else-if="errorMessage"
      class="mx-auto mb-2 grid size-8 place-items-center rounded-md bg-red-50 text-red-700"
      role="alert"
      :title="errorMessage"
    >
      <span class="sr-only">{{ errorMessage }}</span>
      <i class="ti ti-alert-circle" aria-hidden="true" />
    </span>

    <div class="border-t border-border p-3" :class="collapsed ? 'flex flex-col items-center gap-1' : undefined">
      <button
        v-if="!user"
        type="button"
        class="flex items-center rounded-md py-2 text-left text-sm text-ink transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :class="collapsed ? 'size-9 justify-center px-0' : 'w-full gap-2.5 px-2.5'"
        :aria-label="collapsed ? 'Sign in to sync' : undefined"
        :title="collapsed ? 'Sign in to sync' : undefined"
        @click="emit('login')"
      >
        <i class="ti ti-login text-base text-ink-muted" aria-hidden="true" />
        <span v-if="!collapsed">Sign in to sync</span>
      </button>

      <div v-else class="flex items-center rounded-md" :class="collapsed ? 'flex-col-reverse gap-2 pb-1' : 'gap-2 px-2 py-1.5'">
        <img v-if="user.avatarUrl" class="size-8 object-cover rounded-full" :src="user.avatarUrl" aria-label="profile picture" />
        <span
          v-else
          class="grid size-8 shrink-0 place-items-center rounded-full bg-warm-soft text-sm font-semibold text-warm"
          :aria-label="collapsed ? user.displayName : undefined"
          :aria-hidden="collapsed ? undefined : true"
          :title="collapsed ? user.displayName : undefined"
        >{{ user.displayName.slice(0, 1).toUpperCase() }}</span>

        <span v-if="!collapsed" class="min-w-0 flex-1">
          <strong class="block truncate text-xs font-semibold text-ink">{{ user.displayName }}</strong>
          <small class="block truncate text-[0.65rem] text-ink-muted">@{{ user.name }}</small>
        </span>
        <span class="grid size-7 place-items-center text-ink-muted" :title="syncLabel" role="status">
          <span class="sr-only">{{ syncLabel }}</span>
          <i class="ti text-base" :class="[syncIcon, { 'animate-pulse': syncStatus === 'syncing' }]" aria-hidden="true" />
        </span>
        <button
          v-if="!collapsed"
          type="button"
          class="grid size-7 place-items-center rounded text-ink-subtle transition hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
