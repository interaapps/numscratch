<script setup lang="ts">
import { RouterView } from 'vue-router'
</script>

<template>
  <div class="flex size-full min-w-0">
    <nav class="w-70 shrink-0 border-r border-neutral-300 bg-[#f7f7f2]">
      <header class="p-4">
        <span class="text-xl tracking-tight">
          numscratch
        </span>
      </header>
    </nav>

    <main class="h-full min-w-0 flex-1">
      <RouterView />
    </main>
  </div>
</template>
