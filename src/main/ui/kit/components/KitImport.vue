<script setup lang="ts">
/**
 * KitImport —— 规范化导入语句条，支持一键复制。
 */
import { computed, ref } from 'vue'

const props = defineProps<{
  from: string
  names?: string[]
}>()

const copied = ref(false)
const statement = computed(() =>
  props.names?.length
    ? `import { ${props.names.join(', ')} } from '${props.from}'`
    : `import '${props.from}'`
)

async function copy(): Promise<void> {
  try {
    await navigator.clipboard?.writeText(statement.value)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    // 非安全上下文忽略
  }
}
</script>

<template>
  <span class="kit-import">
    <v-icon class="kit-import__icon" :size="14">mdi-code-tags</v-icon>
    <span class="kit-import__code">{{ statement }}</span>
    <button
      type="button"
      class="kit-import__copy"
      :title="copied ? '已复制' : '复制导入语句'"
      :aria-label="copied ? '已复制' : '复制导入语句'"
      @click="copy"
    >
      <v-icon :size="13">{{ copied ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
    </button>
  </span>
</template>

<style scoped>
.kit-import__code {
  flex: 1 1 auto;
  min-width: 0;
}

.kit-import__copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--kit-radius-xs);
  background: transparent;
  color: rgba(var(--v-theme-on-surface-variant), 0.8);
  cursor: pointer;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    color var(--kit-dur-fast) var(--kit-ease);
}

.kit-import__copy:hover {
  background: rgba(var(--v-theme-primary), 0.16);
  color: rgb(var(--v-theme-primary));
}
</style>
