<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, inject, type Ref } from 'vue'
import type { BalanceConfig, BalanceProfile, BalanceProviderType, PlatformConfig } from '../types'
import AbilityIcon from '../../../main/ui/components/AbilityIcon.vue'
import { translate, translateTemplate } from '../../../main/ui/i18n'
import { WEB_LOGIN } from '../shared'
import {
  KitAlert,
  KitButton,
  KitCaption,
  KitCard,
  KitChip,
  KitDivider,
  KitGrid,
  KitModal,
  KitTextField,
  KitTitle
} from '@ui/kit'

defineOptions({ name: 'ProfileManagerView' })

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated'): void
}>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const tt = (key: string, vars: Record<string, string | number>, fallback?: string): string =>
  translateTemplate(
    uiLang.value,
    key,
    Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v)])),
    fallback
  )

const loading = ref(false)
const profiles = ref<BalanceProfile[]>([])
const platforms = ref<PlatformConfig[]>([])
const checkingProfile = ref<Record<string, boolean>>({})
const loggingIn = ref<Record<string, BalanceProviderType | null>>({})

const showEditDialog = ref(false)
const isNewProfile = ref(false)
const editingProfile = ref<{ id?: string; name: string }>({ id: '', name: '' })
const savingProfile = ref(false)

const toast = ref({ show: false, text: '', color: 'success' })
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(text: string, color = 'success'): void {
  toast.value = { show: true, text, color }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value.show = false
  }, 2500)
}
onUnmounted(() => {
  if (toastTimer) clearTimeout(toastTimer)
})

const PROVIDERS: Array<{
  key: BalanceProviderType
  name: string
  icon: string
  consoleUrl: string
  color: string
}> = [
  {
    key: 'openai',
    name: 'OpenAI',
    icon: 'gi:settings',
    consoleUrl: 'https://platform.openai.com/home',
    color: 'teal'
  },
  {
    key: 'mimo',
    name: '小米 MiMo',
    icon: 'gi:settings',
    consoleUrl: 'https://platform.xiaomimimo.com/console/balance',
    color: 'orange'
  },
  {
    key: 'bigmodel',
    name: '智谱 BigModel',
    icon: 'gi:settings',
    consoleUrl: 'https://bigmodel.cn/finance-center/finance/overview',
    color: 'indigo'
  },
  {
    key: 'stepfun',
    name: '阶跃星辰 Step Plan',
    icon: 'gi:settings',
    consoleUrl: 'https://platform.stepfun.ai/step-plan',
    color: 'deep-purple'
  },
  {
    key: 'google',
    name: 'Google AI Studio',
    icon: 'gi:settings',
    consoleUrl: 'https://aistudio.google.com/billing',
    color: 'blue'
  }
]

async function loadData(): Promise<void> {
  loading.value = true
  try {
    const [profRes, cfgRes] = await Promise.all([
      window.cockpit.command('balance.profiles.list') as Promise<BalanceProfile[]>,
      window.cockpit.command('balance.config.get', { reveal: false }) as Promise<BalanceConfig>
    ])

    if (Array.isArray(profRes)) {
      profiles.value = profRes
    }
    if (cfgRes?.platforms) {
      platforms.value = cfgRes.platforms
    }
  } catch (err) {
    console.error('Failed to load profiles:', err)
    showToast(String(err), 'error')
  } finally {
    loading.value = false
  }
}

function getBoundPlatforms(profileId: string): PlatformConfig[] {
  return platforms.value.filter((p) => p.profileId === profileId)
}

function openAddDialog(): void {
  isNewProfile.value = true
  editingProfile.value = {
    id: `profile_${Date.now().toString(36)}`,
    name: ''
  }
  showEditDialog.value = true
}

function openEditDialog(prof: BalanceProfile): void {
  isNewProfile.value = false
  editingProfile.value = {
    id: prof.id,
    name: prof.name
  }
  showEditDialog.value = true
}

