<script setup lang="ts">
/**
 * 画廊 · 设计令牌与表面体系（Design Tokens & Surfaces）
 * 实时反映当前主题的色彩、表面层级、字号与圆角规范。
 */
import { computed, ref } from 'vue'
import {
  KitCaption,
  KitCard,
  KitChip,
  KitCodeInline,
  KitDivider,
  KitGrid,
  KitProse,
  KitSegmented,
  KitTitle,
  useKitSurface
} from '@ui/kit'
import KitDemoCard from './KitDemoCard.vue'

const { tier: globalTier } = useKitSurface()
const previewTier = ref<string | number>('global')

const tierOptions = [
  { label: '跟随全局', value: 'global' },
  { label: '模糊 · Blur', value: 'blur' },
  { label: '半透明 · Translucent', value: 'translucent' },
  { label: '实心 · Solid', value: 'solid' }
]

const tierLabelMap: Record<string, string> = {
  blur: '当前全局：毛玻璃模糊',
  translucent: '当前全局：纯半透明（无模糊）',
  solid: '当前全局：完全实心'
}

const previewSurfaceStyle = computed((): Record<string, string> => {
  if (previewTier.value === 'blur') {
    return {
      '--kit-glass-alpha': '0.62',
      '--kit-glass-blur': '16px',
      '--kit-glass-saturate': '1.25'
    }
  }
  if (previewTier.value === 'translucent') {
    return { '--kit-glass-alpha': '0.86', '--kit-glass-blur': '0px', '--kit-glass-saturate': '1' }
  }
  if (previewTier.value === 'solid') {
    return { '--kit-glass-alpha': '1', '--kit-glass-blur': '0px', '--kit-glass-saturate': '1' }
  }
  return {}
})

const swatches = [
  { name: 'Primary', token: '--v-theme-primary', on: '--v-theme-on-primary', desc: '主交互色' },
  { name: 'Success', token: '--v-theme-success', on: '--v-theme-on-success', desc: '成功 / 就绪' },
  { name: 'Warning', token: '--v-theme-warning', on: '--v-theme-on-warning', desc: '警告 / 注意' },
  { name: 'Error', token: '--v-theme-error', on: '--v-theme-on-error', desc: '错误 / 危险' },
  { name: 'Info', token: '--v-theme-info', on: '--v-theme-on-info', desc: '提示信息' },
  {
    name: 'Surface',
    token: '--v-theme-surface',
    on: '--v-theme-on-surface',
    desc: '一级卡片面'
  }
]

const radii = [
  { label: 'XS · 4px', varName: '--kit-radius-xs' },
  { label: 'SM · 6px', varName: '--kit-radius-sm' },
  { label: 'MD · 8px', varName: '--kit-radius-md' },
  { label: 'LG · 12px', varName: '--kit-radius-lg' },
  { label: 'Pill · 999px', varName: '--kit-radius-pill' }
]
</script>

