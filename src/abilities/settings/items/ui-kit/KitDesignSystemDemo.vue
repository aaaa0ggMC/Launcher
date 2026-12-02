<script setup lang="ts">
/**
 * 画廊 · 设计令牌与表面体系（Design Tokens & Surfaces）
 * 实时反映当前主题的色彩、表面层级、字号与圆角规范。
 */
import {
  KitCaption,
  KitCard,
  KitCodeInline,
  KitDivider,
  KitGrid,
  KitProse,
  KitTitle
} from '@ui/kit'
import KitDemoCard from './KitDemoCard.vue'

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
      <KitTitle level="sub">三层表面层级（Surface Hierarchy）</KitTitle>
      <KitGrid :min-col="180" :gap="12">
        <KitCard variant="surface" padding="sm">
          <KitTitle level="sub">Surface · 卡片面</KitTitle>
          <KitCaption>标准功能分区与主内容容器，吃全局玻璃透明与模糊配置。</KitCaption>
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
