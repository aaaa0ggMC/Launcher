<script setup lang="ts">
/**
 * KitSelect —— 统一自研下拉选择器。
 *
 * 与 KitTextField / KitButton / KitNumberStepper 100% 共享同一表面与圆角体系，
 * 浮层菜单通过 Teleport + useAnchor 精准定位，支持键盘导航（↑/↓/Enter/Esc）、
 * 截断揭示（KitTruncated）与 Vuetify items / item-title / item-value 写法兼容。
 */
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, watch, type StyleValue } from 'vue'
import { mapSelectOptions, type SelectOption } from '../composables/select-options'
import { useAnchor } from '../composables/useAnchor'
import { useKitSurface } from '../composables/useKitSurface'
import { resolveDensity, useKitDensity } from '../layout/density'
import type { KitAlign } from '../layout/align'
import KitTruncated from './KitTruncated.vue'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** 尺寸档：sm / inline = 32px，md / input = 38px，lg = 44px */
  size?: 'sm' | 'md' | 'lg' | 'inline' | 'input'
  modelValue?: unknown
  items?: readonly unknown[]
  label?: string
  placeholder?: string
  disabled?: boolean
  align?: KitAlign
}>()

const emit = defineEmits<{ 'update:modelValue': [unknown] }>()

const attrs = useAttrs()
useKitSurface()

const triggerEl = ref<HTMLElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const open = ref(false)
const focusedIdx = ref(-1)

const sizeClass = computed(() => {
  if (props.size === 'sm' || props.size === 'md' || props.size === 'lg') return props.size
  const d = resolveDensity(props.size, useKitDensity())
  return d === 'inline' ? 'sm' : 'md'
})

const itemTitleKey = computed(() => String(attrs['item-title'] ?? 'title'))
const itemValueKey = computed(() => String(attrs['item-value'] ?? 'value'))

const options = computed<SelectOption[]>(() =>
  mapSelectOptions(props.items, itemTitleKey.value, itemValueKey.value)
)

const current = computed(() => options.value.find((o) => o.value === props.modelValue))

const { place } = useAnchor(triggerEl, menuEl, {
  placement: 'bottom-start',
  active: open
})

const menuWidth = ref(200)

const menuStyle = computed(() => ({
  minWidth: `${Math.max(180, menuWidth.value)}px`
}))

const rootStyle = computed(() => ({
  '--kit-field-align': props.align ?? 'center'
}))

function toggle(): void {
  if (props.disabled) return
  if (open.value) {
    close()
    return
  }
  if (triggerEl.value) {
    menuWidth.value = Math.round(triggerEl.value.getBoundingClientRect().width)
  }
  const idx = options.value.findIndex((o) => o.value === props.modelValue)
  focusedIdx.value = idx >= 0 ? idx : 0
  open.value = true
  void nextTick(() => {
    place()
    menuEl.value?.focus({ preventScroll: true })
  })
}

function close(): void {
  open.value = false
}

function pick(v: unknown): void {
  emit('update:modelValue', v)
  open.value = false
  triggerEl.value?.focus()
}

function onKeydown(ev: KeyboardEvent): void {
  if (props.disabled) return
  if (!open.value) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault()
      toggle()
    }
    return
  }
  if (ev.key === 'Escape') {
    ev.preventDefault()
    close()
    triggerEl.value?.focus()
  } else if (ev.key === 'ArrowDown') {
    ev.preventDefault()
    if (options.value.length) focusedIdx.value = (focusedIdx.value + 1) % options.value.length
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault()
    if (options.value.length)
      focusedIdx.value = (focusedIdx.value - 1 + options.value.length) % options.value.length
  } else if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault()
    const opt = options.value[focusedIdx.value]
    if (opt) pick(opt.value)
  }
}

function onDocPointerDown(ev: PointerEvent): void {
  const target = ev.target as Node | null
  if (!target) return
  if (triggerEl.value?.contains(target) || menuEl.value?.contains(target)) return
  close()
}

