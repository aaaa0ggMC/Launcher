<script setup lang="ts">
/**
 * 画廊 · KitSettingRow —— 设置行标准组合（宽栏与窄栏实时对比）。
 */
import { ref } from 'vue'
import {
  KitButton,
  KitCaption,
  KitCard,
  KitGrid,
  KitSelect,
  KitSettingRow,
  KitSwitch,
  KitTitle
} from '@ui/kit'
import KitDemoCard from './KitDemoCard.vue'

const volume = ref(62)
const scale = ref(110)
const scheme = ref('dark')
const hwAccel = ref(true)

const schemes = [
  { title: '深色 · Dark（超长选项示例：截断后可悬浮或点按揭示全文）', value: 'dark' },
  { title: '亮色 · Light', value: 'light' },
  { title: '月光 · Moonlight', value: 'moonlight' },
  { title: '森林 · Forest', value: 'forest' },
  { title: '极光 · Aurora', value: 'aurora' }
]
</script>

<template>
  <KitDemoCard
    title="KitSettingRow · 统一设置行"
    subtitle="左文右控的规范化设置行：宽屏单行对齐、窄屏自动折行并切换滑块为步进器，不再出现重复数值或错位底线。"
    icon="mdi-tune-variant"
    import-path="@ui/kit"
    :import-names="['KitSettingRow', 'KitSwitch', 'KitSelect', 'KitButton']"
    use="所有设置页条目统一用 KitSettingRow，天然保持标签字号、说明灰阶、控件高度与分割线一致。"
  >
    <KitGrid cols="minmax(0, 1.4fr) minmax(0, 1fr)" :gap="14">
      <KitCard variant="subtle" padding="md">
        <div class="sr-head">
          <KitTitle level="sub">桌面宽栏</KitTitle>
          <KitCaption>单行排布 · 滑块带右侧读数</KitCaption>
        </div>
        <div class="sr-list">
          <KitSettingRow
            v-model="volume"
            label="主音量"
            desc="全局提示音与媒体输出基准"
            :min="0"
            :max="100"
            unit="%"
            slider
            divider
            :narrow="false"
          />
          <KitSettingRow
            v-model="scale"
            label="界面缩放"
            desc="步进器内置读数，不再右侧重复显示"
            :min="80"
            :max="180"
            :step="10"
            unit="%"
            divider
            :narrow="false"
          />
          <KitSettingRow label="配色方案" desc="10 套主题实时切换" divider :narrow="false">
            <KitSelect v-model="scheme" :items="schemes" aria-label="配色方案" />
          </KitSettingRow>
          <KitSettingRow label="硬件加速" desc="启用 GPU 合成与玻璃模糊" divider :narrow="false">
            <KitSwitch v-model="hwAccel" aria-label="硬件加速" />
          </KitSettingRow>
          <KitSettingRow label="缓存目录" value="1.4 GB" :narrow="false">
            <KitButton size="sm" variant="secondary" icon="mdi-folder-open-outline">
              选择目录
            </KitButton>
          </KitSettingRow>
        </div>
      </KitCard>

      <KitCard variant="subtle" padding="md">
        <div class="sr-head">
          <KitTitle level="sub">窄屏 / 移动档</KitTitle>
          <KitCaption>滑块自动退化为步进器 · 触控友好</KitCaption>
        </div>
        <div class="sr-list">
          <KitSettingRow
            v-model="volume"
            label="主音量"
            :min="0"
            :max="100"
            unit="%"
            slider
            divider
            :narrow="true"
          />
          <KitSettingRow
            v-model="scale"
            label="界面缩放"
            :min="80"
            :max="180"
            :step="10"
            unit="%"
            divider
            :narrow="true"
          />
          <KitSettingRow label="配色方案" divider :narrow="true">
            <KitSelect v-model="scheme" :items="schemes" aria-label="配色方案" />
          </KitSettingRow>
          <KitSettingRow label="硬件加速" :narrow="true">
            <KitSwitch v-model="hwAccel" aria-label="硬件加速" />
          </KitSettingRow>
        </div>
      </KitCard>
    </KitGrid>
  </KitDemoCard>
</template>

<style scoped>
.sr-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--kit-divider);
}

.sr-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
