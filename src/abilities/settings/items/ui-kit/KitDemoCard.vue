<script setup lang="ts">
/**
 * KitDemoCard —— UI 库画廊统一展示卡。
 * 完全使用 @ui/kit 自身积木（KitCard / KitTitle / KitProse / KitImport / KitHint）构建。
 */
import { KitCard, KitHint, KitImport, KitProse, KitTitle, KitTruncated } from '@ui/kit'

defineProps<{
  title: string
  subtitle?: string
  icon?: string
  importPath?: string
  importNames?: string[]
  use?: string
  avoid?: string
}>()
</script>

<template>
  <KitCard variant="surface" padding="lg" class="kit-demo-card">
    <div class="kit-demo-card__head">
      <div class="kit-demo-card__titles">
        <KitTitle :icon="icon || 'mdi-widgets-outline'">
          <KitTruncated :text="title">{{ title }}</KitTruncated>
        </KitTitle>
        <KitProse v-if="subtitle" class="kit-demo-card__sub">{{ subtitle }}</KitProse>
      </div>
      <div v-if="$slots.extra" class="kit-demo-card__extra">
        <slot name="extra" />
      </div>
    </div>

    <div class="kit-demo-card__content">
      <slot />
    </div>

    <div v-if="importPath || use || avoid" class="kit-demo-card__foot">
      <KitImport v-if="importPath" :from="importPath" :names="importNames" />
      <div v-if="use || avoid" class="kit-demo-card__hints">
        <KitHint v-if="use" tone="ok">{{ use }}</KitHint>
        <KitHint v-if="avoid" tone="warn">{{ avoid }}</KitHint>
      </div>
    </div>
  </KitCard>
</template>

<style scoped>
.kit-demo-card {
  width: 100%;
}

.kit-demo-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--kit-divider);
}

.kit-demo-card__titles {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1 1 220px;
}

.kit-demo-card__sub {
  font-size: var(--kit-text-sm);
}

.kit-demo-card__extra {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.kit-demo-card__content {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-block: 4px;
  min-width: 0;
}

.kit-demo-card__foot {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--kit-divider);
}

.kit-demo-card__hints {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
