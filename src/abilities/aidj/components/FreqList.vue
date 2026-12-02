<script setup lang="ts">
import { inject, onBeforeUnmount, onMounted, ref, computed } from 'vue'
import type { Ref } from 'vue'
import { translate, translateTemplate } from '../../../main/ui/i18n'
import FreqRow from './FreqRow.vue'
import { KitButton, KitCaption, KitEmpty } from '@ui/kit'

interface FreqRowData {
  name: string
  times: number
  path: string
}

defineOptions({ name: 'AidjFreqList' })

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const tt = (key: string, vars: Record<string, string | number>, fallback?: string): string =>
  translateTemplate(
    uiLang.value,
    key,
    Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v)])) as Record<
      string,
      string
    >,
    fallback
  )

const rows = ref<FreqRowData[]>([])
const sortDesc = ref(true)
const loading = ref(true)
const wrapRef = ref<HTMLElement | null>(null)
const scrollHeight = ref(320)
const snackOpen = ref(false)
const snackText = ref('')
const snackColor = ref('success')

const sorted = computed(() => {
  const list = [...rows.value]
  list.sort((a, b) => (sortDesc.value ? b.times - a.times : a.times - b.times))
  return list
})

let snackTimer: ReturnType<typeof setTimeout> | undefined
async function handlePlay(path: string): Promise<void> {
  try {
    const r = (await window.cockpit.command('aidj.send', { path: [path] })) as {
      ok?: boolean
      error?: string
    }
    if (r?.ok) {
      snackText.value = t('aidj.freq.played', '已发送到播放器')
      snackColor.value = 'success'
    } else {
      snackText.value = r?.error || t('aidj.freq.play_failed', '播放失败')
      snackColor.value = 'error'
    }
  } catch (e) {
    snackText.value = tt(
      'aidj.freq.play_failed_msg',
      { err: e instanceof Error ? e.message : String(e) },
      '播放失败: {err}'
    )
    snackColor.value = 'error'
  }
  snackOpen.value = true
  if (snackTimer) clearTimeout(snackTimer)
  snackTimer = setTimeout(() => {
    snackOpen.value = false
  }, 2200)
}

async function load(): Promise<void> {
  loading.value = true
  try {
    const r = (await window.cockpit.command('aidj.freq')) as {
      ok?: boolean
      rows?: FreqRowData[]
    }
    rows.value = r?.ok && Array.isArray(r.rows) ? r.rows : []
  } catch {
    rows.value = []
  } finally {
    loading.value = false
  }
}

let ro: ResizeObserver | null = null
onMounted(() => {
  void load()
  if (wrapRef.value) {
    const setH = (): void => {
      scrollHeight.value = Math.max(160, wrapRef.value?.clientHeight ?? 320)
    }
    setH()
    ro = new ResizeObserver(setH)
    ro.observe(wrapRef.value)
  }
})
onBeforeUnmount(() => {
  ro?.disconnect()
  ro = null
  if (snackTimer) clearTimeout(snackTimer)
})
</script>

<template>
  <div class="freq-root d-flex flex-column">
    <div class="d-flex align-center ga-2 px-1 pt-1 pb-1">
      <KitButton
        icon-only
        size="sm"
        variant="ghost"
        :icon="sortDesc ? 'mdi-sort-descending' : 'mdi-sort-ascending'"
        :title="t('aidj.freq.sort', '切换排序')"
        @click="sortDesc = !sortDesc"
      />
      <KitCaption> {{ t('aidj.sessions.count', '会话') }} {{ sorted.length }} </KitCaption>
      <div class="flex-grow-1" />
    </div>

    <div ref="wrapRef" class="freq-scroll-wrap">
      <v-virtual-scroll
        v-if="!loading && sorted.length"
        :items="sorted"
        :height="scrollHeight"
        :item-height="52"
        class="freq-scroll"
      >
        <template #default="{ item, index }">
          <FreqRow :data="item" :index="index" @play="handlePlay" />
        </template>
      </v-virtual-scroll>
      <KitEmpty
        v-else-if="!loading && sorted.length === 0"
        icon="mdi-poll"
        :title="t('aidj.freq.empty', '暂无频率数据')"
        class="mt-4"
      />
    </div>

    <div v-if="snackOpen" class="freq-toast kit-surface">
      {{ snackText }}
    </div>
  </div>
</template>

<style scoped>
.freq-root {
  min-height: 0;
}
.freq-scroll-wrap {
  /* 视口高度一律用 --app-vh（手机上 100vh 是地址栏收起的大视口，会产生外层空滚动条） */
  height: min(calc(60 * var(--app-vh)), 400px);
  overflow: hidden;
}
/* 滚动条样式统一由 global.css 提供：这里不能写 scrollbar-width / scrollbar-color，
   Chromium 一看到它们就切回系统原生滚动条（见 AGENTS.md）。 */
.freq-scroll::-webkit-scrollbar {
  width: 6px;
}
.freq-scroll::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface-variant), 0.45);
  border-radius: 3px;
}
.freq-toast {
  position: fixed;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 18px;
  border-radius: var(--kit-radius-md);
  box-shadow: var(--kit-shadow-md);
  font-size: var(--kit-text-body);
  z-index: 2000;
}
</style>
