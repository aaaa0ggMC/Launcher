<script setup lang="ts">
/**
 * 画廊 · KitSmartRow —— 响应式智能行与宽度模拟器。
 * 全部控件采用统一 @ui/kit 原语（KitSlider / KitSelect / KitSwitch / KitChip / KitButton）。
 */
import { ref } from 'vue'
import {
  KitButton,
  KitCaption,
  KitChip,
  KitRowGroup,
  KitRowItem,
  KitSelect,
  KitSlider,
  KitSmartRow,
  KitSwitch
} from '@ui/kit'
import KitDemoCard from './KitDemoCard.vue'
import KitWidthStage from './KitWidthStage.vue'

const volume = ref(42)
const enabled = ref(true)
const quality = ref('高')
const qualityItems = ['高', '中', '低']
</script>

<template>
  <KitDemoCard
    title="KitSmartRow · 智能响应式行"
    subtitle="拖动右侧手柄或切换宽度预设，实时观察行内元素按优先级自动隐藏至「更多」或优雅折行。"
    icon="mdi-page-layout-body"
    import-path="@ui/kit"
    :import-names="['KitSmartRow', 'KitRowItem', 'KitRowGroup']"
    use="适合一行放多个控件且容器宽度动态变化的工具条、状态行与设置行。"
  >
    <KitWidthStage
      :initial="640"
      :min="260"
      :max="880"
      caption="拖动右侧手柄或使用滑块改变容器宽度"
    >
      <div class="smart-demo-rows">
        <div class="smart-demo-group">
          <KitCaption>① 数值与滑块（窄宽时次要读数自动收起）</KitCaption>
          <KitSmartRow>
            <KitRowItem kind="label" text="主音量" truncate grow />
            <KitRowItem :min-width="140">
              <KitSlider v-model="volume" size="inline" :min="0" :max="100" aria-label="主音量" />
            </KitRowItem>
            <KitRowItem kind="number" priority="secondary" :min-width="44">
              <span class="kit-num">{{ volume }}%</span>
            </KitRowItem>
          </KitSmartRow>
        </div>

        <div class="smart-demo-group">
          <KitCaption>② 次要胶囊（tertiary 优先折叠进「更多」浮层）</KitCaption>
          <KitSmartRow>
            <KitRowItem kind="label" text="流媒体状态" truncate grow />
            <KitRowGroup>
              <KitRowItem :min-width="88">
                <KitSelect
                  v-model="quality"
                  size="inline"
                  :items="qualityItems"
                  aria-label="画质"
                />
              </KitRowItem>
              <KitRowItem :min-width="44">
                <KitSwitch v-model="enabled" size="inline" aria-label="启用流媒体" />
              </KitRowItem>
            </KitRowGroup>
            <KitRowItem priority="tertiary" :min-width="82">
              <KitChip text="延迟 12ms" tone="neutral" size="inline" />
            </KitRowItem>
            <KitRowItem priority="tertiary" :min-width="72">
              <KitChip text="60 FPS" tone="primary" size="inline" />
            </KitRowItem>
          </KitSmartRow>
        </div>

        <div class="smart-demo-group">
          <KitCaption>③ 主项换行退化（primary 永不丢失）</KitCaption>
          <KitSmartRow>
            <KitRowItem kind="label" text="本地缓存与索引目录配置" truncate grow />
            <KitRowItem :min-width="96">
              <KitButton size="sm" variant="secondary" icon="mdi-cog-outline">配置目录</KitButton>
            </KitRowItem>
            <KitRowItem kind="number" priority="secondary" :min-width="56">
              <span class="kit-num">1.4 GB</span>
            </KitRowItem>
          </KitSmartRow>
        </div>
      </div>
    </KitWidthStage>
  </KitDemoCard>
</template>

<style scoped>
.smart-demo-rows {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.smart-demo-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--kit-divider);
}

.smart-demo-group:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}
</style>
