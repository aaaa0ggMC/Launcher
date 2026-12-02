<script setup lang="ts">
defineOptions({ name: 'cockpit-autostart' })

import { inject, onMounted, ref, shallowRef } from 'vue'
import type { Ref } from 'vue'
import type { AutostartEntry } from './types'
import { translate } from '@ui/i18n'
import LoadingBar from '@ui/components/LoadingBar.vue'
import {
  KitCaption,
  KitCard,
  KitChip,
  KitEmpty,
  KitGrid,
  KitPage,
  KitSwitch,
  KitToolbar,
  KitTruncated
} from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

const entries = shallowRef<AutostartEntry[]>([])
const loading = ref(false)
const toggling = ref<string | null>(null)
const error = ref('')

async function load(): Promise<void> {
  loading.value = true
  try {
    entries.value = await window.cockpit.listAutostart()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

async function toggle(e: AutostartEntry): Promise<void> {
  toggling.value = e.file
  try {
    const next = e.hidden
    entries.value = await window.cockpit.toggleAutostart(e.file, !next)
  } finally {
    toggling.value = null
  }
}

onMounted(load)

/** Export autostart entries as markdown (name + enabled state + exec + file). */
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'autostart.mdHeading')]
  if (entries.value.length === 0) {
    lines.push(`- ${translate(uiLang.value, 'autostart.empty')}`)
    return lines.join('\n')
  }
  for (const e of entries.value) {
    const state = e.hidden
      ? translate(uiLang.value, 'autostart.disabled')
      : translate(uiLang.value, 'autostart.enabled')
    lines.push(`- **${e.name}** — ${state}`)
    lines.push(`  - ${translate(uiLang.value, 'autostart.mdExec')}: \`${e.exec}\``)
    lines.push(`  - ${translate(uiLang.value, 'autostart.mdFile')}: \`${e.file}\``)
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <KitPage mode="document" class="autostart-page">
    <KitToolbar
      :title="translate(uiLang, 'autostart.heading')"
      :subtitle="translate(uiLang, 'autostart.subtitle')"
      icon="mdi-rocket-launch-outline"
    />

    <LoadingBar :loading="loading" :error="error" />

    <KitGrid v-if="entries.length" :min-col="280" :gap="12">
      <KitCard
        v-for="e in entries"
        :key="e.file"
        variant="surface"
        padding="md"
        :class="e.hidden ? 'opacity-60' : ''"
      >
        <div class="autostart-card">
          <div class="autostart-card__lead" :class="{ 'autostart-card__lead--on': !e.hidden }">
            <v-icon size="22">
              {{ e.hidden ? 'mdi-weather-night' : 'mdi-rocket-launch' }}
            </v-icon>
          </div>
          <div class="autostart-card__main min-width-0">
            <div class="autostart-card__head">
              <KitTruncated class="autostart-card__name" :text="e.name">{{ e.name }}</KitTruncated>
              <KitChip
                :text="
                  e.hidden
                    ? translate(uiLang, 'autostart.disabled')
                    : translate(uiLang, 'autostart.enabled')
                "
                :tone="e.hidden ? 'neutral' : 'success'"
              />
            </div>
            <KitTruncated class="autostart-card__exec" :text="e.exec">{{ e.exec }}</KitTruncated>
            <KitCaption>{{ e.file }}</KitCaption>
          </div>
          <KitSwitch
            :model-value="!e.hidden"
            :disabled="toggling === e.file"
            :aria-label="e.name"
            @update:model-value="toggle(e)"
          />
        </div>
      </KitCard>
    </KitGrid>

    <KitEmpty
      v-if="!loading && entries.length === 0"
      icon="mdi-rocket-launch-outline"
      :title="translate(uiLang, 'autostart.empty')"
      :text="translate(uiLang, 'autostart.emptyText')"
    />
  </KitPage>
</template>

<style scoped>
.autostart-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.autostart-card {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.autostart-card__lead {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
}
.autostart-card__lead--on {
  background: rgba(var(--v-theme-success), 0.14);
  color: rgb(var(--v-theme-success));
}
.autostart-card__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1 1 auto;
}
.autostart-card__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.autostart-card__name {
  font-size: var(--kit-text-body);
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}
.autostart-card__exec {
  font-size: var(--kit-text-caption);
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
}
.opacity-60 {
  opacity: 0.6;
}
.min-width-0 {
  min-width: 0;
}
</style>
