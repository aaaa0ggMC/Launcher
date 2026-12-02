<script setup lang="ts">
/**
 * KitHint —— 语义提示行（ok / warn / error / info / plain）。
 */
import { computed, inject, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '../../i18n'

const props = withDefaults(defineProps<{ tone?: 'ok' | 'warn' | 'error' | 'info' | 'plain' }>(), {
  tone: 'plain'
})

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

const ICON_MAP: Record<string, string> = {
  ok: 'mdi-check-circle-outline',
  warn: 'mdi-alert-outline',
  error: 'mdi-close-circle-outline',
  info: 'mdi-information-outline',
  plain: ''
}

const icon = computed(() => ICON_MAP[props.tone] ?? '')
const cls = computed(() => `kit-hint--${props.tone}`)
const aria = computed(() => {
  if (props.tone === 'ok') return translate(uiLang.value, 'kit.hint.ok', '推荐')
  if (props.tone === 'warn') return translate(uiLang.value, 'kit.hint.warn', '注意')
  if (props.tone === 'error') return translate(uiLang.value, 'kit.hint.error', '错误')
  if (props.tone === 'info') return translate(uiLang.value, 'kit.hint.info', '提示')
  return ''
})
</script>

<template>
  <div
    class="kit-hint"
    :class="cls"
    :role="aria ? 'note' : undefined"
    :aria-label="aria || undefined"
  >
    <v-icon v-if="icon" class="kit-hint__icon" :icon="icon" :size="15" />
    <span><slot /></span>
  </div>
</template>
