<script setup lang="ts">
defineOptions({ name: 'cockpit-settings-about' })

import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitCaption, KitChip, KitProse, KitSection } from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

/** Deep export: tech stack summary. */
defineExpose({
  toMarkdown: (): string =>
    `${translate(uiLang.value, 'about.title')}: Linux System Cockpit · Electron + Vue 3 + @ui/kit`
})
</script>

<template>
  <KitSection
    variant="card"
    :title="translate(uiLang, 'about.title')"
    icon="mdi-information-outline"
  >
    <KitProse>Linux System Cockpit</KitProse>
    <div class="about-chips">
      <KitChip text="Electron" tone="primary" />
      <KitChip text="Vue 3" tone="success" />
      <KitChip text="@ui/kit" tone="info" />
    </div>
    <KitCaption>{{ translate(uiLang, 'about.text') }}</KitCaption>
  </KitSection>
</template>

<style scoped>
.about-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
