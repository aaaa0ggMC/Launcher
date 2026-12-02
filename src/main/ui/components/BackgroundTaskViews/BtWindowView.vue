<script setup lang="ts">
import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import type { ChildWindowInfo } from '@shared/types'
import { KitAlert, KitButton, KitChip, KitDivider } from '@ui/kit'
import { translate } from '@ui/i18n'

const props = defineProps<{ window: ChildWindowInfo }>()

const uiLang = inject<Ref<string>>('cockpit:lang', ref('zh'))
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

function control(action: string, patch?: Record<string, unknown>): void {
  void window.cockpit.controlWindow(props.window.id, action, patch)
}
</script>

<template>
  <div class="win-view">
    <!-- Header: identity + state, then icon-only control group (DESIGN §4.2:
         tools grouped ga-1, comfortable py/pb so nothing hugs the divider). -->
    <div class="win-header">
      <div class="win-meta">
        <div class="d-flex align-center ga-2">
          <span class="text-subtitle-2 font-weight-medium">{{ window.id }}</span>
          <KitChip size="inline" tone="info">
            {{ t('bt.kind.window') }}
          </KitChip>
          <KitChip v-if="window.locked" size="inline" tone="warning" icon="mdi-lock-outline">
            {{ t('bt.win.locked') }}
          </KitChip>
        </div>
        <div class="text-caption on-surface-variant mt-1">
          {{ t('bt.win.view') }} · {{ window.view }}
        </div>
        <div class="text-caption on-surface-variant mt-1">
          {{ window.width }}×{{ window.height }}
          <span v-if="window.alwaysOnTop" class="ml-2">· {{ t('bt.win.pinned') }}</span>
          <span v-if="window.minimized" class="ml-2">· {{ t('bt.win.minimized') }}</span>
          <span v-if="window.maximized" class="ml-2">· {{ t('bt.win.maximized') }}</span>
        </div>
      </div>

      <div class="flex-grow-1" />

      <div class="win-controls">
        <v-tooltip :text="t('bt.win.pin')" location="bottom">
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                :active="window.alwaysOnTop"
                :icon="window.alwaysOnTop ? 'mdi-pin' : 'mdi-pin-off-outline'"
                @click="control('pin')"
              />
            </span>
          </template>
        </v-tooltip>
        <v-tooltip :text="t('bt.win.frameless')" location="bottom">
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                :active="window.frameless"
                icon="mdi-border-outside"
                @click="control('style', { frameless: !window.frameless })"
              />
            </span>
          </template>
        </v-tooltip>
        <v-tooltip :text="t('bt.win.rounded')" location="bottom">
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                :active="window.rounded"
                icon="mdi-radius-outline"
                @click="control('style', { rounded: !window.rounded })"
              />
            </span>
          </template>
        </v-tooltip>
        <v-tooltip :text="window.locked ? t('bt.win.unlock') : t('bt.win.lock')" location="bottom">
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                :active="window.locked"
                :icon="window.locked ? 'mdi-lock' : 'mdi-lock-open-variant-outline'"
                @click="control('lock')"
              />
            </span>
          </template>
        </v-tooltip>
      </div>

      <KitDivider vertical class="win-divider" />

      <div class="win-controls">
        <v-tooltip :text="t('bt.win.minimize')" location="bottom">
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                icon="mdi-window-minimize"
                @click="control('minimize')"
              />
            </span>
          </template>
        </v-tooltip>
        <v-tooltip
          :text="window.maximized ? t('bt.win.restore') : t('bt.win.maximize')"
          location="bottom"
        >
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                :icon="window.maximized ? 'mdi-window-restore' : 'mdi-window-maximize'"
                @click="control('toggle-maximize')"
              />
            </span>
          </template>
        </v-tooltip>
        <v-tooltip :text="t('bt.win.close')" location="bottom">
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                icon-only
                size="sm"
                variant="danger"
                icon="mdi-close"
                @click="control('close')"
              />
            </span>
          </template>
        </v-tooltip>
      </div>
    </div>

    <KitDivider />

    <div class="win-info">
      <KitAlert :tone="window.locked ? 'warning' : 'info'" class="win-alert">
        {{ window.locked ? t('bt.win.lockedHint') : t('bt.win.hint') }}
      </KitAlert>
    </div>
  </div>
</template>

<style scoped>
.win-view {
  height: 100%;
  display: flex;
  flex-direction: column;
}
/* DESIGN §3: header padding py-3/pb-3 minimum, no element hugs the divider. */
.win-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  flex-wrap: wrap;
}
.win-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
/* DESIGN §4.3: chips get explicit padding so labels don't hug the border. */
.win-chip {
  padding-block: 4px;
  min-height: 24px;
}
.win-controls {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.win-divider {
  align-self: stretch;
  margin: 2px 2px;
}
.win-info {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}
.win-alert {
  padding: 8px 12px;
}
</style>
