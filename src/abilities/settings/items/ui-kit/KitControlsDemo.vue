<script setup lang="ts">
/**
 * 画廊 · 统一交互控件（Buttons, Inputs, Select, Switch, Slider, Stepper, Segmented, Tabs）
 * 所有控件共用同一圆角槽、边框、焦点环、高度阶与动效曲线，全部可实时交互。
 */
import { ref } from 'vue'
import {
  KitButton,
  KitCaption,
  KitCard,
  KitCheckbox,
  KitDivider,
  KitGrid,
  KitModal,
  KitNumberStepper,
  KitProse,
  KitSegmented,
  KitSelect,
  KitSlider,
  KitSwitch,
  KitTabs,
  KitTextarea,
  KitTextField,
  KitTitle
} from '@ui/kit'
import KitDemoCard from './KitDemoCard.vue'

const btnLoading = ref(false)
function triggerLoading(): void {
  btnLoading.value = true
  setTimeout(() => {
    btnLoading.value = false
  }, 1200)
}

const search = ref('')
const host = ref('127.0.0.1')
const port = ref('4444')
const invalidEmail = ref('not-an-email')

const themeOpt = ref('dark')
const themeItems = [
  { title: '深色 · Dark（默认控制台风格）', value: 'dark' },
  { title: '亮色 · Light', value: 'light' },
  { title: '月光 · Moonlight', value: 'moonlight' },
  { title: '森林 · Forest', value: 'forest' },
  { title: '极光 · Aurora（超长选项示例：截断后可悬浮或点按查看完整说明文字）', value: 'aurora' }
]

const autoStart = ref(true)
const telemetry = ref(false)
const agreeTerms = ref(true)
const halfChecked = ref(true)
const notes = ref('支持多行输入、等宽模式与统一凹槽焦点环')
const modalOpen = ref(false)
const volume = ref(65)
const zoom = ref(110)
const blurMode = ref<string | number>('auto')
const activeTab = ref('general')

const blurOptions = [
  { label: '开启', value: 'on', icon: 'mdi-blur' },
  { label: '自动', value: 'auto', icon: 'mdi-auto-fix' },
  { label: '关闭', value: 'off', icon: 'mdi-blur-off' }
]

const tabItems = [
  { key: 'general', label: '常规', icon: 'mdi-tune', badge: 3 },
  { key: 'network', label: '网络', icon: 'mdi-lan' },
  { key: 'security', label: '安全', icon: 'mdi-shield-check-outline', badge: 'New' },
  { key: 'disabled', label: '禁用项', disabled: true }
]
</script>