async function saveProfile(): Promise<void> {
  if (!editingProfile.value.name.trim()) {
    showToast(t('balance.profiles.name_placeholder', '请输入 Profile 名称'), 'warning')
    return
  }

  savingProfile.value = true
  try {
    await window.cockpit.command('balance.profiles.upsert', {
      id: editingProfile.value.id,
      name: editingProfile.value.name.trim()
    })
    showEditDialog.value = false
    showToast(t('balance.dialog.save', '保存成功'))
    await loadData()
    emit('updated')
  } catch (err) {
    showToast(`保存失败: ${String(err)}`, 'error')
  } finally {
    savingProfile.value = false
  }
}

async function deleteProfile(prof: BalanceProfile): Promise<void> {
  const msg = tt(
    'balance.profiles.delete_confirm',
    { name: prof.name },
    `确定要删除 Profile「${prof.name}」吗？此操作将解绑相关平台卡片并清除该容器的登录数据。`
  )
  if (!confirm(msg)) return

  try {
    const res = (await window.cockpit.command('balance.profiles.remove', {
      id: prof.id,
      clearStorage: true
    })) as { ok: boolean; error?: string }

    if (res && res.ok) {
      showToast('删除成功')
      await loadData()
      emit('updated')
    } else {
      showToast(`删除失败: ${res?.error || '未知错误'}`, 'error')
    }
  } catch (err) {
    showToast(`删除失败: ${String(err)}`, 'error')
  }
}

async function checkSingleProfile(profileId: string): Promise<void> {
  checkingProfile.value[profileId] = true
  try {
    const res = (await window.cockpit.command('balance.profiles.check', {
      id: profileId
    })) as { ok: boolean; profile?: BalanceProfile }

    if (res && res.ok && res.profile) {
      const idx = profiles.value.findIndex((p) => p.id === profileId)
      if (idx >= 0) {
        profiles.value[idx] = res.profile
      }
      showToast('检测完成')
    }
  } catch (err) {
    showToast(`检测失败: ${String(err)}`, 'error')
  } finally {
    checkingProfile.value[profileId] = false
  }
}

async function checkAllProfiles(): Promise<void> {
  loading.value = true
  try {
    const res = (await window.cockpit.command('balance.profiles.list')) as BalanceProfile[]
    if (Array.isArray(res)) {
      profiles.value = res
      showToast('全部 Profile 状态已更新')
    }
  } catch (err) {
    showToast(`检测失败: ${String(err)}`, 'error')
  } finally {
    loading.value = false
  }
}

async function handleLogin(profileId: string, provider: BalanceProviderType): Promise<void> {
  loggingIn.value[profileId] = provider
  try {
    // 安卓 App 里没有 Electron 登录窗口：交给原生登录页，登完把 cookie 带回来导入宿主
    const client = window.cockpit.client
    if (client) {
      await loginInApp(client, profileId, provider)
      return
    }
    const res = (await window.cockpit.command('balance.profiles.login', {
      id: profileId,
      provider
    })) as { ok: boolean; loggedIn: boolean }

    if (res && res.loggedIn) {
      showToast(`登录成功！`)
      await checkSingleProfile(profileId)
      emit('updated')
    } else {
      showToast('登录窗口已关闭', 'info')
    }
  } catch (err) {
    showToast(`登录失败: ${String(err)}`, 'error')
  } finally {
    loggingIn.value[profileId] = null
  }
}

async function loginInApp(
  client: NonNullable<typeof window.cockpit.client>,
  profileId: string,
  provider: BalanceProviderType
): Promise<void> {
  const spec = WEB_LOGIN[provider]
  if (!spec) {
    showToast('这个平台在 App 里没法网页登录，请在桌面版登录，或改用 API Key', 'info')
    return
  }
  const res = await client.call<{ cookies?: { url: string; cookie: string }[] }>('webLogin', {
    url: spec.url,
    doneHosts: spec.doneHosts,
    cookieUrls: spec.cookieUrls,
    title: provider
  })
  const cookies = (res?.cookies ?? []).filter((c) => c.cookie)
  if (!cookies.length) {
    showToast('登录页已关闭', 'info')
    return
  }
  const imp = (await window.cockpit.command('balance.profiles.import-cookies', {
    id: profileId,
    provider,
    cookies
  })) as { ok: boolean; loggedIn: boolean } | null
  if (imp?.loggedIn) {
    showToast('登录成功！')
    await checkSingleProfile(profileId)
    emit('updated')
  } else {
    showToast('没检测到登录状态，请在登录页登录完再点「完成」', 'error')
  }
}

