<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { KitDivider, useKitSurface } from '@ui/kit'
import type { MessageMenuItem, MessageMenuRequest } from './message-menu'

const props = defineProps<{
  request: MessageMenuRequest | null
  items: MessageMenuItem[]
}>()

const emit = defineEmits<{
  (e: 'select', key: string): void
  (e: 'close'): void
}>()

useKitSurface()

const menuStyle = computed(() => {
  if (!props.request) return undefined
  const maxW = 240
  const maxH = 380
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const left = Math.max(8, Math.min(props.request.x, vw - maxW - 8))
  const top = Math.max(8, Math.min(props.request.y, vh - maxH - 8))
  return { left: `${left}px`, top: `${top}px` }
})

function onKeydown(ev: KeyboardEvent): void {
  if (props.request && ev.key === 'Escape') {
    ev.preventDefault()
    emit('close')
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="request"
      class="message-menu-backdrop"
      @click="emit('close')"
      @contextmenu.prevent="emit('close')"
    >
      <div class="message-menu kit-popover" :style="menuStyle" role="menu" @click.stop>
        <template v-for="item in items" :key="item.key">
          <KitDivider v-if="item.divider" class="my-1" />
          <button
            type="button"
            class="message-menu-item"
            :class="{ 'is-danger': item.danger }"
            :disabled="item.disabled"
            role="menuitem"
            @click="emit('select', item.key)"
          >
            <v-icon v-if="item.icon" size="18">{{ item.icon }}</v-icon>
            <span class="message-menu-label">{{ item.label }}</span>
          </button>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.message-menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2500;
}

/*
 * 插件操作（朗读等）注进来后菜单会变长：封顶 + 内部滚动，
 * 不遮住半屏。高度用 --app-vh（手机上 100vh 比可见区域高，见 viewport.ts）。
 */
.message-menu {
  position: fixed;
  min-width: 180px;
  max-width: 260px;
  max-height: min(380px, calc(var(--app-vh, 100vh) * 0.5));
  overflow-y: auto;
  padding: 6px;
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.25);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.message-menu-item {
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.875rem;
  line-height: 1.35;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  cursor: pointer;
}

.message-menu-item:hover:not(:disabled) {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.message-menu-item.is-danger {
  color: rgb(var(--v-theme-error));
}

.message-menu-item:disabled {
  opacity: 0.45;
  cursor: default;
}

.message-menu-label {
  flex: 1 1 auto;
  min-width: 0;
}
</style>
