<script setup lang="ts">
import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import type { GlobalVar } from '../types'
import { translate } from '@ui/i18n'
import { inline } from '../markdown'
import { KitButton, KitCaption, KitChip, KitTextField, KitTitle } from '@ui/kit'

const props = defineProps<{ vars: GlobalVar[] }>()
const emit = defineEmits<{ change: [vars: GlobalVar[]] }>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

const collapsed = ref(true)

function add(): void {
  emit('change', [...props.vars, { key: '', value: '', secret: false }])
}
function update(i: number, patch: Partial<GlobalVar>): void {
  emit(
    'change',
    props.vars.map((v, j) => (j === i ? { ...v, ...patch } : v))
  )
}
function remove(i: number): void {
  emit(
    'change',
    props.vars.filter((_, j) => j !== i)
  )
}

/** Export globals as markdown — secret (password) vars are masked, never dumped. */
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'pg.mdGlobals')]
  const vars = props.vars.filter((v) => v.key.trim())
  if (vars.length === 0) {
    lines.push(`- ${t('pg.noGlobals')}`)
    return lines.join('\n')
  }
  for (const v of vars) {
    if (v.secret) {
      lines.push(`- \`${inline(v.key)}\` = \`••••••\` ${t('pg.mdHidden')}`)
    } else {
      lines.push(`- \`${inline(v.key)}\` = \`${inline(v.value)}\``)
    }
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <div class="pg-globals mb-3">
    <div class="d-flex align-center ga-2 pa-2 pg-global-header" @click="collapsed = !collapsed">
      <v-icon>{{ collapsed ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
      <KitTitle level="sub">{{ t('pg.globalVars') }}</KitTitle>
      <KitChip size="inline">{{ vars.length }}</KitChip>
      <div class="flex-grow-1" />
      <KitButton size="sm" variant="ghost" icon="mdi-plus" @click.stop="add">
        {{ t('pg.addGlobalVar') }}
      </KitButton>
    </div>

    <div v-if="!collapsed" class="pa-3">
      <KitCaption class="mb-2">{{ t('pg.globalHint') }}</KitCaption>
      <KitCaption v-if="vars.length === 0" class="mb-2">
        {{ t('pg.noGlobals') }}
      </KitCaption>
      <div v-for="(v, i) in vars" :key="i" class="d-flex align-center ga-2 mb-1">
        <KitTextField
          :model-value="v.key"
          size="sm"
          :placeholder="t('pg.namePlaceholder')"
          class="pg-gv-key font-mono"
          spellcheck="false"
          @update:model-value="update(i, { key: $event })"
        />
        <KitTextField
          :model-value="v.value"
          :type="v.secret ? 'password' : 'text'"
          size="sm"
          :placeholder="t('pg.valuePlaceholder')"
          class="flex-grow-1 font-mono"
          spellcheck="false"
          @update:model-value="update(i, { value: $event })"
        />
        <KitButton
          icon-only
          size="sm"
          variant="ghost"
          :icon="v.secret ? 'mdi-eye' : 'mdi-eye-off'"
          :title="v.secret ? t('pg.show') : t('pg.hide')"
          @click="update(i, { secret: !v.secret })"
        />
        <KitButton icon-only size="sm" variant="danger" icon="mdi-close" @click="remove(i)" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.pg-global-header {
  cursor: pointer;
  user-select: none;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.16);
  border-radius: 8px;
}
.pg-global-header:hover {
  background: rgba(var(--v-theme-surface-bright), 0.08);
}
/* count chip needs breathing room */
.pg-global-header .v-chip {
  padding-block: 4px;
  min-height: 24px;
}
.pg-gv-key {
  max-width: 180px;
}
.font-mono :deep(input) {
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 0.8rem;
}
</style>
