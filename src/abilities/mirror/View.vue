<script setup lang="ts">
defineOptions({ name: 'cockpit-mirror' })

import { ref, shallowRef, computed, onMounted, inject } from 'vue'
import type { Ref } from 'vue'
import type { MirrorInfo, MirrorEntry } from './types'
import { translate, translateTemplate } from '@ui/i18n'
import {
  KitAlert,
  KitButton,
  KitCaption,
  KitCard,
  KitChip,
  KitEmpty,
  KitGrid,
  KitPage,
  KitProse,
  KitSection,
  KitSwitch,
  KitTruncated
} from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

interface MirrorTestItem {
  name: string
  url: string
  ok: boolean
  latency?: number
  speed?: number
  error?: string
}

const info = shallowRef<MirrorInfo | null>(null)
const error = ref('')
const toggling = ref<string | null>(null)
const testing = ref(false)
const testResults = shallowRef<Record<string, MirrorTestItem>>({})

async function load(): Promise<void> {
  info.value = await window.cockpit.getMirror()
  error.value = info.value?.lastError ?? ''
}

async function toggle(m: MirrorEntry, enabled: boolean): Promise<void> {
  toggling.value = m.name
  try {
    const res = (await window.cockpit.command('mirror.toggle', {
      name: m.name,
      enable: enabled
    })) as MirrorInfo
    info.value = res
    error.value = res.lastError ?? ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    toggling.value = null
  }
}

async function runTest(): Promise<void> {
  testing.value = true
  try {
    const results = (await window.cockpit.command('mirror.test')) as MirrorTestItem[]
    const map: Record<string, MirrorTestItem> = {}
    for (const r of results) map[r.name] = r
    testResults.value = map
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    testing.value = false
  }
}

