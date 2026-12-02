<script setup lang="ts">
defineOptions({ name: 'cockpit-settings-web-host' })

import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import {
  KitAlert,
  KitButton,
  KitCaption,
  KitChip,
  KitCodeInline,
  KitProse,
  KitSection,
  KitSettingRow,
  KitSwitch,
  KitTextField
} from '@ui/kit'

interface WebHostStatus {
  mode: 'electron' | 'headless'
  running: boolean
  enabled: boolean
  host: string
  port: number
  url: string | null
  webBuilt: boolean
  clients: number
  error?: string
}

const config = inject<{ value: Record<string, unknown> }>('cockpit:config', { value: {} })
const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const tr = (key: string, fallback: string): string => translate(uiLang.value, key, fallback)

const status = ref<WebHostStatus | null>(null)
const enabled = ref(false)
const lan = ref(false)
const port = ref('47810')
const busy = ref(false)
const copied = ref(false)

const web = computed(() => (config.value.web ?? {}) as Record<string, unknown>)
const headless = computed(() => status.value?.mode === 'headless')
const portValid = computed(() => {
  const n = Number(port.value)
  return Number.isInteger(n) && n >= 1024 && n <= 65535
})

async function refresh(): Promise<void> {
  try {
    status.value = (await window.cockpit.command('web.status')) as WebHostStatus
  } catch {
    status.value = null
  }
}

let timer: ReturnType<typeof setInterval> | null = null
onMounted(async () => {
  const cfg = await window.cockpit.getConfig()
  const w = (cfg?.web ?? {}) as Record<string, unknown>
  enabled.value = w.enabled === true
  lan.value = w.host === '0.0.0.0'
  port.value = String(w.port ?? 47810)
  await refresh()
  timer = setInterval(refresh, 4000)
})
onBeforeUnmount(() => timer && clearInterval(timer))

async function save(): Promise<void> {
  if (!portValid.value) return
  busy.value = true
  try {
    await window.cockpit.setConfig({
      web: {
        ...web.value,
        enabled: enabled.value,
        host: lan.value ? '0.0.0.0' : '127.0.0.1',
        port: Number(port.value)
      }
    })
    await new Promise((r) => setTimeout(r, 400))
    await refresh()
  } finally {
    busy.value = false
  }
}

async function toggle(v: boolean | null): Promise<void> {
  enabled.value = !!v
  await save()
}
async function toggleLan(v: boolean | null): Promise<void> {
  lan.value = !!v
  await save()
}

async function copyLink(): Promise<void> {
  const r = (await window.cockpit.command('web.link')) as { ok: boolean; url?: string }
  if (!r.ok || !r.url) return
  await window.cockpit.copyText(r.url)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

defineExpose({
  toMarkdown: (): string =>
    `${tr('web.title', '网页服务')}: ${
      status.value?.running
        ? `${tr('settings.on', '开')} (${status.value.url})`
        : tr('settings.off', '关')
    }`
})
</script>

<template>
  <KitSection variant="card" :title="tr('web.title', '网页服务')" icon="mdi-web">
    <KitProse>
      {{
        tr(
          'web.hint',
          '在浏览器 / 手机上打开同一个 Cockpit：和桌面版共用同一个进程，后台任务、播放器、配置都只有一份。'
        )
      }}
    </KitProse>

    <template v-if="headless">
      <div class="web-headless">
        <KitProse>{{
          tr('web.headless_mode', '当前就是无头宿主（网页服务由启动参数决定）：')
        }}</KitProse>
        <KitCodeInline v-if="status?.url">{{ status.url }}</KitCodeInline>
      </div>
    </template>

    <template v-else>
      <KitSettingRow :label="tr('web.enable', '开启网页服务')">
        <KitSwitch
          :model-value="enabled"
          :disabled="busy"
          :aria-label="tr('web.enable', '开启网页服务')"
          @update:model-value="toggle"
        />
      </KitSettingRow>

      <div v-agent-forbidden class="web-controls">
        <KitSettingRow :label="tr('web.lan', '允许局域网访问（0.0.0.0）')">
          <KitSwitch
            :model-value="lan"
            :disabled="busy"
            :aria-label="tr('web.lan', '允许局域网访问（0.0.0.0）')"
            @update:model-value="toggleLan"
          />
        </KitSettingRow>

        <KitAlert v-if="lan" tone="warning">
          {{
            tr(
              'web.lan_warning',
              '明文 HTTP：同一网络里的人只要拿到带 token 的链接就能完全控制 Cockpit。只在可信网络里开。'
            )
          }}
        </KitAlert>

        <div class="web-port-row">
          <div class="port-field">
            <KitTextField
              v-model="port"
              :label="tr('web.port', '端口')"
              type="number"
              numeric
              :error="portValid ? false : tr('web.port_invalid', '1024–65535')"
            />
          </div>
          <KitButton variant="tonal" :loading="busy" :disabled="!portValid" @click="save">
            {{ tr('web.apply', '应用') }}
          </KitButton>
        </div>
      </div>
    </template>

    <div v-if="status" class="status">
      <span class="dot" :class="{ 'is-on': status.running, 'is-err': !!status.error }" />
      <template v-if="status.running">
        <KitChip :text="tr('web.running', '运行中')" tone="success" />
        <KitCodeInline v-if="status.url">{{ status.url }}</KitCodeInline>
        <KitCaption>
          {{
            translate(uiLang, 'web.clients', '{n} 个页面在线').replace(
              '{n}',
              String(status.clients)
            )
          }}
        </KitCaption>
      </template>
      <KitAlert v-else-if="status.error" tone="error">{{ status.error }}</KitAlert>
      <KitChip v-else :text="tr('web.stopped', '未运行')" tone="neutral" />
    </div>

    <KitCaption v-if="status && !status.webBuilt && !headless">
      {{ tr('web.not_built', '网页资源还没构建：先运行 pnpm build:web（pnpm build 会一并构建）') }}
    </KitCaption>

    <div v-if="status?.running" v-agent-forbidden class="web-link-box">
      <KitButton
        variant="tonal"
        :icon="copied ? 'mdi-check' : 'mdi-link-variant'"
        @click="copyLink"
      >
        {{ copied ? tr('web.copied', '已复制') : tr('web.copy_link', '复制带 token 的链接') }}
      </KitButton>
      <KitCaption>{{
        tr('web.token_hint', '链接里的 token 等同于登录凭据，不要发给别人。')
      }}</KitCaption>
    </div>
  </KitSection>
</template>

<style scoped>
.web-headless {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.web-controls {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.web-port-row {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}
.port-field {
  max-width: 160px;
  min-width: 120px;
}
.status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: rgba(var(--v-theme-on-surface), 0.3);
}
.dot.is-on {
  background: rgb(var(--v-theme-success));
}
.dot.is-err {
  background: rgb(var(--v-theme-error));
}
.web-link-box {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
code {
  word-break: break-all;
}
</style>
