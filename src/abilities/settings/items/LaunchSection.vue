<script setup lang="ts">
defineOptions({ name: 'cockpit-settings-launch' })

import { inject, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitSection, KitSettingRow, KitSwitch } from '@ui/kit'

const config = inject<{ value: Record<string, unknown> }>('cockpit:config', { value: {} })
const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const confirmBeforeLaunch = ref(false)

onMounted(async () => {
  const cfg = await window.cockpit.getConfig()
  confirmBeforeLaunch.value = !!(cfg?.runtime as Record<string, unknown> | undefined)
    ?.confirmBeforeLaunch
})

async function setConfirm(v: boolean): Promise<void> {
  const val = !!v
  confirmBeforeLaunch.value = val
  await window.cockpit.setConfig({
    runtime: {
      ...(config.value.runtime as Record<string, unknown> | undefined),
      confirmBeforeLaunch: val
    }
  })
}

/** Deep export: confirm-before-launch state. */
defineExpose({
  toMarkdown: (): string =>
    `${translate(uiLang.value, 'launch.title')}: ${
      confirmBeforeLaunch.value
        ? translate(uiLang.value, 'settings.on', '开')
        : translate(uiLang.value, 'settings.off', '关')
    }`
})
</script>

<template>
  <KitSection
    variant="card"
    :title="translate(uiLang, 'launch.title')"
    icon="mdi-rocket-launch-outline"
  >
    <KitSettingRow :label="translate(uiLang, 'launch.switch')">
      <KitSwitch
        :model-value="confirmBeforeLaunch"
        :aria-label="translate(uiLang, 'launch.switch')"
        @update:model-value="setConfirm"
      />
    </KitSettingRow>
  </KitSection>
</template>
