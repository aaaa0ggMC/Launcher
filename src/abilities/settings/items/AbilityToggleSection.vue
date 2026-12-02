<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { translate, translateTemplate } from '../../../main/ui/i18n'
import { getAbilityModules, setAbilityEnabled } from '../../../main/ui/ability-registry'
import { outsiderPolicy, type OutsiderPolicy } from '../../../main/ui/outsider'
import {
  KitAlert,
  KitButton,
  KitCaption,
  KitChip,
  KitDivider,
  KitProse,
  KitSection,
  KitSwitch,
  KitTruncated
} from '@ui/kit'

defineOptions({ name: 'cockpit-settings-abilities' })

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const tt = (key: string, vars: Record<string, string>, fallback?: string): string =>
  translateTemplate(uiLang.value, key, vars, fallback)

const modules = getAbilityModules()
const ids = Object.keys(modules).sort()
const disabled = ref<string[]>([])
const notice = ref<{ text: string; tone: 'success' | 'warning' } | null>(null)
let noticeTimer: ReturnType<typeof setTimeout> | null = null
let unsub: (() => void) | null = null

function showNotice(text: string, tone: 'success' | 'warning'): void {
  notice.value = { text, tone }
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = null
  }, 2400)
}

const outsiderLabels = computed(() => {
  const map: Record<string, string[]> = {}
  for (const id of ids) {
    const list = modules[id]?.outsiders ?? []
    if (list.length) map[id] = list.map((o) => t(`label.${o.label}`, o.label))
  }
  return map
})
const hasAnyOutsider = computed(() => Object.keys(outsiderLabels.value).length > 0)
const expanded = ref<string | null>(null)
function toggleExpand(id: string): void {
  expanded.value = expanded.value === id ? null : id
}
function outsiderAllowed(id: string): boolean {
  return outsiderPolicy.value.enabled && !outsiderPolicy.value.blocked.includes(id)
}
async function savePolicy(next: OutsiderPolicy): Promise<void> {
  await window.cockpit.setConfig({ outsider: { enabled: next.enabled, blocked: next.blocked } })
}
function setOutsidersEnabled(enabled: boolean): void {
  void savePolicy({ ...outsiderPolicy.value, enabled })
}
function setOutsiderAllowed(id: string, allowed: boolean): void {
  const rest = outsiderPolicy.value.blocked.filter((x) => x !== id)
  void savePolicy({ ...outsiderPolicy.value, blocked: allowed ? rest : [...rest, id] })
}

async function refresh(): Promise<void> {
  try {
    const r = (await window.cockpit.command('ability.list')) as {
      ok?: boolean
      disabled?: string[]
    } | null
    if (r?.ok && Array.isArray(r.disabled)) disabled.value = r.disabled.map(String)
  } catch {
    /* noop */
  }
}

async function toggle(id: string, enabled: boolean): Promise<void> {
  const ok = await setAbilityEnabled(id, enabled)
  if (ok) {
    if (enabled) {
      disabled.value = disabled.value.filter((x) => x !== id)
    } else {
      disabled.value = [...disabled.value, id]
    }
    showNotice(
      enabled
        ? tt('settings.ability.enabled', { name: name(id) }, `${name(id)} 已启用`)
        : tt(
            'settings.ability.disabled',
            { name: name(id) },
            `${name(id)} 已禁用（侧边栏与命令即时隐藏）`
          ),
      'success'
    )
  } else {
    showNotice(
      tt(
        'settings.ability.disabledProtected',
        { name: name(id) },
        `${name(id)} 无法禁用（受保护）`
      ),
      'warning'
    )
  }
}

function name(id: string): string {
  return t(`ability.${id}.name`, modules[id]?.name ?? id)
}

onMounted(async () => {
  await refresh()
  if (window.cockpit?.on) {
    unsub = window.cockpit.on('cockpit:abilities-changed', (event: unknown) => {
      const ev = event as Record<string, unknown>
      if (Array.isArray(ev.disabled)) {
        disabled.value = (ev.disabled as unknown[]).map(String)
      }
    })
  }
})

onBeforeUnmount(() => {
  unsub?.()
  unsub = null
  if (noticeTimer) clearTimeout(noticeTimer)
})

defineExpose({
  toMarkdown: (): string => {
    const list = disabled.value
    if (!list.length)
      return `${t('settings.ability.title', '能力开关')}: ${t('settings.none', '无')}`
    return `${t('settings.ability.title', '能力开关')}:\n  ${list.map((id) => `- ${name(id)}`).join('\n  ')}`
  }
})
</script>

