<script setup lang="ts">
/**
 * 画廊 · KitSection 与 KitPage —— 页面外壳与分区容器。
 */
import { ref } from 'vue'
import {
  KitButton,
  KitCaption,
  KitGrid,
  KitPage,
  KitPlaceholder,
  KitProse,
  KitSection,
  KitSegmented
} from '@ui/kit'
import KitDemoCard from './KitDemoCard.vue'

type PageMode = 'document' | 'app' | 'canvas'
const mode = ref<PageMode>('app')

const modeOptions = [
  { label: 'document · 整页滚', value: 'document' },
  { label: 'app · 内区滚', value: 'app' },
  { label: 'canvas · 双滚', value: 'canvas' }
]

function setMode(v: string | number): void {
  mode.value = v as PageMode
}
</script>

<template>
  <KitDemoCard
    title="KitPage & KitSection · 页面外壳与分区卡片"
    subtitle="统一管理页面级滚动模式（document / app / canvas）与功能分区头部、操作区和卡片表面。"
    icon="mdi-page-layout-header-footer"
    import-path="@ui/kit"
    :import-names="['KitPage', 'KitSection']"
    use="独立能力页使用 KitPage 包裹整页，内部按功能块划分 KitSection（独立页面可传 variant='card'）。"
  >
    <div class="pg-bar">
      <KitSegmented
        :model-value="mode"
        :options="modeOptions"
        size="sm"
        @update:model-value="setMode"
      />
    </div>

    <div class="pg-frame" :class="{ 'pg-frame--doc': mode === 'document' }">
      <KitPage :mode="mode" :max-width="0" class="pg-inner">
        <KitSection
          variant="card"
          title="工具与状态栏"
          icon="mdi-view-dashboard-outline"
          hint="顶部操作区固定展示，窄屏自动换行"
        >
          <template #actions>
            <KitButton size="sm" variant="tonal" icon="mdi-refresh">刷新</KitButton>
            <KitButton size="sm" variant="primary" icon="mdi-plus">新建</KitButton>
          </template>
          <KitProse>当前模式：{{ mode }}。切换上方分段控制器体验不同滚动行为。</KitProse>
        </KitSection>

        <KitSection
          variant="card"
          title="主内容区（scroll）"
          icon="mdi-format-list-bulleted"
          scroll
        >
          <KitGrid :min-col="140" :gap="8">
            <KitPlaceholder
              v-for="n in 6"
              :key="n"
              pattern="dots"
              :height="54"
              :caption="`内容块 ${n}`"
            />
          </KitGrid>
          <KitCaption>在 app 模式下只有此区内部滚动，外层页面零滚动条。</KitCaption>
        </KitSection>
      </KitPage>
    </div>
  </KitDemoCard>
</template>

<style scoped>
.pg-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pg-frame {
  position: relative;
  height: 300px;
  border-radius: var(--kit-radius-md);
  border: 1px solid var(--kit-border);
  background: rgba(var(--v-theme-on-surface), 0.02);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.pg-frame--doc {
  overflow-y: auto;
}

.pg-inner {
  gap: 10px;
  padding: 10px;
  box-sizing: border-box;
}
</style>
