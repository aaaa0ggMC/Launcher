<script setup lang="ts">
/**
 * 画廊 · 反馈与数据展示（KitChip, KitAlert, KitCircleStat, KitEmpty, KitPlaceholder）
 */
import { ref } from 'vue'
import {
  KitAlert,
  KitButton,
  KitCaption,
  KitCard,
  KitChip,
  KitCircleStat,
  KitDivider,
  KitEmpty,
  KitGrid,
  KitListItem,
  KitPlaceholder,
  KitProgress,
  KitTitle
} from '@ui/kit'
import KitDemoCard from './KitDemoCard.vue'

const tags = ref(['Wayland', 'Arch Linux', 'Electron 39', 'Vue 3'])
const selectedFilter = ref('all')

function removeTag(t: string): void {
  tags.value = tags.value.filter((x) => x !== t)
}

function resetTags(): void {
  tags.value = ['Wayland', 'Arch Linux', 'Electron 39', 'Vue 3']
}

const stats = [
  { value: '42%', label: 'CPU', progress: 0.42, color: 'primary' },
  { value: '7.2G', label: '内存占用', progress: 0.72, color: 'success' },
  { value: '68°C', label: 'GPU 温度', progress: 0.68, color: 'warning' },
  { value: '12ms', label: '网络延迟', progress: 0.24, color: 'info' }
]
</script>

<template>
  <KitDemoCard
    title="反馈与展示 · 标签、横幅、指标环与空状态"
    subtitle="语义清晰的状态表达组件：胶囊标签、提示横幅、SVG 环形指标与统一空状态。"
    icon="mdi-bell-badge-outline"
    import-path="@ui/kit"
    :import-names="[
      'KitChip',
      'KitAlert',
      'KitCircleStat',
      'KitProgress',
      'KitListItem',
      'KitEmpty',
      'KitPlaceholder'
    ]"
    use="状态展示优先用统一语义色，避免各页面手写零散圆点、手绘 SVG 或硬编码配色。"
  >
    <!-- 胶囊标签 -->
    <div class="fb-group">
      <KitTitle level="sub">胶囊标签 · KitChip</KitTitle>
      <div class="fb-row">
        <KitChip text="Neutral" tone="neutral" />
        <KitChip text="Primary" tone="primary" icon="mdi-star-outline" />
        <KitChip text="Success" tone="success" icon="mdi-check" />
        <KitChip text="Warning" tone="warning" icon="mdi-alert-outline" />
        <KitChip text="Error" tone="error" icon="mdi-close-circle-outline" />
        <KitChip text="Outline" tone="primary" variant="outline" />
        <KitChip text="Solid" tone="primary" variant="solid" />
      </div>
      <div class="fb-row">
        <KitChip
          v-for="tag in tags"
          :key="tag"
          :text="tag"
          tone="primary"
          size="input"
          closable
          @close="removeTag(tag)"
        />
        <KitButton v-if="tags.length < 4" size="sm" variant="ghost" @click="resetTags">
          恢复标签
        </KitButton>
        <KitChip
          text="全部"
          tone="primary"
          interactive
          :active="selectedFilter === 'all'"
          @click="selectedFilter = 'all'"
        />
        <KitChip
          text="运行中"
          tone="primary"
          interactive
          :active="selectedFilter === 'running'"
          @click="selectedFilter = 'running'"
        />
      </div>
    </div>

    <KitDivider />

    <!-- 提示横幅 -->
    <div class="fb-group">
      <KitTitle level="sub">提示横幅 · KitAlert</KitTitle>
      <KitGrid :min-col="260" :gap="10">
        <KitAlert tone="info" title="配置已自动同步">
          更改将在下次启动后台任务时自动生效。
        </KitAlert>
        <KitAlert tone="success" title="校验通过">
          全部 110 项 UI 契约测试与类型检查均为 0 错误。
        </KitAlert>
        <KitAlert tone="warning" title="检测到窄屏容器">
          次要信息将自动折叠至行尾「更多」浮层，功能不丢失。
        </KitAlert>
        <KitAlert tone="error" title="连接超时">
          无法访问本地守护进程，请检查服务状态后重试。
        </KitAlert>
      </KitGrid>
    </div>

    <KitDivider />

    <!-- 圆形指标 + 空状态 -->
    <KitGrid :min-col="260" :gap="12">
      <KitCard variant="subtle" padding="md">
        <KitTitle level="sub">环形指标 · KitCircleStat</KitTitle>
        <div class="fb-circles">
          <KitCircleStat
            v-for="s in stats"
            :key="s.label"
            :value="s.value"
            :label="s.label"
            :progress="s.progress"
            :color="s.color"
            :size="84"
          />
        </div>
        <KitCaption>真 SVG 圆角进度环 + 80% 安全区 + 截断揭示。</KitCaption>
      </KitCard>

      <KitCard variant="subtle" padding="md">
        <KitTitle level="sub">空状态 · KitEmpty</KitTitle>
        <KitEmpty
          kind="search"
          compact
          title="没有匹配的结果"
          text="尝试更换关键词或清除筛选条件。"
        >
          <template #actions>
            <KitButton size="sm" variant="tonal" icon="mdi-refresh">重置筛选</KitButton>
          </template>
        </KitEmpty>
      </KitCard>
    </KitGrid>

    <!-- 线性进度条 + 列表项 -->
    <KitGrid :min-col="260" :gap="12">
      <KitCard variant="subtle" padding="md">
        <KitTitle level="sub">进度条 · KitProgress</KitTitle>
        <div class="fb-group">
          <KitCaption>确定进度（72%）</KitCaption>
          <KitProgress :value="72" tone="primary" />
          <KitCaption>语义成功态（100%）</KitCaption>
          <KitProgress :value="100" tone="success" :height="6" />
          <KitCaption>不确定加载态（indeterminate）</KitCaption>
          <KitProgress indeterminate tone="info" />
        </div>
      </KitCard>

      <KitCard variant="subtle" padding="md">
        <KitTitle level="sub">列表行 · KitListItem</KitTitle>
        <div class="fb-group">
          <KitListItem
            title="launcher-headless.service"
            subtitle="Cockpit Web / Headless Host"
            icon="mdi-play-circle-outline"
            icon-tone="success"
          >
            <template #badges>
              <KitChip text="active" tone="success" />
            </template>
            <template #actions>
              <KitButton size="sm" variant="ghost" icon="mdi-restart" icon-only aria-label="重启" />
            </template>
          </KitListItem>
        </div>
      </KitCard>
    </KitGrid>

    <!-- 占位图 -->
    <div class="fb-group">
      <KitTitle level="sub">内容占位 · KitPlaceholder</KitTitle>
      <KitGrid :min-col="180" :gap="10">
        <KitPlaceholder
          pattern="stripe"
          :height="68"
          icon="mdi-vector-square"
          caption="stripe · 画布/图表"
        />
        <KitPlaceholder
          pattern="dots"
          :height="68"
          icon="mdi-format-list-bulleted"
          caption="dots · 列表/日志"
        />
        <KitPlaceholder
          pattern="plain"
          :height="68"
          icon="mdi-text-box-outline"
          caption="plain · 文档/说明"
        />
      </KitGrid>
    </div>
  </KitDemoCard>
</template>

<style scoped>
.fb-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.fb-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.fb-circles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding-block: 4px;
}
</style>
