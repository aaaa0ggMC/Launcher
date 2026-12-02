<script setup lang="ts">
defineOptions({ name: 'cockpit-settings-screenshot' })

import { inject, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitProse, KitSection, KitSettingRow, KitSwitch } from '@ui/kit'

const config = inject<{ value: Record<string, unknown> }>('cockpit:config', { value: {} })
const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const enabled = ref(false)

onMounted(async () => {
  const cfg = await window.cockpit.getConfig()
  enabled.value = !!(cfg?.screenshot as { enabled?: boolean } | undefined)?.enabled
})

async function setEnabled(v: boolean): Promise<void> {
  const val = !!v
  enabled.value = val
  await window.cockpit.setConfig({
    screenshot: {
      ...(config.value.screenshot as Record<string, unknown> | undefined),
      enabled: val
    }
  })
}

defineExpose({
  toMarkdown: (): string =>
    `${translate(uiLang.value, 'screenshot.title')}: ${
      enabled.value
        ? translate(uiLang.value, 'settings.on', '开')
        : translate(uiLang.value, 'settings.off', '关')
    }`
})
</script>

<template>
  <KitSection
    variant="card"
    :title="translate(uiLang, 'screenshot.title')"
    icon="mdi-camera-outline"
  >
    <KitSettingRow :label="translate(uiLang, 'screenshot.switch')">
      <KitSwitch
        :model-value="enabled"
        :aria-label="translate(uiLang, 'screenshot.switch')"
        @update:model-value="setEnabled"
      />
    </KitSettingRow>
    <KitProse>{{ translate(uiLang, 'screenshot.hint') }}</KitProse>
  </KitSection>
</template>