<template>
  <KitSection
    variant="card"
    :title="t('settings.ability.title', '能力开关')"
    icon="mdi-puzzle-outline"
  >
    <KitCaption>
      {{
        t(
          'settings.ability.description',
          '运行时启用/禁用能力（仅当前会话，不持久化）。禁用后该能力的侧边栏入口与命令即时隐藏。'
        )
      }}
    </KitCaption>

    <KitAlert v-if="notice" :tone="notice.tone" closable @close="notice = null">
      {{ notice.text }}
    </KitAlert>

    <KitDivider />

    <div v-agent-forbidden class="outsider-master">
      <v-icon
        icon="mdi-picture-in-picture-top-right-outline"
        size="20"
        class="outsider-master__icon"
      />
      <div class="outsider-master__main">
        <KitProse>{{ t('settings.outsider.title', '允许能力弹出悬浮窗') }}</KitProse>
        <KitCaption>
          {{
            t(
              'settings.outsider.description',
              '关闭后所有能力都不能弹出悬浮窗；也可以展开下面某个能力单独禁止。YAYA 的「AI 在场」悬浮窗与授权弹窗不受影响。'
            )
          }}
        </KitCaption>
      </div>
      <KitSwitch
        :model-value="outsiderPolicy.enabled"
        :aria-label="t('settings.outsider.title', '允许能力弹出悬浮窗')"
        @update:model-value="setOutsidersEnabled($event)"
      />
    </div>

    <KitDivider />

    <div class="ability-list">
      <template v-for="id in ids" :key="id">
        <div class="ability-row" :class="{ 'is-disabled': disabled.includes(id) }">
          <v-icon
            size="18"
            :icon="disabled.includes(id) ? 'mdi-puzzle-off-outline' : 'mdi-puzzle'"
            class="ability-row__icon"
          />
          <KitTruncated class="ability-row__name" :text="name(id)">{{ name(id) }}</KitTruncated>
          <KitButton
            v-if="outsiderLabels[id]"
            size="sm"
            variant="ghost"
            icon-only
            :icon="
              outsiderAllowed(id)
                ? 'mdi-picture-in-picture-top-right-outline'
                : 'mdi-picture-in-picture-top-right'
            "
            :title="t('settings.outsider.perms', '悬浮窗权限')"
            :aria-label="t('settings.outsider.perms', '悬浮窗权限')"
            :aria-expanded="expanded === id"
            @click="toggleExpand(id)"
          />
          <KitChip :text="id" tone="neutral" class="ability-id" />
          <KitSwitch
            :model-value="!disabled.includes(id)"
            :aria-label="name(id)"
            @update:model-value="toggle(id, $event)"
          />
        </div>
        <div v-if="expanded === id && outsiderLabels[id]" v-agent-forbidden class="ability-perms">
          <div class="ability-perms__row">
            <div class="ability-perms__text">
              <KitProse>{{ t('settings.outsider.allow', '允许弹出悬浮窗') }}</KitProse>
              <KitCaption>
                {{
                  outsiderPolicy.enabled
                    ? t('settings.outsider.declared', '声明的悬浮窗：') +
                      outsiderLabels[id].join('、')
                    : t('settings.outsider.master_off', '已在上方关闭全部能力悬浮窗')
                }}
              </KitCaption>
            </div>
            <KitSwitch
              :model-value="!outsiderPolicy.blocked.includes(id)"
              :disabled="!outsiderPolicy.enabled"
              :aria-label="t('settings.outsider.allow', '允许弹出悬浮窗')"
              @update:model-value="setOutsiderAllowed(id, $event)"
            />
          </div>
        </div>
      </template>
      <KitCaption v-if="!hasAnyOutsider">
        {{ t('settings.outsider.none', '目前没有能力声明悬浮窗。') }}
      </KitCaption>
    </div>
  </KitSection>
</template>

<style scoped>
.is-disabled {
  opacity: 0.55;
}
.ability-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ability-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-divider);
  min-width: 0;
}
.ability-row__icon {
  flex: none;
  color: rgb(var(--v-theme-primary));
}
.ability-row__name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: var(--kit-text-body);
  font-weight: 500;
}
.ability-id {
  max-width: 180px;
}
.outsider-master {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.outsider-master__icon {
  flex: none;
  margin-top: 2px;
  color: rgb(var(--v-theme-primary));
}
.outsider-master__main {
  flex: 1 1 auto;
  min-width: 0;
}
.ability-perms {
  margin: 0 8px 4px 28px;
  padding: 10px 12px;
  border-radius: var(--kit-radius-md);
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid var(--kit-divider);
}
.ability-perms__row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.ability-perms__text {
  flex: 1 1 auto;
  min-width: 0;
}
</style>