<template>
  <KitDemoCard
    title="设计令牌 · 色彩、表面与字阶"
    subtitle="全套 UI 库 100% 驱动自主题 CSS 变量，切换任意配色方案与玻璃蒙层参数均自动同步。"
    icon="mdi-palette-swatch-outline"
    import-path="@ui/kit"
    :import-names="['KitCard', 'KitTitle', 'KitProse', 'KitCaption', 'KitDivider']"
    use="所有卡片、输入槽、浮层与语义色只消费 --kit-* 与 --v-theme-* 令牌，不写死任何色值。"
  >
    <div class="ds-group">
      <KitTitle level="sub">语义色板（实时跟随主题）</KitTitle>
      <KitGrid :min-col="108" :gap="10">
        <div
          v-for="s in swatches"
          :key="s.name"
          class="ds-swatch"
          :style="{
            background: `rgb(var(${s.token}))`,
            color: `rgb(var(${s.on}))`
          }"
        >
          <span class="ds-swatch__name">{{ s.name }}</span>
          <span class="ds-swatch__desc">{{ s.desc }}</span>
        </div>
      </KitGrid>
    </div>

    <KitDivider />

    <div class="ds-group">
      <div class="ds-surface-head">
        <div class="ds-surface-title">
          <KitTitle level="sub">表面材质与三级自动退化（Blur → Translucent → Solid）</KitTitle>
          <KitChip :text="tierLabelMap[globalTier] || globalTier" tone="primary" size="inline" />
        </div>
        <KitSegmented v-model="previewTier" :options="tierOptions" size="sm" />
      </div>
      <div class="ds-surface-stage" :style="previewSurfaceStyle">
        <KitGrid :min-col="180" :gap="12">
          <KitCard variant="surface" padding="sm">
            <KitTitle level="sub">Surface · 卡片面</KitTitle>
            <KitCaption>
              跟随全局模糊与不透明度；关模糊或窄屏 auto 自动退化为高可读半透明，不透明时退化为实心。
            </KitCaption>
          </KitCard>
          <KitCard variant="subtle" padding="sm">
            <KitTitle level="sub">Subtle · 内嵌面</KitTitle>
            <KitCaption>用于卡片内部的子分组与次级信息块，柔和区分层次。</KitCaption>
          </KitCard>
          <KitCard variant="interactive" padding="sm">
            <KitTitle level="sub">Interactive · 交互面</KitTitle>
            <KitCaption>悬停高亮主色边框并轻度浮起，用于可点击卡片。</KitCaption>
          </KitCard>
        </KitGrid>
      </div>
    </div>

    <KitDivider />

    <div class="ds-split">
      <div class="ds-group">
        <KitTitle level="sub">三级字号阶（Typography）</KitTitle>
        <div class="ds-type-list">
          <div class="ds-type-row">
            <KitTitle>标题 · Title</KitTitle>
            <KitCodeInline>16px / 600</KitCodeInline>
          </div>
          <div class="ds-type-row">
            <KitProse>正文 · Body（主体文本与表单控件默认字号）</KitProse>
            <KitCodeInline>14px / 400</KitCodeInline>
          </div>
          <div class="ds-type-row">
            <KitCaption>辅助 · Caption（次要说明、标签与提示）</KitCaption>
            <KitCodeInline>12px / 400</KitCodeInline>
          </div>
          <KitCaption>标准提供以上三级；特殊大号展示字由各能力按需自由扩展。</KitCaption>
        </div>
      </div>

      <div class="ds-group">
        <KitTitle level="sub">圆角阶（Radius）</KitTitle>
        <div class="ds-radii">
          <div
            v-for="r in radii"
            :key="r.label"
            class="ds-radius-chip"
            :style="{ borderRadius: `var(${r.varName})` }"
          >
            {{ r.label }}
          </div>
        </div>
      </div>
    </div>
  </KitDemoCard>
</template>

<style scoped>
.ds-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.ds-surface-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.ds-surface-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ds-surface-stage {
  padding: 12px;
  border-radius: var(--kit-radius-md);
  background:
    radial-gradient(circle at 16% 24%, rgba(var(--v-theme-primary), 0.32), transparent 46%),
    radial-gradient(circle at 84% 72%, rgba(var(--v-theme-warning), 0.24), transparent 48%),
    repeating-linear-gradient(
      -45deg,
      rgba(var(--v-theme-on-surface), 0.04) 0 10px,
      transparent 10px 20px
    );
  border: 1px solid var(--kit-divider);
}

.ds-swatch {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 6px;
  min-height: 64px;
  padding: 10px 12px;
  border-radius: var(--kit-radius-md);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.ds-swatch__name {
  font-size: var(--kit-text-sm);
  font-weight: 700;
  line-height: 1.2;
}

.ds-swatch__desc {
  font-size: var(--kit-text-xs);
  opacity: 0.85;
}

.ds-split {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
  gap: 16px;
}

.ds-type-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ds-type-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
}

.ds-radii {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ds-radius-chip {
  padding: 8px 12px;
  font-size: var(--kit-text-xs);
  font-weight: 500;
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-control-border);
  color: rgb(var(--v-theme-on-surface));
}
</style>
