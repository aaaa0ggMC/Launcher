<script setup lang="ts">
import { ref, watch, onMounted, inject } from 'vue'
import type { Ref } from 'vue'
import { DEFAULT_LYRICS_PAGE_CFG } from '../types'
import type { AidjLyricsPageConfig } from '../types'
import { translate } from '../../../main/ui/i18n'
import {
  KitButton,
  KitCaption,
  KitChip,
  KitDivider,
  KitGrid,
  KitHint,
  KitSection,
  KitSwitch,
  KitTextField,
  KitTitle
} from '@ui/kit'

defineOptions({ name: 'cockpit-aidj-lyrics-settings' })

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

const cfg = ref<AidjLyricsPageConfig>({ ...DEFAULT_LYRICS_PAGE_CFG })
const saving = ref(false)
let loaded = false

onMounted(async () => {
  const r = (await window.cockpit.command('aidj.lyrics-page-config').catch(() => null)) as {
    ok?: boolean
    config?: Partial<AidjLyricsPageConfig>
  } | null
  if (r?.ok && r.config) cfg.value = { ...DEFAULT_LYRICS_PAGE_CFG, ...r.config }
  loaded = true
})

let saveTimer: ReturnType<typeof setTimeout> | null = null
watch(
  cfg,
  (v) => {
    if (!loaded) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      saving.value = true
      try {
        // structured clone: strip Vue reactivity before crossing IPC
        await window.cockpit.command('aidj.lyrics-page-save', {
          config: JSON.parse(JSON.stringify(v))
        })
      } catch {
        /* keep last saved state */
      } finally {
        saving.value = false
      }
    }, 300)
  },
  { deep: true }
)

function resetAll(): void {
  cfg.value = { ...DEFAULT_LYRICS_PAGE_CFG }
}
</script>

