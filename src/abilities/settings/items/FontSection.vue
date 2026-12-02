<script setup lang="ts">
defineOptions({ name: 'cockpit-settings-font' })

import { computed, inject, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitCaption, KitSection, KitSegmented, KitTextField } from '@ui/kit'

type FontMode = 'default' | 'system' | 'custom'

const FONT_MODES: readonly FontMode[] = ['default', 'system', 'custom']

function isFontMode(v: unknown): v is FontMode {
  return typeof v === 'string' && (FONT_MODES as readonly string[]).includes(v)
}

const mode = ref<FontMode>('default')
const family = ref('')
const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

const modeOptions = computed(() => [
  { label: translate(uiLang.value, 'font.default'), value: 'default' },
  { label: translate(uiLang.value, 'font.system'), value: 'system' },
  { label: translate(uiLang.value, 'font.custom'), value: 'custom' }
])

onMounted(async () => {
  const cfg = await window.cockpit.getConfig()
  const font = (cfg?.font as { mode?: unknown; family?: unknown } | undefined) ?? {}
  mode.value = isFontMode(font.mode) ? font.mode : 'default'
  family.value = typeof font.family === 'string' ? font.family : ''
})

async function commit(nextMode?: FontMode, nextFamily?: string): Promise<void> {
  const m = nextMode ?? mode.value
  const f = nextFamily ?? family.value
  mode.value = m
  family.value = f
  await window.cockpit.setConfig({ font: { mode: m, family: f } })
}

async function setMode(v: string | number): Promise<void> {
  await commit(isFontMode(v) ? v : 'default')
}

function commitFamily(): void {
  void commit()
}

function currentModeLabel(): string {
  if (mode.value === 'system') return translate(uiLang.value, 'font.system')
  if (mode.value === 'custom') return translate(uiLang.value, 'font.custom')
  return translate(uiLang.value, 'font.default')
}

/** Deep export: font mode (+ family when custom). */
defineExpose({
  toMarkdown: (): string => {
    const head = `${translate(uiLang.value, 'font.title')}: ${currentModeLabel()}`
    return mode.value === 'custom' && family.value.trim()
      ? `${head} (${family.value.trim()})`
      : head
  }
})
</script>

<template>
  <KitSection variant="card" :title="translate(uiLang, 'font.title')" icon="mdi-format-font">
    <KitSegmented :model-value="mode" :options="modeOptions" @update:model-value="setMode" />
    <KitTextField
      v-if="mode === 'custom'"
      v-model="family"
      :label="translate(uiLang, 'font.family')"
      :placeholder="translate(uiLang, 'font.familyPlaceholder')"
      @blur="commitFamily"
      @keydown.enter.prevent="commitFamily"
    />
    <KitCaption>{{ translate(uiLang, 'font.caption') }}</KitCaption>
  </KitSection>
</template>
