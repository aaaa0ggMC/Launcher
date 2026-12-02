<script setup lang="ts">
import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import type { FtUiState } from '../types'
import { translate } from '@ui/i18n'
import { KitButton } from '@ui/kit'

export interface FtPresetMeta {
  name: string
  description: string
}

const state = inject('ft:state') as FtUiState
const presets = inject('ft:presets') as Ref<FtPresetMeta[]>
const loading = inject('ft:presetLoading') as Ref<boolean>
const loadPreset = inject('ft:loadPreset') as (name: string) => Promise<void>

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

/** Per-preset leading icon, matching the apps ability's icon+label button style. */
const PRESET_ICONS: Record<string, string> = {
  circle: 'mdi-circle-outline',
  circle3d: 'mdi-orbit',
  torus: 'mdi-ring',
  limacon: 'mdi-chart-arc',
  cardioid: 'mdi-heart-outline',
  square: 'mdi-square-outline',
  star: 'mdi-star-outline',
  heart: 'mdi-heart',
  random: 'mdi-shuffle-variant'
}
</script>

<template>
  <div class="preset-grid">
    <KitButton
      v-for="p in presets"
      :key="p.name"
      :variant="state.currentPreset === p.name ? 'tonal' : 'secondary'"
      :active="state.currentPreset === p.name"
      :icon="PRESET_ICONS[p.name]"
      :loading="loading && state.currentPreset === p.name"
      :title="t('ft.presetDesc.' + p.name, p.description)"
      block
      @click="loadPreset(p.name)"
    >
      {{ t('ft.preset.' + p.name, p.name) }}
    </KitButton>
  </div>
</template>

<style scoped>
.preset-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
</style>
