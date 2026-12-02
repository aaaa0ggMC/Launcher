<script setup lang="ts">
defineOptions({ name: 'cockpit-settings-language' })

import { computed, inject, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { availableLanguages, translate } from '@ui/i18n'
import { KitCaption, KitSection, KitSegmented } from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

const selected = ref('zh')

const langOptions = computed(() =>
  availableLanguages.map((l) => ({ label: l.label, value: l.code }))
)

onMounted(async () => {
  const cfg = await window.cockpit.getConfig()
  selected.value = (cfg?.language as string) ?? 'zh'
})

async function setLang(code: string | number): Promise<void> {
  const v = String(code || 'zh')
  selected.value = v
  await window.cockpit.setConfig({ language: v })
}

/** Deep export: current interface language. */
defineExpose({
  toMarkdown: (): string => {
    const lang = availableLanguages.find((l) => l.code === selected.value)
    return `${translate(uiLang.value, 'label.语言', 'Language')}: ${lang?.label ?? selected.value}`
  }
})
</script>

<template>
  <KitSection
    variant="card"
    :title="translate(uiLang, 'settings.languageTitle')"
    icon="mdi-translate"
  >
    <KitSegmented :model-value="selected" :options="langOptions" @update:model-value="setLang" />
    <KitCaption>{{ translate(uiLang, 'settings.languageCaption') }}</KitCaption>
  </KitSection>
</template>