async function handleLogoutProvider(
  profileId: string,
  provider?: BalanceProviderType
): Promise<void> {
  try {
    await window.cockpit.command('balance.profiles.logout', {
      id: profileId,
      provider
    })
    showToast(provider ? `已清除 ${provider} 凭据` : '已清空该 Profile 全部会话数据')
    await checkSingleProfile(profileId)
    emit('updated')
  } catch (err) {
    showToast(`注销失败: ${String(err)}`, 'error')
  }
}

async function openConsoleWindow(
  profileId: string,
  provider: BalanceProviderType,
  name: string
): Promise<void> {
  // App 里没有独立窗口：同一个原生网页页打开控制台，关掉时顺手把会话同步回宿主
  if (window.cockpit.client) return handleLogin(profileId, provider)
  try {
    await window.cockpit.command('balance.profiles.open_window', {
      id: profileId,
      provider,
      title: `${name} - 控制台`
    })
  } catch (err) {
    showToast(`打开窗口失败: ${String(err)}`, 'error')
  }
}

const stats = computed(() => {
  let loggedInCount = 0
  let totalVendors = profiles.value.length * PROVIDERS.length
  for (const prof of profiles.value) {
    if (prof.providers) {
      for (const p of PROVIDERS) {
        if (prof.providers[p.key]?.isLoggedIn) loggedInCount++
      }
    }
  }
  return {
    profileCount: profiles.value.length,
    loggedInCount,
    totalVendors,
    boundPlatformCount: platforms.value.length
  }
})

onMounted(() => {
  loadData()
})
</script>

