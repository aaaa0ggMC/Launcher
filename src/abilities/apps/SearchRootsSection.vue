<script setup lang="ts">
defineOptions({ name: 'cockpit-apps-search-roots' })

import { ref, onMounted, inject } from 'vue'
import type { Ref } from 'vue'
import { translate, translateTemplate } from '@ui/i18n'
import { KitButton, KitCaption, KitSection, KitTextField } from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

const roots = ref<{ path: string; watch: boolean }[]>([])
const searching = ref('')

onMounted(async () => {
  const cfg = (await window.cockpit.appsConfig()) as {
    searchRoots: { path: string; watch: boolean }[]
  }
  roots.value = cfg.searchRoots
})

async function addRoot(): Promise<void> {
  if (!searching.value.trim()) return
  const list = (await window.cockpit.addRoot(searching.value.trim())) as {
    path: string
    watch: boolean
  }[]
  roots.value = list
  searching.value = ''
}

async function removeRoot(p: string): Promise<void> {
  const list = (await window.cockpit.removeRoot(p)) as { path: string; watch: boolean }[]
  roots.value = list
}

/** Move one root up (-1) / down (+1); search order follows this list. */
async function moveRoot(p: string, dir: -1 | 1): Promise<void> {
  const list = (await window.cockpit.moveRoot(p, dir)) as { path: string; watch: boolean }[]
  roots.value = list
}

/** Pick a directory via the native dialog and fill the input with it. */
async function pickDirectory(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: translate(uiLang.value, 'dialog.selectDir'),
    directory: true
  })
  if (!path) return
  searching.value = path
}

/** Deep export: current scan root directories. */
defineExpose({
  toMarkdown: (): string => {
    const title = translate(uiLang.value, 'apps.searchRoots', '搜索目录')
    if (!roots.value.length)
      return `${title}: ${translate(uiLang.value, 'apps.unconfigured', '未配置')}`
    return `${title}:\n  ${roots.value.map((r) => `- ${r.path}${r.watch ? ' (watch)' : ''}`).join('\n  ')}`
  }
})
</script>

<template>
  <KitSection
    variant="card"
    :title="translate(uiLang, 'apps.searchRoots')"
    icon="mdi-folder-search-outline"
    class="card-fill"
  >
    <div class="d-flex flex-column ga-3">
      <KitCaption>{{ translate(uiLang, 'apps.searchRootsDesc') }}</KitCaption>
      <div v-if="roots.length > 0" class="d-flex flex-column ga-2 rules-list">
        <div v-for="(r, i) in roots" :key="r.path" class="d-flex align-end ga-2 flex-wrap">
          <KitTextField
            :model-value="r.path"
            :label="translateTemplate(uiLang, 'apps.rootRow', { n: String(i + 1) })"
            size="sm"
            readonly
            class="flex-grow-1 rule-input"
          />
          <div class="d-flex ga-1">
            <KitButton
              icon-only
              size="sm"
              variant="secondary"
              icon="mdi-arrow-up"
              :disabled="i === 0"
              :title="translate(uiLang, 'apps.moveUp')"
              @click="moveRoot(r.path, -1)"
            />
            <KitButton
              icon-only
              size="sm"
              variant="secondary"
              icon="mdi-arrow-down"
              :disabled="i === roots.length - 1"
              :title="translate(uiLang, 'apps.moveDown')"
              @click="moveRoot(r.path, 1)"
            />
            <KitButton
              icon-only
              size="sm"
              variant="danger"
              icon="mdi-close"
              :title="translate(uiLang, 'apps.removeRoot')"
              @click="removeRoot(r.path)"
            />
          </div>
        </div>
      </div>
      <div v-else class="d-flex align-center ga-2 rules-empty">
        <KitCaption>{{ translate(uiLang, 'apps.unconfigured') }}</KitCaption>
      </div>
      <div class="d-flex align-center ga-2 flex-wrap">
        <KitTextField
          v-model="searching"
          size="sm"
          placeholder="/home/aaaa0ggmc/Apps"
          class="flex-grow-1 rule-input"
        >
          <template #append>
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-folder-open"
              :title="translate(uiLang, 'apps.selectDir')"
              @click="pickDirectory"
            />
          </template>
        </KitTextField>
        <KitButton variant="primary" size="sm" @click="addRoot">
          {{ translate(uiLang, 'apps.add') }}
        </KitButton>
      </div>
    </div>
  </KitSection>
</template>

<style scoped>
.rules-list {
  overflow-y: auto;
  padding: 10px 6px 8px 2px;
}
.rules-empty {
  min-height: 44px;
}
.rule-input {
  min-width: 160px;
}
</style>