function fmtSpeed(bytesPerSec: number | undefined): string {
  if (!bytesPerSec) return '—'
  if (bytesPerSec >= 1048576) return `${(bytesPerSec / 1048576).toFixed(1)} MB/s`
  if (bytesPerSec >= 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`
  return `${Math.round(bytesPerSec)} B/s`
}

function latencyTone(ms: number | undefined): 'neutral' | 'success' | 'warning' | 'error' {
  if (ms === undefined) return 'neutral'
  if (ms < 300) return 'success'
  if (ms < 800) return 'warning'
  return 'error'
}

const enabledCount = computed(() => info.value?.mirrors.filter((m) => m.enabled).length ?? 0)

const sortedMirrors = computed(() => {
  const list = [...(info.value?.mirrors ?? [])]
  return list.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1
    const ra = testResults.value[a.name]
    const rb = testResults.value[b.name]
    if (!ra && !rb) return 0
    if (!ra) return 1
    if (!rb) return -1
    if (!ra.ok) return 1
    if (!rb.ok) return -1
    return (ra.latency ?? 9999) - (rb.latency ?? 9999)
  })
})

onMounted(load)

/** Custom markdown export — marks each mirror's enabled state explicitly
 * (the generic DOM extractor can't tell an on/off switch apart). */
function toMarkdown(): string {
  const lines: string[] = []
  lines.push(translate(uiLang.value, 'mirror.mdHeading'))
  lines.push(
    translateTemplate(uiLang.value, 'mirror.mdEnabledCount', {
      n: String(enabledCount.value),
      total: String(info.value?.mirrors.length ?? 0)
    })
  )
  lines.push('')
  for (const m of sortedMirrors.value) {
    lines.push(
      `- **${m.name}** — ${m.enabled ? translate(uiLang.value, 'mirror.mdEnabled') : translate(uiLang.value, 'mirror.mdDisabled')}`
    )
    lines.push(`  - URL: \`${m.url}\``)
    const t = testResults.value[m.name]
    if (t) {
      if (t.ok)
        lines.push(
          translateTemplate(uiLang.value, 'mirror.mdTestOk', {
            latency: String(t.latency),
            speed: fmtSpeed(t.speed)
          })
        )
      else if (t.error)
        lines.push(translateTemplate(uiLang.value, 'mirror.mdTestFail', { error: t.error }))
    }
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <KitPage mode="document">
    <!-- 样板页：KitPage(document) + KitSection + KitSettingRow + 控件层 + KitEmpty。
         这就是「几分钟一个页面」的参考实现——后续 ability 迁移照抄这个结构。 -->
    <KitSection :title="translate(uiLang, 'mirror.heading')" icon="mdi-earth">
      <template #actions>
        <KitButton variant="tonal" icon="mdi-speedometer" :loading="testing" @click="runTest">
          {{ translate(uiLang, 'mirror.test') }}
        </KitButton>
      </template>

      <KitProse>
        {{ translateTemplate(uiLang, 'mirror.subtitle', { n: String(enabledCount) }) }}
      </KitProse>

      <KitAlert v-if="error" tone="error">{{ error }}</KitAlert>

      <!-- 空状态走 kit 的 KitEmpty（语义 icon 表：list = 列表类空态） -->
      <KitEmpty
        v-if="info && sortedMirrors.length === 0 && !error"
        kind="list"
        :title="translate(uiLang, 'mirror.empty')"
        :text="translate(uiLang, 'mirror.emptyText')"
      />

      <!-- 镜像卡片网格：等宽栏 + 等高 + 统一栏距（网格令牌） -->
      <KitGrid v-if="sortedMirrors.length" :min-col="260" :gap="12">
        <KitCard
          v-for="m in sortedMirrors"
          :key="m.name"
          variant="surface"
          padding="md"
          class="mirror-card"
          :class="{ 'mirror-card--enabled': m.enabled }"
        >
          <div class="mirror-card__head">
            <v-icon size="19" :color="m.enabled ? 'success' : 'on-surface-variant'">
              {{ m.enabled ? 'mdi-check-circle' : 'mdi-earth-off' }}
            </v-icon>
            <KitTruncated class="mirror-card__name" :text="m.name">{{ m.name }}</KitTruncated>
            <template v-if="testResults[m.name]">
              <KitChip
                v-if="testResults[m.name].ok"
                :text="`${testResults[m.name].latency}ms`"
                :tone="latencyTone(testResults[m.name].latency)"
                class="mirror-card__badge"
              />
              <KitChip
                v-else
                :text="translate(uiLang, 'mirror.timeout')"
                tone="error"
                class="mirror-card__badge"
              />
            </template>
          </div>
          <KitTruncated class="mirror-card__url" :text="m.url">
            <KitCaption>{{ m.url }}</KitCaption>
          </KitTruncated>
          <KitCaption v-if="testResults[m.name]?.ok" class="mirror-card__speed">
            <v-icon size="13">mdi-download</v-icon>
            {{ fmtSpeed(testResults[m.name].speed) }}
          </KitCaption>
          <KitCaption v-else-if="testResults[m.name]?.error" class="mirror-card__err">
            {{ testResults[m.name].error }}
          </KitCaption>
          <template #footer>
            <div class="mirror-card__foot">
              <KitSwitch
                :model-value="m.enabled"
                :disabled="toggling === m.name"
                :aria-label="m.name"
                @update:model-value="(v: boolean) => toggle(m, v)"
              />
              <KitProse>
                {{
                  m.enabled
                    ? translate(uiLang, 'mirror.enabled')
                    : translate(uiLang, 'mirror.disabled')
                }}
              </KitProse>
            </div>
          </template>
        </KitCard>
      </KitGrid>
    </KitSection>
  </KitPage>
</template>

<style scoped>
.mirror-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.mirror-card__name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: var(--kit-text-body);
  font-weight: 600;
}
.mirror-card__badge {
  flex: none;
}
.mirror-card__url {
  min-width: 0;
}
.mirror-card__speed {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.mirror-card__err {
  color: rgb(var(--v-theme-error));
}
.mirror-card__foot {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.mirror-card--enabled {
  border-color: rgba(var(--v-theme-success), 0.45);
}
</style>
