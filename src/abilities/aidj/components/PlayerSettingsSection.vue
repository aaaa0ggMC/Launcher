<script setup lang="ts">
import { ref, watch, onMounted, inject } from 'vue'
import type { Ref } from 'vue'
import { translate } from '../../../main/ui/i18n'
import {
  KitButton,
  KitCaption,
  KitDivider,
  KitGrid,
  KitHint,
  KitSection,
  KitSelect,
  KitSlider,
  KitSwitch,
  KitTextField,
  KitTitle
} from '@ui/kit'

defineOptions({ name: 'cockpit-aidj-player-settings' })

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

// -- player preferences (lives under `preferences.*` in the aidj config file) --
const crossfadeEnabled = ref(false)
const crossfadeSeconds = ref(2.5)
const eqPreset = ref('flat')
const eqGainRange = ref(20)
const playbackRate = ref(1.0)
const defaultVolume = ref(80)
const spectrumEnabled = ref(false)
const webRemotePort = ref(17320)

const eqItems = ref<{ title: string; value: string }[]>([])
const rateItems = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((r) => ({
  title: `${r}x`,
  value: r
}))

let loaded = false
/** One debounce timer PER preference: a shared timer let a quick second change
 *  (e.g. rate right after crossfade) cancel the first one's save. */
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()

onMounted(async () => {
  const r = (await window.cockpit.command('aidj.get-config').catch(() => null)) as Record<
    string,
    unknown
  > | null
  if (r?.ok && r.config) {
    const prefs = (r.config as Record<string, unknown>).preferences as Record<string, unknown>
    const cf = (prefs.crossfade as { enabled?: boolean; seconds?: number } | undefined) ?? {}
    crossfadeEnabled.value = cf.enabled ?? false
    crossfadeSeconds.value = cf.seconds ?? 2.5
    eqPreset.value = (prefs.eq_preset as string) || 'flat'
    eqGainRange.value = (prefs.eq_gain_range as number) ?? 20
    playbackRate.value = (prefs.playback_rate as number) ?? 1.0
    defaultVolume.value = Math.round(((prefs.default_volume as number) ?? 0.8) * 100)
    spectrumEnabled.value = (prefs.spectrum_enabled as boolean) ?? false
    webRemotePort.value = (prefs.web_remote_port as number) ?? 17320
  }
  // EQ profiles come from eq.jsonl (the config only stores the active id).
  const eq = (await window.cockpit.command('aidj.eq-list').catch(() => null)) as Record<
    string,
    unknown
  > | null
  if (eq?.ok && Array.isArray(eq.profiles)) {
    eqItems.value = (eq.profiles as { id: string; name: string; builtin?: boolean }[]).map((p) => ({
      title: p.builtin ? t(`aidj.player.eq_${p.id}`, p.name) : p.name,
      value: p.id
    }))
    if (typeof eq.activeId === 'string') eqPreset.value = eq.activeId
  }
  loaded = true
})

/** Persist a preference then push it live into the running engine (best-effort). */
function apply(path: string, value: unknown, live?: () => Promise<unknown>): void {
  if (!loaded) return
  const pending = saveTimers.get(path)
  if (pending) clearTimeout(pending)
  saveTimers.set(
    path,
    setTimeout(async () => {
      saveTimers.delete(path)
      try {
        await window.cockpit.command('aidj.update-config', { path, value })
        await window.cockpit.command('aidj.save-config')
      } catch {
        /* keep last saved state */
      }
      if (live) await live().catch(() => {})
    }, 300)
  )
}

watch(crossfadeEnabled, (v) =>
  apply('preferences.crossfade', { enabled: v, seconds: crossfadeSeconds.value }, () =>
    window.cockpit.command('aidj.player-crossfade', { enabled: v })
  )
)
watch(crossfadeSeconds, (v) =>
  apply('preferences.crossfade', { enabled: crossfadeEnabled.value, seconds: v }, () =>
    window.cockpit.command('aidj.player-crossfade', { enabled: crossfadeEnabled.value, seconds: v })
  )
)
watch(eqPreset, (v) => {
  if (!eqItems.value.some((i) => i.value === v)) return
  // The active profile id is already persisted via eq-active; push it live.
  window.cockpit.command('aidj.eq-active', { id: v }).catch(() => {})
})
watch(eqGainRange, (v) => {
  const n = Math.round(Number(v))
  if (Number.isFinite(n) && n >= 12 && n <= 60) {
    window.cockpit.command('aidj.eq-range', { set: n }).catch(() => {})
  }
})
/** Reset builtin EQ presets to factory defaults (user presets kept). */
async function resetEqPresets(): Promise<void> {
  await window.cockpit.command('aidj.eq-reset').catch(() => {})
}
watch(playbackRate, (v) =>
  apply('preferences.playback_rate', v, () =>
    window.cockpit.command('aidj.player-rate', { set: v })
  )
)
watch(defaultVolume, (v) => {
  const vol = Math.max(0, Math.min(100, v)) / 100
  apply('preferences.default_volume', vol, () =>
    window.cockpit.command('aidj.volume', { set: vol })
  )
})
watch(spectrumEnabled, (v) => apply('preferences.spectrum_enabled', v))
watch(webRemotePort, (v) => {
  const n = Math.floor(Number(v))
  if (Number.isFinite(n) && n >= 0 && n <= 65535) apply('preferences.web_remote_port', n)
})

function resetAll(): void {
  crossfadeEnabled.value = false
  crossfadeSeconds.value = 2.5
  eqPreset.value = 'flat'
  playbackRate.value = 1.0
  defaultVolume.value = 80
  spectrumEnabled.value = false
  webRemotePort.value = 17320
}

