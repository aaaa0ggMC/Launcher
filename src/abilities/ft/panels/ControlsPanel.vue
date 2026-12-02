<script setup lang="ts">
import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import type { FtUiState } from '../types'
import { translate } from '@ui/i18n'
import { KitButton, KitCheckbox, KitSlider, KitSwitch } from '@ui/kit'

const state = inject('ft:state') as FtUiState
const emit = defineEmits<{ repaint: []; resetView: [] }>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
</script>

<template>
  <div class="d-flex flex-column ga-3">
    <!-- playback row -->
    <div class="ctrl-actions">
      <KitButton
        :variant="state.running ? 'secondary' : 'primary'"
        :icon="state.running ? 'mdi-pause' : 'mdi-play'"
        class="ctrl-actions__primary"
        @click="state.running = !state.running"
      >
        {{ state.running ? t('ft.ctrl.pause') : t('ft.ctrl.play') }}
      </KitButton>
      <KitButton variant="secondary" icon="mdi-eraser" @click="emit('repaint')">
        {{ t('ft.ctrl.repaint') }}
      </KitButton>
      <KitButton variant="secondary" icon="mdi-crosshairs-gps" @click="emit('resetView')">
        {{ t('ft.ctrl.resetView') }}
      </KitButton>
    </div>

    <!-- toggles -->
    <div class="d-flex flex-column ga-2">
      <KitSwitch v-model="state.follow" size="sm" :label="t('ft.ctrl.follow')" />
      <KitSwitch v-model="state.neon" size="sm" :label="t('ft.ctrl.neon')" />
      <KitSwitch
        :model-value="state.mode === '3d'"
        size="sm"
        :label="t('ft.ctrl.mode3d')"
        @update:model-value="state.mode = $event ? '3d' : '2d'"
      />
    </div>

    <!-- display toggles -->
    <div class="d-flex flex-wrap ga-3">
      <KitCheckbox v-model="state.show.vectors" :label="t('ft.ctrl.vectors')" />
      <KitCheckbox v-model="state.show.cover" :label="t('ft.ctrl.cover')" />
      <KitCheckbox v-model="state.show.coords" :label="t('ft.ctrl.coords')" />
      <KitCheckbox v-model="state.show.track" :label="t('ft.ctrl.track')" />
      <KitCheckbox v-model="state.show.final" :label="t('ft.ctrl.final')" />
    </div>

    <!-- sliders -->
    <div class="ft-sliders">
      <div class="ft-slider">
        <div class="ft-slider__head">
          <span class="ft-slider__label">{{ t('ft.ctrl.speed') }}</span>
          <span class="ft-slider__value font-family-mono">{{ state.runSpeed.toFixed(2) }}</span>
        </div>
        <KitSlider v-model="state.runSpeed" size="sm" :min="0.05" :max="4" :step="0.05" />
      </div>
      <div class="ft-slider">
        <div class="ft-slider__head">
          <span class="ft-slider__label">{{ t('ft.ctrl.pointsLimit') }}</span>
          <span class="ft-slider__value font-family-mono">{{ state.verticesLimit }}</span>
        </div>
        <KitSlider v-model="state.verticesLimit" size="sm" :min="200" :max="8000" :step="200" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ctrl-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.ctrl-actions__primary {
  grid-column: 1 / -1;
  min-height: 40px;
}

.ft-sliders {
  display: flex;
  flex-direction: column;
}

.ft-slider + .ft-slider {
  margin-top: 4px;
}

.ft-slider__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 2px;
}

.ft-slider__label {
  font-size: 0.95rem;
  font-weight: 500;
}

.ft-slider__value {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface-variant), 0.9);
}

/* Narrow screens (≤720px): two columns of text buttons do not fit a phone,
   and the panel itself is a bottom sheet by then — stack to one column. */
@media (max-width: 720px) {
  .ctrl-actions {
    grid-template-columns: 1fr;
  }
}
</style>
