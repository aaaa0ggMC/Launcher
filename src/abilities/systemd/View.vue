<script setup lang="ts">
defineOptions({ name: 'cockpit-systemd' })

import { computed, inject, onMounted, ref, shallowRef } from 'vue'
import type { Ref } from 'vue'
import type { SystemdUnit } from './types'
import { translate } from '@ui/i18n'
import { filterByQuery, fields } from '@ui/composables/search'
import LoadingBar from '@ui/components/LoadingBar.vue'
import {
  KitButton,
  KitCard,
  KitCheckbox,
  KitChip,
  KitEmpty,
  KitListItem,
  KitPage,
  KitTextField,
  KitToolbar
} from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

const units = shallowRef<SystemdUnit[]>([])
const loading = ref(false)
const busy = ref<string | null>(null)
const error = ref('')
const filter = ref('')
const showAll = ref(false)

async function load(): Promise<void> {
  loading.value = true
  try {
    units.value = await window.cockpit.listSystemd()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

const filtered = computed(() => {
  let list = units.value
  if (!showAll.value) list = list.filter((u) => u.active === 'active')
  if (!filter.value.trim()) return list
  return filterByQuery(list, filter.value, (u) => fields(u.name, '', u.description))
})

async function act(u: SystemdUnit, action: 'start' | 'stop' | 'restart'): Promise<void> {
  busy.value = `${u.name}:${action}`
  try {
    units.value = await window.cockpit.systemdAction(u.name, action)
  } finally {
    busy.value = null
  }
}

function toneFor(u: SystemdUnit): 'success' | 'error' | 'neutral' {
  if (u.active === 'active') return 'success'
  if (u.active === 'failed') return 'error'
  return 'neutral'
}

onMounted(load)

/** Export the (filtered) systemd unit list as markdown. */
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'systemd.mdHeading')]
  if (filtered.value.length === 0) {
    lines.push(`- ${translate(uiLang.value, 'systemd.empty')}`)
    return lines.join('\n')
  }
  for (const u of filtered.value) {
    lines.push(
      `- **\`${u.name}\`** — \`${u.active} / ${u.sub}\`${u.description ? ` — ${u.description}` : ''}`
    )
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <KitPage mode="document" class="systemd-page">
    <KitToolbar
      :title="translate(uiLang, 'systemd.heading')"
      :subtitle="translate(uiLang, 'systemd.subtitle')"
      icon="mdi-cog-sync-outline"
    >
      <template #actions>
        <KitButton variant="tonal" icon="mdi-refresh" :loading="loading" @click="load">
          {{ translate(uiLang, 'systemd.refresh') }}
        </KitButton>
      </template>
    </KitToolbar>

    <div class="systemd-filters">
      <div class="systemd-search">
        <KitTextField
          v-model="filter"
          prefix-icon="mdi-magnify"
          :placeholder="translate(uiLang, 'systemd.search')"
          clearable
          @clear="filter = ''"
        />
      </div>
      <KitCheckbox v-model="showAll" :label="translate(uiLang, 'systemd.showAll')" />
    </div>

    <LoadingBar :loading="loading" :error="error" />

    <KitCard v-if="filtered.length" variant="surface" padding="sm">
      <div class="systemd-list" role="list">
        <KitListItem
          v-for="u in filtered"
          :key="u.name"
          :title="u.name"
          :subtitle="u.description"
          :icon="
            u.active === 'active'
              ? 'mdi-play-circle'
              : u.active === 'failed'
                ? 'mdi-alert-circle'
                : 'mdi-stop-circle'
          "
          :icon-tone="toneFor(u)"
        >
          <template #badges>
            <KitChip :text="`${u.active} / ${u.sub}`" :tone="toneFor(u)" />
          </template>
          <template #actions>
            <KitButton
              size="sm"
              icon="mdi-restart"
              icon-only
              variant="secondary"
              :loading="busy === `${u.name}:restart`"
              :disabled="u.active !== 'active'"
              :title="translate(uiLang, 'systemd.restart')"
              :aria-label="translate(uiLang, 'systemd.restart')"
              @click="act(u, 'restart')"
            />
            <KitButton
              v-if="u.active === 'active'"
              size="sm"
              icon="mdi-stop"
              icon-only
              variant="danger"
              :loading="busy === `${u.name}:stop`"
              :title="translate(uiLang, 'systemd.stop')"
              :aria-label="translate(uiLang, 'systemd.stop')"
              @click="act(u, 'stop')"
            />
            <KitButton
              v-else
              size="sm"
              icon="mdi-play"
              icon-only
              variant="tonal"
              :loading="busy === `${u.name}:start`"
              :title="translate(uiLang, 'systemd.start')"
              :aria-label="translate(uiLang, 'systemd.start')"
              @click="act(u, 'start')"
            />
          </template>
        </KitListItem>
      </div>
    </KitCard>

    <KitEmpty
      v-if="!loading && filtered.length === 0"
      icon="mdi-server-off"
      :title="translate(uiLang, 'systemd.empty')"
    />
  </KitPage>
</template>

<style scoped>
.systemd-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.systemd-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 16px;
}
.systemd-search {
  flex: 1 1 240px;
  max-width: 380px;
  min-width: 0;
}
.systemd-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
</style>
