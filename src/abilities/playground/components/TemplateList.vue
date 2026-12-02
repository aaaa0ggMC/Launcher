<script setup lang="ts">
import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import type { RequestTemplate } from '../types'
import { translate } from '@ui/i18n'
import { inline } from '../markdown'
import { KitButton, KitCaption, KitChip, KitListItem, KitTitle } from '@ui/kit'

const props = defineProps<{
  templates: RequestTemplate[]
  activeId: string | null
}>()

const emit = defineEmits<{
  select: [id: string]
  new: []
}>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

/** Export all templates as a compact markdown list. */
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'pg.mdTemplateList')]
  if (props.templates.length === 0) {
    lines.push(`- ${t('pg.noTemplates')}`)
    return lines.join('\n')
  }
  for (const tpl of props.templates) {
    const mark = tpl.id === props.activeId ? ' *(active)*' : ''
    lines.push(
      `- **${tpl.name || t('pg.untitled')}**${mark} — \`${tpl.method}\` ${inline(tpl.urlTemplate)}`
    )
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <div class="pg-templatelist d-flex flex-column" style="height: 100%">
    <div class="d-flex align-center justify-space-between mb-2">
      <KitTitle level="sub">Provider Playground</KitTitle>
      <KitButton size="sm" variant="primary" icon="mdi-plus" @click="emit('new')">
        {{ t('pg.new') }}
      </KitButton>
    </div>

    <div class="pg-tl-items flex-grow-1" style="min-height: 0; overflow-y: auto">
      <div v-if="templates.length" class="d-flex flex-column ga-1 pa-1">
        <KitListItem
          v-for="tpl in templates"
          :key="tpl.id"
          interactive
          :active="tpl.id === activeId"
          :title="tpl.name || t('pg.untitled')"
          :subtitle="tpl.urlTemplate"
          @click="emit('select', tpl.id)"
        >
          <template #badges>
            <KitChip size="inline" tone="primary">{{ tpl.method }}</KitChip>
          </template>
        </KitListItem>
      </div>
      <KitCaption v-else class="pa-3">{{ t('pg.noTemplates') }}</KitCaption>
    </div>
  </div>
</template>

<style scoped>
.pg-method-chip {
  padding-block: 2px;
  min-height: 18px;
  font-size: 0.65rem;
}
.pg-method-chip {
  padding-block: 4px;
  min-height: 22px;
}
</style>