watch(open, (v) => {
  if (typeof document === 'undefined') return
  if (v) document.addEventListener('pointerdown', onDocPointerDown, true)
  else document.removeEventListener('pointerdown', onDocPointerDown, true)
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', onDocPointerDown, true)
  }
})
</script>

<template>
  <div class="kit-select-wrap" :class="attrs.class" :style="[rootStyle, attrs.style as StyleValue]">
    <label v-if="label" class="kit-select__label">{{ label }}</label>
    <button
      ref="triggerEl"
      type="button"
      role="combobox"
      class="kit-control kit-select"
      :class="[
        `kit-select--${sizeClass}`,
        sizeClass === 'sm' ? 'kit-control--inline' : undefined,
        {
          'kit-select--open': open,
          'kit-select--disabled': disabled,
          'kit-select--placeholder': !current
        }
      ]"
      :disabled="disabled"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :aria-label="(attrs['aria-label'] as string) ?? label ?? undefined"
      @click="toggle"
      @keydown="onKeydown"
    >
      <KitTruncated v-if="current" class="kit-select__value" :text="current.title">
        {{ current.title }}
      </KitTruncated>
      <span v-else class="kit-select__placeholder">{{ placeholder || '请选择' }}</span>
      <v-icon class="kit-select__chevron" :class="{ 'kit-select__chevron--open': open }" size="16">
        mdi-chevron-down
      </v-icon>
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        ref="menuEl"
        role="listbox"
        tabindex="-1"
        class="kit-popover kit-select-menu"
        :style="menuStyle"
        :aria-label="(attrs['aria-label'] as string) ?? label ?? undefined"
        @keydown="onKeydown"
      >
        <template v-if="options.length">
          <button
            v-for="(o, idx) in options"
            :key="String(o.value)"
            type="button"
            role="option"
            class="kit-select-option"
            :class="{
              'kit-select-option--selected': o.value === modelValue,
              'kit-select-option--focused': idx === focusedIdx
            }"
            :aria-selected="o.value === modelValue"
            @mouseenter="focusedIdx = idx"
            @click="pick(o.value)"
          >
            <KitTruncated class="kit-select-option__label" :text="o.title">{{
              o.title
            }}</KitTruncated>
            <v-icon v-if="o.value === modelValue" class="kit-select-option__check" size="16">
              mdi-check
            </v-icon>
          </button>
        </template>
        <div v-else class="kit-select-empty">暂无选项</div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.kit-select-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  min-width: 0;
}

.kit-select__label {
  font-size: var(--kit-text-xs);
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface-variant), 0.92);
  line-height: 1.3;
}

.kit-select {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-width: 0;
  margin: 0;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-control-border);
  color: rgb(var(--v-theme-on-surface));
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-select--sm {
  height: var(--kit-h-sm);
  min-height: var(--kit-h-sm);
  padding: 0 9px 0 10px;
  font-size: var(--kit-text-sm);
}

.kit-select--md {
  height: var(--kit-h-md);
  min-height: var(--kit-h-md);
  padding: 0 10px 0 12px;
  font-size: var(--kit-text-base);
}

.kit-select--lg {
  height: var(--kit-h-lg);
  min-height: var(--kit-h-lg);
  padding: 0 12px 0 14px;
  font-size: var(--kit-text-md);
}

.kit-select:hover:not(:disabled) {
  background: var(--kit-control-bg-hover);
  border-color: var(--kit-control-border-hover);
}

.kit-select:focus-visible,
.kit-select--open {
  outline: none;
  background: rgba(var(--kit-surface), 0.72);
  border-color: rgb(var(--v-theme-primary));
  box-shadow: var(--kit-focus-ring);
}

.kit-select--disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.kit-select__value {
  flex: 1 1 auto;
  min-width: 0;
}

.kit-select__placeholder {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  color: rgba(var(--v-theme-on-surface-variant), 0.6);
}

.kit-select__chevron {
  flex: none;
  color: rgba(var(--v-theme-on-surface-variant), 0.78);
  transition: transform var(--kit-dur-fast) var(--kit-ease);
}

.kit-select__chevron--open {
  transform: rotate(180deg);
  color: rgb(var(--v-theme-primary));
}
</style>