<template>
  <div class="profile-manager-container d-flex flex-column ga-4 pb-6">
    <!-- Header Toolbar -->
    <div class="d-flex align-center justify-space-between flex-wrap ga-3 pt-1">
      <div class="d-flex align-center ga-3">
        <KitButton
          icon-only
          size="sm"
          variant="tonal"
          icon="mdi-arrow-left"
          :title="t('balance.profiles.back_to_dashboard', '返回看板')"
          @click="emit('close')"
        />
        <div class="profile-title-icon rounded-lg d-flex align-center justify-center">
          <v-icon icon="mdi-account-group-outline" size="26" color="primary" />
        </div>
        <div>
          <KitTitle level="page">
            {{ t('balance.profiles.title', 'Profile 账户管理') }}
          </KitTitle>
          <KitCaption>
            {{
              t(
                'balance.profiles.subtitle',
                '统一管理 Browser Profile 隔离容器，一个 Profile 内可登录多家平台'
              )
            }}
          </KitCaption>
        </div>
      </div>

      <!-- Actions -->
      <div class="d-flex align-center flex-wrap ga-2">
        <KitButton variant="primary" icon="mdi-plus" @click="openAddDialog">
          {{ t('balance.profiles.add_profile', '新建 Profile') }}
        </KitButton>

        <KitButton
          variant="secondary"
          icon="mdi-refresh"
          :loading="loading"
          @click="checkAllProfiles"
        >
          {{ t('balance.profiles.check_all', '全部检测') }}
        </KitButton>

        <KitButton variant="secondary" icon="mdi-view-dashboard-outline" @click="emit('close')">
          {{ t('balance.profiles.back_to_dashboard', '返回看板') }}
        </KitButton>
      </div>
    </div>

    <!-- Stats Summary Row -->
    <KitGrid :min-col="220" :gap="12">
      <KitCard variant="surface" padding="md" class="stat-card">
        <div class="d-flex align-center justify-space-between mb-1">
          <KitCaption class="text-uppercase font-weight-bold">Profile 容器总数</KitCaption>
          <v-icon icon="mdi-account-box-multiple-outline" size="small" color="primary" />
        </div>
        <div class="text-h5 font-weight-bold">{{ stats.profileCount }} 个</div>
      </KitCard>

      <KitCard variant="surface" padding="md" class="stat-card">
        <div class="d-flex align-center justify-space-between mb-1">
          <KitCaption class="text-uppercase font-weight-bold">已登录厂商凭据</KitCaption>
          <v-icon icon="mdi-shield-check-outline" size="small" color="success" />
        </div>
        <div class="text-h5 font-weight-bold">
          {{ stats.loggedInCount }}
          <KitCaption class="d-inline">/ {{ stats.totalVendors }} 项</KitCaption>
        </div>
      </KitCard>

      <KitCard variant="surface" padding="md" class="stat-card">
        <div class="d-flex align-center justify-space-between mb-1">
          <KitCaption class="text-uppercase font-weight-bold">关联平台卡片</KitCaption>
          <v-icon icon="mdi-link-variant" size="small" color="info" />
        </div>
        <div class="text-h5 font-weight-bold">{{ stats.boundPlatformCount }} 张</div>
      </KitCard>
    </KitGrid>

    <!-- Profiles List -->
    <div class="d-flex flex-column ga-4">
      <KitCard
        v-for="prof in profiles"
        :key="prof.id"
        variant="surface"
        padding="md"
        class="profile-card"
      >
        <div class="d-flex flex-column ga-3">
          <!-- Profile Header -->
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <div class="d-flex align-center ga-3">
              <div class="profile-avatar rounded-xl d-flex align-center justify-center">
                <v-icon icon="mdi-folder-account-outline" size="24" color="primary" />
              </div>
              <div>
                <div class="d-flex align-center ga-2 flex-wrap">
                  <KitTitle level="sub">{{ prof.name }}</KitTitle>
                  <KitChip size="inline" tone="primary" class="font-mono">
                    ID: {{ prof.id }}
                  </KitChip>
                  <KitChip
                    v-if="prof.id === 'default'"
                    size="inline"
                    tone="success"
                    variant="solid"
                  >
                    系统默认
                  </KitChip>
                </div>
                <KitCaption class="font-mono">{{ prof.partition }}</KitCaption>
              </div>
            </div>

            <!-- Top Action Buttons for Profile -->
            <div class="d-flex align-center ga-1">
              <KitButton
                icon-only
                size="sm"
                variant="ghost"
                icon="mdi-refresh"
                :loading="checkingProfile[prof.id]"
                :title="t('balance.profiles.check_status', '检测状态')"
                @click="checkSingleProfile(prof.id)"
              />
              <KitButton
                icon-only
                size="sm"
                variant="ghost"
                icon="mdi-pencil"
                :title="t('balance.profiles.edit_profile', '编辑名称')"
                @click="openEditDialog(prof)"
              />
              <KitButton
                v-if="prof.id !== 'default' || profiles.length > 1"
                icon-only
                size="sm"
                variant="danger"
                icon="mdi-delete-outline"
                title="删除 Profile"
                @click="deleteProfile(prof)"
              />
            </div>
          </div>

          <!-- Bound Platforms Tags -->
          <div class="d-flex align-center flex-wrap ga-2">
            <KitCaption>关联卡片:</KitCaption>
            <template v-if="getBoundPlatforms(prof.id).length">
              <KitChip
                v-for="p in getBoundPlatforms(prof.id)"
                :key="p.id"
                size="inline"
                variant="outline"
              >
                <AbilityIcon :icon="p.icon || 'gi:settings'" :size="14" class="mr-1" />
                {{ p.name }}
              </KitChip>
            </template>
            <KitCaption v-else class="text-disabled">（暂无关联卡片）</KitCaption>
          </div>

          <KitDivider />

          <!-- Providers Grid for this Profile -->
          <div class="providers-grid">
            <div
              v-for="prov in PROVIDERS"
              :key="prov.key"
              class="provider-item rounded-xl pa-3 d-flex flex-column justify-space-between ga-2"
              :class="{
                'is-logged-in': prof.providers?.[prov.key]?.isLoggedIn
              }"
            >
              <!-- Provider Title & Status -->
              <div class="d-flex align-center justify-space-between ga-2">
                <div class="d-flex align-center ga-2">
                  <v-icon
                    :icon="
                      prov.key === 'openai'
                        ? 'mdi-creation'
                        : prov.key === 'mimo'
                          ? 'mdi-cellphone-cog'
                          : prov.key === 'bigmodel'
                            ? 'mdi-brain'
                            : prov.key === 'stepfun'
                              ? 'mdi-stairs-up'
                              : 'mdi-google'
                    "
                    size="20"
                    :color="prov.color"
                  />
                  <span class="font-weight-bold">{{ prov.name }}</span>
                </div>

                <!-- Status Chip -->
                <KitChip
                  v-if="prof.providers?.[prov.key]?.isLoggedIn"
                  size="inline"
                  tone="success"
                  variant="solid"
                  icon="mdi-check"
                >
                  已登录
                </KitChip>
                <KitChip v-else size="inline" tone="warning"> 未登录 </KitChip>
              </div>

              <!-- Provider Action Buttons -->
              <div class="d-flex align-center flex-wrap ga-2 pt-1">
                <KitButton
                  size="sm"
                  :variant="prof.providers?.[prov.key]?.isLoggedIn ? 'tonal' : 'primary'"
                  icon="mdi-login"
                  :loading="loggingIn[prof.id] === prov.key"
                  @click="handleLogin(prof.id, prov.key)"
                >
                  {{ prof.providers?.[prov.key]?.isLoggedIn ? '重新登录' : '登录授权' }}
                </KitButton>

                <KitButton
                  size="sm"
                  variant="secondary"
                  icon="mdi-open-in-new"
                  @click="openConsoleWindow(prof.id, prov.key, prov.name)"
                >
                  控制台
                </KitButton>

                <KitButton
                  v-if="prof.providers?.[prov.key]?.isLoggedIn"
                  size="sm"
                  variant="danger"
                  icon="mdi-logout"
                  title="注销此厂商"
                  @click="handleLogoutProvider(prof.id, prov.key)"
                >
                  注销
                </KitButton>
              </div>
            </div>
          </div>
        </div>
      </KitCard>
    </div>

    <!-- Add/Edit Profile Dialog -->
    <KitModal
      v-model="showEditDialog"
      :max-width="480"
      :title="
        isNewProfile
          ? t('balance.profiles.add_profile', '新建 Profile')
          : t('balance.profiles.edit_profile', '编辑 Profile')
      "
    >
      <div class="d-flex flex-column ga-4">
        <KitTextField
          v-model="editingProfile.name"
          :label="t('balance.profiles.name', 'Profile 名称')"
          :placeholder="t('balance.profiles.name_placeholder', '如：个人主账号 / 公司工作账号')"
          autofocus
          @keyup.enter="saveProfile"
        />

        <KitAlert tone="info">
          {{
            t(
              'balance.profiles.select_hint',
              '同一个 Profile 下的会话与 Cookie 在各厂商间互不冲突、自由共享'
            )
          }}
        </KitAlert>
      </div>

      <template #footer>
        <KitButton variant="ghost" @click="showEditDialog = false">
          {{ t('balance.dialog.cancel', '取消') }}
        </KitButton>
        <KitButton variant="primary" :loading="savingProfile" @click="saveProfile">
          {{ t('balance.dialog.save', '保存') }}
        </KitButton>
      </template>
    </KitModal>

    <!-- Global Toast -->
    <div v-if="toast.show" class="profile-toast kit-surface" :data-tone="toast.color">
      {{ toast.text }}
    </div>
  </div>
</template>

<style scoped>
.profile-manager-container {
  min-height: calc(var(--app-vh) - 96px);
}

.profile-title-icon {
  width: 48px;
  height: 48px;
  background: rgba(var(--v-theme-primary), 0.12);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
}

.stat-card {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.profile-card {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgb(var(--v-theme-surface));
  transition: border-color 0.2s ease;
}

.profile-card:hover {
  border-color: rgba(var(--v-theme-primary), 0.4);
}

.profile-avatar {
  width: 44px;
  height: 44px;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
}

.balance-chip {
  padding-block: 4px !important;
  min-height: 24px !important;
}

.providers-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 14px;
}

.provider-item {
  background: rgba(var(--v-theme-surface-variant), 0.2);
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  transition: all 0.2s ease;
}

.provider-item.is-logged-in {
  background: rgba(var(--v-theme-success), 0.04);
  border-color: rgba(var(--v-theme-success), 0.3);
}
.profile-toast {
  position: fixed;
  top: 72px;
  right: 24px;
  padding: 10px 18px;
  border-radius: var(--kit-radius-md);
  box-shadow: var(--kit-shadow-md);
  font-size: var(--kit-text-body);
  z-index: 2000;
}
</style>