<template>
  <KitDemoCard
    title="交互控件 · 统一表单与操作原语"
    subtitle="按钮、输入框、下拉框、开关、滑块、步进器、分段器与标签页共享同一套尺寸、圆角与焦点环标准。"
    icon="mdi-form-select"
    import-path="@ui/kit"
    :import-names="[
      'KitButton',
      'KitTextField',
      'KitTextarea',
      'KitSelect',
      'KitSwitch',
      'KitCheckbox',
      'KitSlider',
      'KitNumberStepper',
      'KitSegmented',
      'KitTabs',
      'KitModal'
    ]"
    use="页面中所有交互控件统一从 @ui/kit 导入，不再混用 Vuetify 原装表单与手写裸 HTML。"
  >
    <!-- 按钮家族 -->
    <div class="ctrl-group">
      <KitTitle level="sub">按钮 · KitButton</KitTitle>
      <div class="ctrl-row">
        <KitButton variant="primary" icon="mdi-check">主操作</KitButton>
        <KitButton variant="secondary" icon="mdi-content-save-outline">次操作</KitButton>
        <KitButton variant="tonal" icon="mdi-auto-fix">柔和主色</KitButton>
        <KitButton variant="ghost" icon="mdi-refresh">幽灵按钮</KitButton>
        <KitButton variant="danger" icon="mdi-delete-outline">危险操作</KitButton>
      </div>
      <div class="ctrl-row">
        <KitButton size="sm" variant="secondary">小号 SM</KitButton>
        <KitButton size="md" variant="secondary">默认 MD</KitButton>
        <KitButton size="lg" variant="secondary">大号 LG</KitButton>
        <KitButton variant="primary" :loading="btnLoading" @click="triggerLoading">
          {{ btnLoading ? '执行中…' : '点我测试加载态' }}
        </KitButton>
        <KitButton variant="secondary" icon="mdi-cog-outline" icon-only aria-label="设置" />
        <KitButton variant="secondary" disabled>禁用态</KitButton>
      </div>
    </div>

    <KitDivider />

    <!-- 输入与下拉 -->
    <div class="ctrl-group">
      <KitTitle level="sub">输入与选择 · KitTextField & KitSelect</KitTitle>
      <KitGrid :min-col="210" :gap="12">
        <KitTextField
          v-model="search"
          label="搜索过滤"
          placeholder="输入关键词…"
          prefix-icon="mdi-magnify"
          clearable
        />
        <KitTextField v-model="host" label="监听地址" placeholder="127.0.0.1" />
        <KitTextField v-model="port" label="服务端口" numeric suffix="TCP" />
        <KitSelect
          v-model="themeOpt"
          label="配色预设（支持键盘 ↑↓ / Esc）"
          :items="themeItems"
          aria-label="配色预设"
        />
        <KitTextField v-model="invalidEmail" label="错误校验态" error="请输入有效的邮箱地址" />
        <KitTextField model-value="只读系统路径 /etc/cockpit" label="禁用态" disabled />
      </KitGrid>
    </div>

    <KitDivider />

    <!-- 开关 / 滑块 / 步进器 / 分段 / 标签 -->
    <div class="ctrl-group">
      <KitTitle level="sub">调节与切换 · Switch / Slider / Stepper / Segmented / Tabs</KitTitle>
      <KitGrid :min-col="240" :gap="12">
        <KitCard variant="subtle" padding="sm">
          <KitCaption>开关与复选框（KitSwitch / KitCheckbox）</KitCaption>
          <div class="ctrl-stack">
            <KitSwitch v-model="autoStart" label="开机自动启动后台服务" />
            <KitSwitch v-model="telemetry" label="开启详细性能追踪" />
            <KitCheckbox v-model="agreeTerms" label="启用统一表面材质与焦点环" />
            <KitCheckbox
              v-model="halfChecked"
              indeterminate
              label="半选态复选框（indeterminate）"
            />
          </div>
        </KitCard>

        <KitCard variant="subtle" padding="sm">
          <div class="ctrl-between">
            <KitCaption>滑块（KitSlider）</KitCaption>
            <span class="kit-num ctrl-val">{{ volume }}%</span>
          </div>
          <KitSlider v-model="volume" :min="0" :max="100" thumb-label show-ticks />
          <div class="ctrl-between">
            <KitCaption>步进器（KitNumberStepper）</KitCaption>
            <KitNumberStepper
              v-model="zoom"
              :min="80"
              :max="180"
              :step="10"
              unit="%"
              label="界面缩放"
            />
          </div>
        </KitCard>
      </KitGrid>

      <KitGrid :min-col="240" :gap="12">
        <KitCard variant="subtle" padding="sm">
          <KitCaption>分段控制器（KitSegmented）</KitCaption>
          <KitSegmented v-model="blurMode" :options="blurOptions" block />
        </KitCard>

        <KitCard variant="subtle" padding="sm">
          <KitCaption>标签页（KitTabs · pill / underline）</KitCaption>
          <KitTabs v-model="activeTab" :items="tabItems" variant="pill" />
          <KitTabs v-model="activeTab" :items="tabItems" variant="underline" />
        </KitCard>
      </KitGrid>

      <KitGrid :min-col="240" :gap="12">
        <KitTextarea v-model="notes" label="多行输入（KitTextarea）" :rows="2" />
        <KitCard variant="subtle" padding="sm">
          <KitCaption>模态弹窗（KitModal）</KitCaption>
          <KitProse>跟随 --kit-popover-* 三档模糊/半透明退化，支持 Esc 关闭。</KitProse>
          <div>
            <KitButton
              size="sm"
              variant="tonal"
              icon="mdi-window-restore"
              @click="modalOpen = true"
            >
              打开示例弹窗
            </KitButton>
          </div>
        </KitCard>
      </KitGrid>
    </div>

    <KitModal
      v-model="modalOpen"
      title="统一模态弹窗 · KitModal"
      subtitle="与菜单/卡片共享同一材质变量与边框规范"
      icon="mdi-window-restore"
    >
      <KitProse>这是一个使用 KitModal 渲染的弹窗，支持键盘 Esc 关闭与底部标准操作栏。</KitProse>
      <KitTextField v-model="host" label="示例输入" />
      <template #footer>
        <KitButton variant="ghost" @click="modalOpen = false">取消</KitButton>
        <KitButton variant="primary" icon="mdi-check" @click="modalOpen = false">确认</KitButton>
      </template>
    </KitModal>
  </KitDemoCard>
</template>

<style scoped>
.ctrl-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.ctrl-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ctrl-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ctrl-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ctrl-val {
  font-size: var(--kit-text-sm);
  font-weight: 600;
  color: rgb(var(--v-theme-primary));
}
</style>