<template>
  <KitSection variant="card" title="AIDJ Lyrics" icon="mdi-music-note-outline" class="card-fill">
    <template #actions>
      <KitChip v-if="saving" size="inline">{{
        t('aidj.lyrics_settings.saving', '保存中…')
      }}</KitChip>
      <KitButton size="sm" variant="ghost" icon="mdi-backup-restore" @click="resetAll">
        {{ t('aidj.lyrics_settings.reset', '恢复默认') }}
      </KitButton>
    </template>

    <div class="d-flex flex-column ga-4">
      <div>
        <KitTitle level="sub" class="mb-1">{{
          t('aidj.lyrics_settings.mode', '显示模式')
        }}</KitTitle>
        <KitCaption class="mb-3">
          {{
            t(
              'aidj.lyrics_settings.mode_hint',
              '颜色始终跟随应用主题，不可单独配置；这里只控制呈现方式与排版'
            )
          }}
        </KitCaption>
        <KitGrid :min-col="200" :gap="12">
          <div class="d-flex flex-column ga-1">
            <KitSwitch
              v-model="cfg.scroll_follow"
              :label="t('aidj.lyrics_settings.scroll_follow', '歌词滚动跟随')"
            />
            <KitHint>
              {{
                t(
                  'aidj.lyrics_settings.scroll_follow_hint',
                  '显示全部歌词并自动把当前行滚到居中；关闭则用固定窗口'
                )
              }}
            </KitHint>
          </div>
          <div class="d-flex flex-column ga-1">
            <KitSwitch
              v-model="cfg.karaoke"
              :label="t('aidj.lyrics_settings.karaoke', '卡拉OK 逐字高亮')"
            />
            <KitHint>{{
              t('aidj.lyrics_settings.karaoke_hint', '当前行按 LRC 内联时间戳逐字填充高亮')
            }}</KitHint>
          </div>
          <KitSwitch
            v-model="cfg.dim_candidates"
            :label="t('aidj.lyrics_settings.dim_candidates', '淡化非当前行')"
          />
          <div class="d-flex flex-column ga-1">
            <KitSwitch
              v-model="cfg.show_header"
              :label="t('aidj.lyrics_settings.show_header', '显示头部')"
            />
            <KitHint>{{
              t('aidj.lyrics_settings.show_header_hint', '歌曲信息 / 播放控制 / 进度条')
            }}</KitHint>
          </div>
          <div class="d-flex flex-column ga-1">
            <KitSwitch
              v-model="cfg.immerse_mode"
              :label="t('aidj.lyrics_settings.immerse', '沉浸模式')"
            />
            <KitHint>
              {{
                t(
                  'aidj.lyrics_settings.immerse_hint',
                  '有封面时用模糊暗化的封面叠加背景，替代用户设置的背景'
                )
              }}
            </KitHint>
          </div>
        </KitGrid>
        <KitGrid :min-col="180" :gap="12" class="mt-3">
          <KitTextField
            :model-value="cfg.lines_before"
            size="sm"
            :label="t('aidj.lyrics_settings.lines_before', '当前行上方行数')"
            type="number"
            numeric
            min="0"
            max="8"
            @update:model-value="cfg.lines_before = Number($event)"
          />
          <KitTextField
            :model-value="cfg.lines_after"
            size="sm"
            :label="t('aidj.lyrics_settings.lines_after', '当前行下方行数')"
            type="number"
            numeric
            min="0"
            max="8"
            @update:model-value="cfg.lines_after = Number($event)"
          />
        </KitGrid>
      </div>

      <KitDivider />

      <div>
        <KitTitle level="sub" class="mb-2">{{
          t('aidj.lyrics_settings.typography', '排版')
        }}</KitTitle>
        <KitGrid :min-col="180" :gap="12">
          <KitTextField
            v-model="cfg.font_family"
            size="sm"
            :label="t('aidj.settings.lyrics_font', '字体')"
            placeholder="Iansui Regular"
          />
          <KitTextField
            :model-value="cfg.font_size"
            size="sm"
            :label="t('aidj.lyrics_settings.font_size', '当前行字号 (px)')"
            type="number"
            numeric
            min="18"
            max="46"
            @update:model-value="cfg.font_size = Number($event)"
          />
          <KitTextField
            :model-value="cfg.candidate_size"
            size="sm"
            :label="t('aidj.lyrics_settings.candidate_size', '候选行字号 (px)')"
            type="number"
            numeric
            min="13"
            max="28"
            @update:model-value="cfg.candidate_size = Number($event)"
          />
          <KitTextField
            :model-value="cfg.current_weight"
            size="sm"
            :label="t('aidj.settings.lyrics_weight', '当前行字重')"
            type="number"
            numeric
            min="500"
            max="900"
            step="100"
            @update:model-value="cfg.current_weight = Number($event)"
          />
          <KitTextField
            :model-value="cfg.candidate_weight"
            size="sm"
            :label="t('aidj.settings.lyrics_candidate_weight', '候选行字重')"
            type="number"
            numeric
            min="400"
            max="700"
            step="100"
            @update:model-value="cfg.candidate_weight = Number($event)"
          />
          <KitTextField
            :model-value="cfg.line_height"
            size="sm"
            :label="t('aidj.settings.lyrics_line_height', '行高 (1.0–2.0)')"
            type="number"
            numeric
            min="1"
            max="2"
            step="0.05"
            @update:model-value="cfg.line_height = Number($event)"
          />
          <KitTextField
            :model-value="cfg.line_gap"
            size="sm"
            :label="t('aidj.settings.lyrics_line_gap', '行间距 (px)')"
            type="number"
            numeric
            min="4"
            max="24"
            @update:model-value="cfg.line_gap = Number($event)"
          />
          <KitTextField
            :model-value="cfg.letter_spacing"
            size="sm"
            :label="t('aidj.settings.lyrics_letter_spacing', '字间距 (px)')"
            type="number"
            numeric
            min="-2"
            max="8"
            @update:model-value="cfg.letter_spacing = Number($event)"
          />
          <KitTextField
            :model-value="cfg.position_offset_ms"
            size="sm"
            :label="t('aidj.settings.lyrics_offset', '位置偏移 (ms)')"
            type="number"
            numeric
            min="-1000"
            max="1000"
            step="50"
            @update:model-value="cfg.position_offset_ms = Number($event)"
          />
        </KitGrid>
      </div>
    </div>
  </KitSection>
</template>
