<script setup lang="ts">
import { computed } from 'vue'
import type { EChartsOption } from 'echarts'
import { LineChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import AppDialog from '@/components/AppDialog.vue'

use([
  CanvasRenderer,
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkPointComponent,
  AriaComponent,
])

const props = defineProps<{
  title: string
  subtitle: string
  option?: EChartsOption
  loading?: boolean
  error?: string
}>()

const emit = defineEmits<{ close: [] }>()
const accessibleOption = computed<EChartsOption | undefined>(() => {
  if (!props.option) return undefined
  return {
    ...props.option,
    aria: {
      enabled: true,
      description: `${props.title}. ${props.subtitle}`,
    },
  }
})
</script>

<template>
  <AppDialog fullscreen title-id="graph-dialog-title" description-id="graph-dialog-subtitle" @close="emit('close')">
    <section
      class="flex size-full min-h-0 flex-col bg-[#fffffc] text-[#252521]"
    >
      <header class="flex shrink-0 items-center gap-5 border-b border-[#deded8] px-6 py-4">
        <div class="min-w-0 flex-1">
          <h2 id="graph-dialog-title" class="truncate text-lg font-semibold tracking-tight text-[#30302c]">{{ title }}</h2>
          <p id="graph-dialog-subtitle" class="mt-0.5 truncate font-mono text-xs text-[#89887f]">{{ subtitle }}</p>
        </div>
        <div class="flex shrink-0 items-center gap-3">
          <slot name="controls" />
          <button
            autofocus
            type="button"
            class="grid size-9 place-items-center rounded-md text-[#737269] transition-colors hover:bg-black/5 hover:text-[#252521] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537d72]"
            aria-label="Close graph"
            title="Close graph"
            @click="emit('close')"
          >
            <i class="ti ti-x text-xl" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div class="relative min-h-0 flex-1 p-5 sm:p-8">
        <div v-if="loading" class="grid size-full place-items-center text-sm text-[#89887f]" role="status" aria-live="polite">
          <span class="flex items-center gap-2.5">
            <i class="ti ti-loader-2 animate-spin text-lg" aria-hidden="true" />
            Loading graph…
          </span>
        </div>
        <div v-else-if="error" class="grid size-full place-items-center px-6 text-center" role="alert">
          <div class="max-w-lg">
            <i class="ti ti-chart-line-off text-3xl text-[#b14b3b]" aria-hidden="true" />
            <p class="mt-3 text-sm leading-relaxed text-[#7b433a]">{{ error }}</p>
          </div>
        </div>
        <VChart
          v-else-if="accessibleOption"
          class="size-full"
          :option="accessibleOption"
          :aria-label="`${title}. ${subtitle}`"
          autoresize
        />
      </div>
    </section>
  </AppDialog>
</template>
