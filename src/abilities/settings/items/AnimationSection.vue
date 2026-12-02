<script setup lang="ts">
defineOptions({ name: 'cockpit-settings-animations' })

import { computed, inject, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { PAGE_TRANSITIONS, type PageTransitionKey } from '@ui/animations'
import { KitCaption, KitSection, KitSegmented, KitSelect, KitSettingRow, KitSwitch } from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

/** Theme-switch reveal origin: top-left corner or the mouse position. */
const THEME_TRANSITIONS = ['corner', 'cursor'] as const
type ThemeTransition = (typeof THEME_TRANSITIONS)[number]

function isThemeTransition(v: string | null | undefined): v is ThemeTransition {
  return !!v && (THEME_TRANSITIONS as readonly string[]).includes(v)
}

const modernMotion = ref(true)
const enabled = ref(true)
const pageTransition = ref<PageTransitionKey>('fade')
const themeTransition = ref<ThemeTransition>('corner')

function isKnown(v: string | null | undefined): v is PageTransitionKey {
  return !!v && PAGE_TRANSITIONS.some((t) => t.key === v)
}

const transitionItems = computed(() =>
  PAGE_TRANSITIONS.map((t) => ({
    title: translate(uiLang.value, t.labelKey, t.key),
    value: t.key
  }))
)

const themeTransitionOptions = computed(() => [
  { label: translate(uiLang.value, 'animation.themeCorner'), value: 'corner' },
  { label: translate(uiLang.value, 'animation.themeCursor'), value: 'cursor' }
])

onMounted(async () => {
  const cfg = await window.cockpit.getConfig()
  const a =
    (cfg?.animations as
      | {
          enabled?: boolean
          pageTransition?: string
          modernMotion?: boolean
          themeTransition?: string
        }
      | undefined) ?? {}
  modernMotion.value = a.modernMotion !== false
  enabled.value = a.enabled !== false
  pageTransition.value = isKnown(a.pageTransition) ? a.pageTransition : 'fade'
  themeTransition.value = isThemeTransition(a.themeTransition) ? a.themeTransition : 'corner'
})

async function save(patch: {
  modernMotion?: boolean
  enabled?: boolean
  pageTransition?: PageTransitionKey
  themeTransition?: ThemeTransition
}): Promise<void> {
  const next = {
    modernMotion: patch.modernMotion ?? modernMotion.value,
    enabled: patch.enabled ?? enabled.value,
    pageTransition: patch.pageTransition ?? pageTransition.value,
    themeTransition: patch.themeTransition ?? themeTransition.value
  }
  modernMotion.value = next.modernMotion
  enabled.value = next.enabled
  pageTransition.value = next.pageTransition
  themeTransition.value = next.themeTransition
  await window.cockpit.setConfig({ animations: next })
}

async function setModernMotion(v: boolean | null): Promise<void> {
  await save({ modernMotion: !!v })
}

async function setEnabled(v: boolean | null): Promise<void> {
  await save({ enabled: !!v })
}

async function setStyle(v: unknown): Promise<void> {
  const str = typeof v === 'string' ? v : null
  await save({ pageTransition: isKnown(str) ? str : 'fade' })
}

async function setThemeTransition(v: string | number): Promise<void> {
  const str = String(v)
  await save({ themeTransition: isThemeTransition(str) ? str : 'corner' })
}

/** Deep export: animation switches + transition style. */
defineExpose({
  toMarkdown: (): string => {
    const on = translate(uiLang.value, 'settings.on', '开')
    const off = translate(uiLang.value, 'settings.off', '关')
    const style = PAGE_TRANSITIONS.find((x) => x.key === pageTransition.value)
    return [
      `${translate(uiLang.value, 'animation.modernMotion')}: ${modernMotion.value ? on : off}`,
      `${translate(uiLang.value, 'animation.enabled')}: ${enabled.value ? on : off}`,
      `${translate(uiLang.value, 'animation.style')}: ${
        style ? translate(uiLang.value, style.labelKey, style.key) : pageTransition.value
      }`
    ].join('\n')
  }
})
</script>

<template>
  <KitSection
    variant="card"
    :title="translate(uiLang, 'animation.title')"
    icon="mdi-motion-play-outline"
  >
    <KitSettingRow :label="translate(uiLang, 'animation.modernMotion')">
      <KitSwitch
        :model-value="modernMotion"
        :aria-label="translate(uiLang, 'animation.modernMotion')"
        @update:model-value="setModernMotion"
      />
    </KitSettingRow>
    <KitCaption>{{ translate(uiLang, 'animation.modernMotionCaption') }}</KitCaption>

    <KitSettingRow :label="translate(uiLang, 'animation.enabled')">
      <KitSwitch
        :model-value="enabled"
        :disabled="!modernMotion"
        :aria-label="translate(uiLang, 'animation.enabled')"
        @update:model-value="setEnabled"
      />
    </KitSettingRow>

    <KitSettingRow :label="translate(uiLang, 'animation.style')">
      <KitSelect
        :model-value="pageTransition"
        :items="transitionItems"
        :disabled="!enabled || !modernMotion"
        :aria-label="translate(uiLang, 'animation.style')"
        @update:model-value="setStyle"
      />
    </KitSettingRow>
    <KitCaption>{{ translate(uiLang, 'animation.caption') }}</KitCaption>

    <KitSettingRow :label="translate(uiLang, 'animation.themeTransition')">
      <KitSegmented
        :model-value="themeTransition"
        :options="themeTransitionOptions"
        size="sm"
        :disabled="!modernMotion"
        @update:model-value="setThemeTransition"
      />
    </KitSettingRow>
    <KitCaption>{{ translate(uiLang, 'animation.themeTransitionCaption') }}</KitCaption>
  </KitSection>
</template>
