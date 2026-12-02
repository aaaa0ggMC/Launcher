<script setup lang="ts">
import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import type { ParsedVar, SendHistoryEntry, VarConstraint } from '../types'
import { translate, translateTemplate } from '@ui/i18n'
import { inline } from '../markdown'
import {
  KitButton,
  KitCaption,
  KitCard,
  KitCheckbox,
  KitListItem,
  KitProse,
  KitSelect,
  KitSlider,
  KitTextarea,
  KitTextField,
  KitTitle
} from '@ui/kit'

const props = defineProps<{
  vars: ParsedVar[]
  values: Record<string, string>
  loading: boolean
  history: SendHistoryEntry[]
}>()

const emit = defineEmits<{
  change: [name: string, value: string]
  send: []
  fill: [values: Record<string, string>]
  clearHistory: []
}>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const te = (key: string, vars: Record<string, string>, fallback?: string): string =>
  translateTemplate(uiLang.value, key, vars, fallback)

const showHistory = ref(false)

function hintText(c: VarConstraint, type: string): string {
  switch (c.kind) {
    case 'range':
      return `(${c.min} – ${c.max})`
    case 'min':
      return `(min ${c.val})`
    case 'max':
      return `(max ${c.val})`
    case 'options':
      return type === 'select' ? '' : `(${c.values.join(', ')})`
  }
}

function trunc(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + '…' : s
}

/** Export the currently filled form values + send history as markdown. */
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'pg.mdFormVars')]
  const filled = props.vars.filter(
    (v) => props.values[v.name] !== undefined && props.values[v.name] !== ''
  )
  if (filled.length === 0) {
    lines.push(`- ${t('pg.mdEmpty')}`)
  } else {
    for (const v of filled)
      lines.push(`- \`${inline(v.name)}\` = \`${inline(props.values[v.name])}\``)
  }
  if (props.history.length) {
    lines.push('', translate(uiLang.value, 'pg.mdHistory'))
    for (const h of props.history.slice(0, 20)) {
      const time = new Date(h.timestamp).toLocaleString(uiLang.value)
      const dur = h.error ? 'Error' : h.duration !== null ? `${h.duration}ms` : '?'
      lines.push(`- ${time} · ${dur}`)
    }
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <div class="pg-form">
    <div class="d-flex align-center justify-space-between mb-2 ga-2 flex-wrap">
      <KitTitle level="sub">
        {{ vars.length > 0 ? t('pg.fillVars') : t('pg.send') }}
      </KitTitle>
      <div v-if="history.length" class="d-flex align-center ga-2">
        <KitButton size="sm" variant="ghost" @click="showHistory = !showHistory">
          {{ te('pg.history', { n: String(history.length) }) }} {{ showHistory ? '▲' : '▼' }}
        </KitButton>
        <KitButton size="sm" variant="danger" @click="emit('clearHistory')">
          {{ t('pg.clearHistory') }}
        </KitButton>
      </div>
    </div>

    <KitCard
      v-if="showHistory && history.length"
      variant="subtle"
      padding="sm"
      class="pg-history mb-3"
    >
      <div class="d-flex flex-column ga-1">
        <KitListItem
          v-for="h in history.slice(0, 20)"
          :key="h.id"
          interactive
          :title="`${new Date(h.timestamp).toLocaleString()} · ${h.error ? 'Error' : h.duration !== null ? `${h.duration}ms` : '?'}`"
          :subtitle="
            Object.entries(h.values)
              .map(([k, v]) => `${k}=${trunc(v, 20)}`)
              .join(', ')
          "
          @click="emit('fill', h.values)"
        />
      </div>
    </KitCard>

    <div v-if="vars.length" class="pg-fields d-flex flex-column ga-3">
      <div v-for="v in vars" :key="v.name" class="pg-field">
        <div class="d-flex align-center ga-1 mb-1">
          <KitProse class="font-weight-medium">{{ v.name }}</KitProse>
          <KitCaption v-if="v.constraint">
            {{ hintText(v.constraint, v.type) }}
          </KitCaption>
        </div>

        <KitCheckbox
          v-if="v.type === 'bool'"
          :model-value="values[v.name] === 'true'"
          @update:model-value="emit('change', v.name, $event ? 'true' : 'false')"
        />

        <KitSelect
          v-else-if="v.type === 'select' || v.constraint?.kind === 'options'"
          size="sm"
          :model-value="values[v.name] ?? ''"
          :items="v.constraint?.kind === 'options' ? v.constraint.values : []"
          :placeholder="t('pg.selectPlaceholder')"
          @update:model-value="emit('change', v.name, String($event ?? ''))"
        />
        <KitTextarea
          v-else-if="v.type === 'textarea'"
          :model-value="values[v.name] ?? ''"
          :rows="3"
          :placeholder="te('pg.inputPlaceholder', { name: v.name })"
          @update:model-value="emit('change', v.name, $event)"
        />

        <template v-else-if="v.type === 'number' && v.constraint?.kind === 'range'">
          <div class="pg-slider">
            <div class="pg-slider__head">
              <KitCaption class="font-family-mono">
                {{ values[v.name] === '' ? v.constraint.min : values[v.name] }}
              </KitCaption>
            </div>
            <KitSlider
              size="sm"
              :model-value="Number(values[v.name]) || v.constraint.min"
              :min="v.constraint.min"
              :max="v.constraint.max"
              :step="v.constraint.max - v.constraint.min <= 2 ? 0.1 : 1"
              @update:model-value="emit('change', v.name, String($event))"
            />
            <div class="pg-slider__foot">
              <KitCaption>{{ v.constraint.min }}</KitCaption>
              <KitTextField
                size="sm"
                numeric
                :model-value="values[v.name] === '' ? String(v.constraint.min) : values[v.name]"
                type="number"
                :min="v.constraint.min"
                :max="v.constraint.max"
                class="pg-slider__num"
                @update:model-value="emit('change', v.name, $event)"
              />
              <KitCaption>{{ v.constraint.max }}</KitCaption>
            </div>
          </div>
        </template>

        <KitTextField
          v-else
          size="sm"
          :model-value="values[v.name] ?? ''"
          :type="v.type === 'number' ? 'number' : 'text'"
          :numeric="v.type === 'number'"
          :placeholder="te('pg.inputPlaceholder', { name: v.name })"
          @update:model-value="emit('change', v.name, $event)"
        />
      </div>
    </div>

    <KitButton
      variant="primary"
      block
      class="mt-3"
      icon="mdi-send"
      :loading="loading"
      @click="emit('send')"
    >
      {{ loading ? t('pg.sending') : t('pg.send') }}
    </KitButton>
  </div>
</template>

<style scoped>
.pg-history {
  max-height: 240px;
  overflow-y: auto;
}

.pg-slider__head {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 2px;
}
/* slider footer: min/max captions flank a compact numeric input */
.pg-slider__foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}
.pg-slider__num {
  max-width: 96px;
  flex: 1;
}
</style>