/** Deep export: current built-in player preferences. */
defineExpose({
  toMarkdown: (): string => {
    const eqName = eqItems.value.find((i) => i.value === eqPreset.value)?.title ?? eqPreset.value
    return [
      `${t('aidj.player_settings.crossfade', '淡入淡出')}: ${
        crossfadeEnabled.value
          ? `${t('aidj.settings.on', '开')} (${crossfadeSeconds.value}s)`
          : t('aidj.settings.off', '关')
      }`,
      `${t('aidj.player_settings.eq_preset', '均衡器预设')}: ${eqName}`,
      `${t('aidj.player_settings.rate', '默认倍速')}: ${playbackRate.value}x`,
      `${t('aidj.player_settings.default_volume', '默认音量')}: ${Math.round(defaultVolume.value * 100)}%`,
      `${t('aidj.player_settings.spectrum', '频谱条默认显示')}: ${
        spectrumEnabled.value ? t('aidj.settings.on', '开') : t('aidj.settings.off', '关')
      }`,
      `${t('aidj.player_settings.web_remote_port', '局域网遥控端口')}: ${
        webRemotePort.value > 0 ? webRemotePort.value : t('aidj.settings.off', '关')
      }`
    ].join('\n')
  }
})
</script>

<template>
  <KitSection
    variant="card"
    :title="t('aidj.player_settings.title', '内置播放器')"
    icon="mdi-play-speed"
    class="card-fill"
  >
    <template #actions>
      <KitButton size="sm" variant="ghost" icon="mdi-backup-restore" @click="resetAll">
        {{ t('aidj.player_settings.reset', '恢复默认') }}
      </KitButton>
    </template>

    <div class="d-flex flex-column ga-4">
      <div>
        <KitTitle level="sub" class="mb-2">
          {{ t('aidj.player_settings.transitions', '曲间过渡') }}
        </KitTitle>
        <KitGrid :min-col="220" :gap="12">
          <div class="d-flex flex-column ga-1">
            <KitSwitch
              v-model="crossfadeEnabled"
              :label="t('aidj.player_settings.crossfade', '淡入淡出')"
            />
            <KitHint>{{
              t('aidj.player_settings.crossfade_hint', '切歌时淡出再淡入，情绪变化时更长')
            }}</KitHint>
          </div>
          <div class="d-flex flex-column ga-1">
            <div class="d-flex justify-space-between">
              <KitCaption>{{
                t('aidj.player_settings.crossfade_seconds', '淡入淡出时长')
              }}</KitCaption>
              <KitCaption class="font-mono">{{ crossfadeSeconds }}s</KitCaption>
            </div>
            <KitSlider
              v-model="crossfadeSeconds"
              :min="0.5"
              :max="8"
              :step="0.5"
              :disabled="!crossfadeEnabled"
              thumb-label
            />
          </div>
        </KitGrid>
      </div>

      <KitDivider />

      <div>
        <KitTitle level="sub" class="mb-2">{{
          t('aidj.player_settings.audio', '音频处理')
        }}</KitTitle>
        <KitGrid :min-col="220" :gap="12">
          <KitSelect
            :model-value="eqPreset"
            size="sm"
            :items="eqItems"
            :label="t('aidj.player_settings.eq', '均衡器预设')"
            @update:model-value="eqPreset = String($event ?? 'flat')"
          />
          <div class="d-flex flex-column ga-1">
            <KitTextField
              :model-value="eqGainRange"
              size="sm"
              :label="t('aidj.player_settings.eq_range', 'EQ 最大范围 (±dB)')"
              type="number"
              numeric
              min="12"
              max="60"
              @update:model-value="eqGainRange = Number($event)"
            />
            <KitHint>{{ t('aidj.player_settings.eq_range_hint', '12–60，默认 20') }}</KitHint>
          </div>
          <div class="d-flex align-end">
            <KitButton
              size="sm"
              variant="secondary"
              icon="mdi-backup-restore"
              @click="resetEqPresets"
            >
              {{ t('aidj.player_settings.eq_reset_presets', '重置预设') }}
            </KitButton>
          </div>
          <KitSelect
            :model-value="playbackRate"
            size="sm"
            :items="rateItems"
            :label="t('aidj.player_settings.rate', '默认倍速')"
            @update:model-value="playbackRate = Number($event ?? 1)"
          />
          <div class="d-flex flex-column ga-1">
            <div class="d-flex justify-space-between">
              <KitCaption>{{ t('aidj.player_settings.default_volume', '默认音量') }}</KitCaption>
              <KitCaption class="font-mono">{{ defaultVolume }}%</KitCaption>
            </div>
            <KitSlider v-model="defaultVolume" :min="0" :max="100" :step="5" thumb-label />
          </div>
        </KitGrid>
      </div>

      <KitDivider />

      <div>
        <KitTitle level="sub" class="mb-2">
          {{ t('aidj.player_settings.display', '显示与遥控') }}
        </KitTitle>
        <KitGrid :min-col="220" :gap="12">
          <div class="d-flex align-center">
            <KitSwitch
              v-model="spectrumEnabled"
              :label="t('aidj.player_settings.spectrum', '频谱条默认显示')"
            />
          </div>
          <div class="d-flex flex-column ga-1">
            <KitTextField
              :model-value="webRemotePort"
              size="sm"
              :label="t('aidj.player_settings.web_remote_port', '局域网遥控端口')"
              type="number"
              numeric
              min="0"
              max="65535"
              @update:model-value="webRemotePort = Number($event)"
            />
            <KitHint>{{ t('aidj.player_settings.web_remote_port_hint', '0 = 禁用') }}</KitHint>
          </div>
        </KitGrid>
      </div>
    </div>
  </KitSection>
</template>
