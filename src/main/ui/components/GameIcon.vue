<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { normalizeSvgElement } from '@ui/kit'

/**
 * Renders an SVG icon by name. Sources, in priority order:
 *   1. curated sidebar set  (assets/icons, eager, tiny)
 *   2. game-icon-pack       (assets/game-icon-pack/svg, eager, no-padding/padding)
 * Icons use `fill="currentColor"` — color inherits from surrounding text color.
 *
 * Optical normalization (`optical`, default true) automatically re-centers each
 * SVG to its tight bounding box and balances visual weight (aspect ratio + ink
 * density) via viewBox rewriting so icons of varying shapes read as the same
 * visual size in sidebars, menus, and buttons.
 *
 * Usage: <GameIcon name="boss" :padding="true" :size="20" />
 */
interface GameIconProps {
  name: string
  padding?: boolean
  size?: number
  /** emoji shown when the icon name doesn't resolve (e.g. 😎) */
  fallback?: string
  /** 光学自动缩放与居中均衡（默认开启，消除不同 SVG 留白与体量差异） */
  optical?: boolean
}

const props = withDefaults(defineProps<GameIconProps>(), {
  padding: false,
  size: 20,
  optical: true
})

const curated = import.meta.glob('../assets/icons/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default'
}) as Record<string, string>

const pack = import.meta.glob('../assets/game-icon-pack/svg/**/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default'
}) as Record<string, string>

const raw = ref('')
const missing = ref(false)
const hostEl = ref<HTMLElement | null>(null)

function applyOptical(): void {
  if (!props.optical || !hostEl.value) return
  const svg = hostEl.value.querySelector('svg')
  if (svg) normalizeSvgElement(svg)
}

/** Resolve the SVG synchronously — both sources are in the bundle already. */
function resolve(): void {
  const name = props.name
  // 1. curated set (no padding variant)
  const curatedKey = Object.keys(curated).find((k) => k.endsWith(`/${name}.svg`))
  if (curatedKey) {
    raw.value = curated[curatedKey]
    missing.value = false
    return
  }
  // 2. game-icon-pack
  const folder = props.padding ? 'padding' : 'no-padding'
  const packKey = Object.keys(pack).find(
    (k) => k.includes(`/${folder}/`) && k.endsWith(`/${name}.svg`)
  )
  raw.value = packKey ? pack[packKey] : ''
  missing.value = !packKey
}

resolve()
onMounted(() => void nextTick(applyOptical))
watch(
  () => [props.name, props.padding, props.optical],
  () => {
    resolve()
    void nextTick(applyOptical)
  }
)
</script>

<template>
  <span v-if="raw" class="game-icon" :style="{ width: `${size}px`, height: `${size}px` }">
    <!-- eslint-disable-next-line vue/no-v-html -- build-time/lazy SVG assets, not user input -->
    <span ref="hostEl" v-html="raw" />
  </span>
  <span v-else-if="fallback" class="game-icon fallback" :style="{ fontSize: `${size - 2}px` }">
    {{ fallback }}
  </span>
  <span
    v-else-if="missing"
    class="game-icon"
    :style="{ width: `${size}px`, height: `${size}px` }"
  />
</template>

<style scoped>
.game-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  line-height: 0;
}

.game-icon > span {
  width: 100%;
  height: 100%;
  display: block;
}

.game-icon > span :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}

.fallback {
  line-height: 1;
}
</style>
