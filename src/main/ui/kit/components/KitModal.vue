<script setup lang="ts">
/**
 * KitModal —— 统一模态弹窗。
 *
 * Teleport 到 body，消费 --kit-popover-alpha / --kit-popover-blur 三档表面退化，
 * 支持 Esc 关闭、遮罩点击关闭（可设 persistent 禁用）、标准 header/body/footer 结构。
 */
import { onBeforeUnmount, watch } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    title?: string
    subtitle?: string
    icon?: string
    maxWidth?: number
    persistent?: boolean
    hideClose?: boolean
    flush?: boolean
  }>(),
  {
    maxWidth: 520,
    persistent: false,
    hideClose: false,
    flush: false
  }
)

const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
useKitSurface()

function close(): void {
  emit('update:modelValue', false)
}

function onBackdrop(): void {
  if (!props.persistent) close()
}

function onKeydown(ev: KeyboardEvent): void {
  if (ev.defaultPrevented) return
  if (ev.key === 'Escape' && !props.persistent) {
    ev.preventDefault()
    close()
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (typeof document === 'undefined') return
    if (open) document.addEventListener('keydown', onKeydown)
    else document.removeEventListener('keydown', onKeydown)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', onKeydown)
  }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue" class="kit-modal-layer">
      <div class="kit-modal-scrim" @click="onBackdrop" />
      <div
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        class="kit-modal"
        :style="{ maxWidth: `min(${maxWidth}px, calc(100vw - 24px))` }"
      >
        <header v-if="title || $slots.header || !hideClose" class="kit-modal__head">
          <div class="kit-modal__titles">
            <slot name="header">
              <div class="kit-modal__title-row">
                <v-icon v-if="icon" class="kit-modal__icon" size="19">{{ icon }}</v-icon>
                <h2 v-if="title" class="kit-modal__title">{{ title }}</h2>
              </div>
              <p v-if="subtitle" class="kit-modal__sub">{{ subtitle }}</p>
            </slot>
          </div>
          <button
            v-if="!hideClose"
            type="button"
            class="kit-modal__close"
            aria-label="关闭"
            @click="close"
          >
            <v-icon size="18">mdi-close</v-icon>
          </button>
        </header>

        <div class="kit-modal__body" :class="{ 'kit-modal__body--flush': flush }">
          <slot />
        </div>

        <footer v-if="$slots.footer" class="kit-modal__foot">
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.kit-modal-layer {
  position: fixed;
  inset: 0;
  z-index: 1800;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
}

.kit-modal-scrim {
  position: fixed;
  inset: 0;
  z-index: 0;
  background: rgba(0, 0, 0, 0.3);
  animation: kit-fade-in 140ms var(--kit-ease);
}

.kit-modal {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: min(92vh, 860px);
  border-radius: var(--kit-radius-xl);
  background: rgba(var(--kit-surface), var(--kit-popover-alpha, 1));
  backdrop-filter: blur(var(--kit-popover-blur, 0px)) saturate(var(--kit-glass-saturate, 1));
  -webkit-backdrop-filter: blur(var(--kit-popover-blur, 0px)) saturate(var(--kit-glass-saturate, 1));
  border: 1px solid var(--kit-border-strong);
  box-shadow: var(--kit-shadow-lg);
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  animation: kit-pop-in 160ms var(--kit-ease);
}

.kit-modal__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--kit-divider);
}

.kit-modal__titles {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 auto;
}

.kit-modal__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.kit-modal__icon {
  color: rgb(var(--v-theme-primary));
  flex: none;
}

.kit-modal__title {
  margin: 0;
  font-size: var(--kit-text-title);
  font-weight: 600;
  line-height: 1.35;
  color: rgb(var(--v-theme-on-surface));
}

.kit-modal__sub {
  margin: 0;
  font-size: var(--kit-text-caption);
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
}

.kit-modal__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: var(--kit-radius-md);
  background: transparent;
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
  cursor: pointer;
  transition: background-color var(--kit-dur-fast) var(--kit-ease);
}

.kit-modal__close:hover {
  background: var(--kit-control-bg-hover);
  color: rgb(var(--v-theme-on-surface));
}

.kit-modal__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
  min-height: 0;
  flex: 1 1 auto;
}

.kit-modal__body--flush {
  padding: 0;
  gap: 0;
  overflow: hidden;
}

.kit-modal__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--kit-divider);
}

@keyframes kit-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes kit-pop-in {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
