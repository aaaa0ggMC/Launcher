<script setup lang="ts">
defineOptions({ name: 'cockpit-ft' })

import {
  inject,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  provide,
  reactive,
  ref,
  watch
} from 'vue'
import type { Ref } from 'vue'
import { FtEngine } from './engine'
import { FtGestures } from './gestures'
import type { FtGestureIntent } from './gestures'
import { FtScene, paletteFromTheme } from './scene'
import type { FtUiState, FtVector } from './types'
import { useTheme } from 'vuetify'
import { translate } from '@ui/i18n'
import { KitButton, KitTitle, useKitSurface } from '@ui/kit'
import InfoPanel from './panels/InfoPanel.vue'
import ControlsPanel from './panels/ControlsPanel.vue'
import VectorsPanel from './panels/VectorsPanel.vue'
import SamplesPanel from './panels/SamplesPanel.vue'
import type { FtPresetMeta } from './panels/SamplesPanel.vue'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
useKitSurface()

/** Current Vuetify scheme — used to theme the canvas palette. */
const vuetifyTheme = useTheme()

function syncPalette(): void {
  const colors = vuetifyTheme.global.current.value.colors as Record<string, string>
  scene?.setPalette(paletteFromTheme(colors))
}

// ---------------------------------------------------------------------------
// Reactive UI state — panels mutate this; watchers push it into engine/scene.
// ---------------------------------------------------------------------------
const state = reactive<FtUiState>({
  running: true,
  mode: '2d',
  follow: false,
  neon: false,
  show: { coords: true, cover: false, vectors: true, track: true, final: true },
  runSpeed: 1,
  verticesLimit: 4096,
  fps: 0,
  maxFps: 0,
  time: 0,
  vectorCount: 0,
  trackCount: 0,
  tip: { x: 0, y: 0, z: 0 },
  zoom: 1,
  currentPreset: '',
  vectors: []
})

const collapsed = ref(false)
const openSections = ref<string[]>(['info', 'controls'])

function toggleSection(id: string): void {
  const idx = openSections.value.indexOf(id)
  if (idx >= 0) openSections.value.splice(idx, 1)
  else openSections.value.push(id)
}
const presets = ref<FtPresetMeta[]>([])
const presetLoading = ref(false)

provide('ft:state', state)
provide('ft:presets', presets)
provide('ft:presetLoading', presetLoading)
provide('ft:loadPreset', loadPreset)
provide('ft:applyVectors', applyVectors)

const hostRef = ref<HTMLElement | null>(null)
let engine: FtEngine | null = null
let scene: FtScene | null = null
let raf = 0
let last = 0
let lastTick = 0
let fpsCount = 0
let fpsStart = 0
let statsLast = 0
let watchdog: number | null = null
let currentChain: ReturnType<FtEngine['computeChain']> | null = null
let ro: ResizeObserver | null = null

/**
 * Touch-only toggle: when on, a single-finger drag ROTATES the view (3D)
 * instead of panning, so orbiting is reachable without a right mouse button.
 * In-memory only (not persisted) — the toolbar shows it in 3D.
 */
const touchRotate = ref(false)
/** Per-pointer gesture state machine (pure logic lives in ./gestures). */
let gestures: FtGestures | null = null

// ---------------------------------------------------------------------------
// Preset loading (CLI-first: goes through the main-process command registry)
// ---------------------------------------------------------------------------
/**
 * Replace the vector set and redraw from scratch: reset sim time, clear the
 * track, recompute the chain and reframe the camera. Shared by preset loading
 * and the vectors editor (update / load-file).
 */
function applyVectors(
  vectors: FtVectorLike[],
  opts?: { runSpeed?: number; verticesLimit?: number }
): void {
  if (!engine || !scene) return
  const limit = opts?.verticesLimit ?? state.verticesLimit
  engine.setVectors(vectors)
  if (opts?.runSpeed !== undefined) engine.runSpeed = opts.runSpeed
  engine.verticesLimit = limit
  engine.running = state.running
  scene.setVectors(vectors, limit)

  state.vectors = vectors as FtVector[]
  state.vectorCount = vectors.length
  state.verticesLimit = limit
  if (opts?.runSpeed !== undefined) state.runSpeed = opts.runSpeed
  state.currentPreset = ''
  state.time = 0
  state.trackCount = 0
  state.tip = { x: 0, y: 0, z: 0 }

  engine.clearTrack()
  currentChain = engine.computeChain()
  scene.update(currentChain)
  scene.updateTrack(engine.track, 0)
  scene.resetView()
}

async function loadPreset(name: string): Promise<void> {
  if (!engine || !scene) return
  presetLoading.value = true
  try {
    const res = (await window.cockpit.command('ft.load', { name, mode: state.mode })) as {
      vectors?: FtVectorLike[]
      runSpeed?: number
      verticesLimit?: number
    } | null
    if (!res || !Array.isArray(res.vectors)) return
    applyVectors(res.vectors, { runSpeed: res.runSpeed, verticesLimit: res.verticesLimit })
    state.currentPreset = name
  } finally {
    presetLoading.value = false
  }
}

interface FtVectorLike {
  x: number
  y: number
  z?: number
  secperRound: number
  secperRoundX?: number
}

// ---------------------------------------------------------------------------
// Render loop
// ---------------------------------------------------------------------------
/**
 * Advance one simulation frame and draw it. Everything that must happen every
 * frame lives here so BOTH the rAF chain and the stall watchdog can drive it.
 */
function step(now: number): void {
  if (!engine || !scene) return
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05)
  last = now
  const chain = engine.step(dt)
  if (chain) {
    currentChain = chain
    scene.update(chain)
    scene.updateTrack(engine.track, engine.time)
  }
  scene.render()
  lastTick = now

  fpsCount++
  if (now - fpsStart >= 1000) {
    state.fps = Math.round((fpsCount * 1000) / (now - fpsStart))
    if (state.fps > state.maxFps) state.maxFps = state.fps
    fpsCount = 0
    fpsStart = now
  }
  if (now - statsLast >= 250) {
    statsLast = now
    state.time = engine.time
    state.trackCount = engine.track.length
    if (currentChain) state.tip = { ...currentChain.tip }
    state.zoom = scene.getZoom()
  }
}

function tick(now: number): void {
  step(now)
  raf = requestAnimationFrame(tick)
}

function startLoop(): void {
  if (raf || watchdog) return
  last = performance.now()
  fpsStart = last
  statsLast = last
  lastTick = last
  raf = requestAnimationFrame(tick)
  // Watchdog: on some Wayland/Electron setups `requestAnimationFrame` can be
  // throttled to a standstill after the window has been occluded or idle for a
  // long time, silently freezing any rAF-driven canvas (blank, no errors).
  // Whenever the rAF chain stops producing frames, drive `step` from a timer
  // so the scene keeps rendering (~30fps); as soon as rAF resumes it takes
  // over again.
  watchdog = window.setInterval(() => {
    if (raf && performance.now() - lastTick > 100) {
      step(performance.now())
    }
  }, 33)
}

function stopLoop(): void {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  if (watchdog !== null) window.clearInterval(watchdog)
  watchdog = null
}

/** Restart rendering when the window becomes visible again (also heals a
 *  stuck rAF loop — the visibility event re-arms the chain from scratch). */
function onVisibility(): void {
  if (document.visibilityState === 'visible') {
    startLoop()
    scene?.resize()
  } else {
    stopLoop()
  }
}
document.addEventListener('visibilitychange', onVisibility)

// ---------------------------------------------------------------------------
// Actions (also keyboard-triggered)
// ---------------------------------------------------------------------------
function repaint(): void {
  if (!engine || !scene) return
  engine.time = 0
  engine.clearTrack()
  state.time = 0
  state.trackCount = 0
  currentChain = engine.computeChain()
  scene.update(currentChain)
  scene.updateTrack(engine.track, 0)
}

function resetView(): void {
  scene?.resetView()
}

function toggleMode(): void {
  state.mode = state.mode === '3d' ? '2d' : '3d'
}

// ---------------------------------------------------------------------------
// Pointer / wheel interactions on the main view
//  - left drag        → pan along the camera's view plane (screen plane)
//  - right drag       → rotate the view direction (orbit) — 3D only
//  - one finger       → pan; orbit in 3D when the touch-rotate toggle is on
//  - two fingers      → centroid drag (orbit in 3D / pan in 2D) + pinch zoom
// All per-pointer bookkeeping (baselines, capture cleanup, 1→2→1 transitions)
// lives in ./gestures; it is pure and unit-tested.
// ---------------------------------------------------------------------------
function onWheel(e: WheelEvent): void {
  const factor = Math.pow(1.1, e.deltaY / 100)
  scene?.zoomBy(factor)
}

/** Lazily (re)create the gesture machine and point it at the live scene. */
function ensureGestures(): void {
  if (gestures) return
  gestures = new FtGestures({
    emit: (intent: FtGestureIntent) => {
      if (!scene) return
      if (intent.kind === 'pan') scene.panBy(intent.dx, intent.dy)
      else if (intent.kind === 'orbit') scene.orbitBy(intent.dx, intent.dy)
      else scene.zoomBy(intent.factor)
    },
    mode: () => state.mode,
    touchRotate: () => touchRotate.value
  })
}

function onPointerDown(e: PointerEvent): void {
  ensureGestures()
  gestures?.down({
    pointerId: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    button: e.button,
    pointerType: e.pointerType
  })
  // Capture this pointer on the host so a drag that wanders off the canvas
  // keeps tracking (each pointer gets its own capture — one global capture
  // cannot represent two fingers).
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {
    // Pointer already gone (fast flick): nothing to capture.
  }
}

function onPointerMove(e: PointerEvent): void {
  gestures?.move({
    pointerId: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    button: e.button,
    buttons: e.buttons,
    pointerType: e.pointerType
  })
}

function onPointerUp(e: PointerEvent): void {
  releaseCapture(e)
  gestures?.up(e.pointerId)
}

function onPointerCancel(e: PointerEvent): void {
  releaseCapture(e)
  gestures?.up(e.pointerId)
}

/** Capture was taken away (host re-rendered / another element grabbed it):
 *  drop that pointer's gesture instead of leaving it stuck. */
function onLostCapture(e: PointerEvent): void {
  gestures?.lostCapture(e.pointerId)
}

function releaseCapture(e: PointerEvent): void {
  const el = e.currentTarget as HTMLElement | null
  if (el?.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
onMounted(async () => {
  const host = hostRef.value
  if (!host) return
  if (engine && scene) return
  engine = new FtEngine()
  scene = new FtScene(host)
  syncPalette()

  // sync initial state into the scene
  scene.setOptions({
    showCoords: state.show.coords,
    showCover: state.show.cover,
    showVectors: state.show.vectors,
    showTrack: state.show.track,
    showFinal: state.show.final,
    neon: state.neon
  })
  scene.setMode(state.mode)
  scene.setFollow(state.follow)

  ro = new ResizeObserver(() => scene?.resize())
  ro.observe(host)

  ensureGestures()

  // Start the loop here as well (not only in onActivated) so a mount that the
  // keep-alive/transition layer fails to "activate" still steps the sim —
  // otherwise time stays 0.0s and the canvas stays blank. startLoop is guarded
  // against double-starting.
  startLoop()

  try {
    const meta = (await window.cockpit.command('ft.presets')) as FtPresetMeta[] | null
    if (Array.isArray(meta)) presets.value = meta
  } catch {
    // presets stay empty
  }
  await loadPreset('circle')
})

onActivated(() => {
  // If the cached instance survived an unmount/double-mount dance with its
  // scene disposed, rebuild it from scratch instead of freezing.
  if (!engine || !scene) void initScene()
  startLoop()
  // Re-measure after the browser has laid the re-inserted page out (the same
  // double-rAF pattern the dashboard uses for keep-alive re-entry); the canvas
  // must never be left at the 0×0 it had while the page was hidden.
  requestAnimationFrame(() => requestAnimationFrame(() => scene?.resize()))
})

onDeactivated(() => {
  stopLoop()
  // The page is leaving the screen: drop any half-finished gesture so a
  // cancelled pointer cannot keep panning when we come back.
  gestures?.reset()
})

onBeforeUnmount(() => {
  stopLoop()
  document.removeEventListener('visibilitychange', onVisibility)
  ro?.disconnect()
  gestures?.reset()
  gestures = null
  scene?.dispose()
  scene = null
  engine = null
})

/** (Re)create the engine + scene — used by onMounted and to heal a cached
 *  instance whose scene was disposed by an intermediate unmount. */
async function initScene(): Promise<void> {
  const host = hostRef.value
  if (!host || engine || scene) return
  engine = new FtEngine()
  scene = new FtScene(host)
  syncPalette()
  scene.setOptions({
    showCoords: state.show.coords,
    showCover: state.show.cover,
    showVectors: state.show.vectors,
    showTrack: state.show.track,
    showFinal: state.show.final,
    neon: state.neon
  })
  scene.setMode(state.mode)
  scene.setFollow(state.follow)
  ro = new ResizeObserver(() => scene?.resize())
  ro.observe(host)
  ensureGestures()
  await loadPreset(state.currentPreset || 'circle')
}

// ---------------------------------------------------------------------------
// State → engine/scene sync
// ---------------------------------------------------------------------------
watch(
  () => state.running,
  (v) => engine && (engine.running = v)
)
watch(
  () => state.runSpeed,
  (v) => engine && (engine.runSpeed = v)
)
watch(
  () => state.verticesLimit,
  (v) => {
    if (!engine || !scene) return
    engine.verticesLimit = v
    scene.setVerticesLimit(v)
  }
)
watch(
  () => state.mode,
  (m) => scene?.setMode(m)
)
watch(
  () => state.follow,
  (f) => scene?.setFollow(f)
)
watch(
  () => state.neon,
  (n) => scene?.setOptions({ neon: n })
)
watch(
  () => vuetifyTheme.global.name.value,
  () => syncPalette()
)
watch(
  () => state.show,
  (s) =>
    scene?.setOptions({
      showCoords: s.coords,
      showCover: s.cover,
      showVectors: s.vectors,
      showTrack: s.track,
      showFinal: s.final
    }),
  { deep: true }
)

/** Export the current simulation config (state + vector set) as markdown. */
function toMarkdown(): string {
  const lines: string[] = [t('ft.mdHeading')]
  const status = state.running ? t('ft.info.running') : t('ft.info.paused')
  lines.push(
    `- ${t('ft.info.status')}: **${status}** · ${t('ft.info.mode')}: ${state.mode} · ${t('ft.info.zoom')}: ${state.zoom.toFixed(2)}`
  )
  lines.push(
    `- ${t('ft.info.time')}: ${state.time.toFixed(2)}s · ${t('ft.info.vectors')}: ${state.vectorCount} · ${t('ft.info.points')}: ${state.trackCount} · FPS: ${state.fps}`
  )
  if (state.tip) {
    const tip =
      state.mode === '3d'
        ? `(${state.tip.x.toFixed(3)}, ${state.tip.y.toFixed(3)}, ${state.tip.z.toFixed(3)})`
        : `(${state.tip.x.toFixed(3)}, ${state.tip.y.toFixed(3)})`
    lines.push(`- ${t('ft.info.tip')}: ${tip}`)
  }
  if (state.currentPreset) {
    lines.push(`- ${t('ft.mdPreset')}: ${state.currentPreset}`)
  }
  lines.push('', `### ${t('ft.mdVectors')} (${state.vectors.length})`)
  if (state.vectors.length === 0) {
    lines.push(`- ${t('ft.edit.empty')}`)
    return lines.join('\n')
  }
  state.vectors.forEach((v, i) => {
    const x = Number(v.x.toFixed(3))
    const y = Number(v.y.toFixed(3))
    const z = v.z === undefined ? '' : `, z: \`${Number(v.z.toFixed(3))}\``
    const az = v.secperRound ? `T_φ: ${v.secperRound}s/${t('ft.mdPerRound')}` : ''
    const pol = v.secperRoundX ? `T_θ: ${v.secperRoundX}s/${t('ft.mdPerRound')}` : ''
    const periods = [az, pol].filter(Boolean).join(' · ') || t('ft.mdStatic')
    // θ₀/φ₀ = initial position on the sphere; show only when genuinely 3D
    const zz = v.z ?? 0
    const len = Math.hypot(v.x, v.y, zz)
    const theta0 = len > 0 ? Math.acos(Math.min(1, Math.max(-1, zz / len))) * (180 / Math.PI) : 90
    const phi0 = (Math.atan2(v.y, v.x) * 180) / Math.PI
    const pos = zz ? ` · θ₀: ${Number(theta0.toFixed(1))}° φ₀: ${Number(phi0.toFixed(1))}°` : ''
    lines.push(`- **${i + 1}** — x: \`${x}\`, y: \`${y}\`${z} · ${periods}${pos}`)
  })
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <div class="ft-root" :class="{ 'ft-root--collapsed': collapsed }">
    <div
      ref="hostRef"
      class="ft-host"
      @wheel.prevent="onWheel"
      @pointerdown.prevent="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @lostpointercapture="onLostCapture"
      @contextmenu.prevent
    />

    <!-- top-left floating toolbar -->
    <div class="ft-toolbar kit-surface">
      <KitButton
        icon-only
        size="sm"
        :variant="state.running ? 'tonal' : 'secondary'"
        :icon="state.running ? 'mdi-pause' : 'mdi-play'"
        :title="state.running ? t('ft.ctrl.pause') : t('ft.ctrl.play')"
        @click="state.running = !state.running"
      />
      <KitButton
        icon-only
        size="sm"
        variant="secondary"
        icon="mdi-eraser"
        :title="t('ft.ctrl.repaint')"
        @click="repaint"
      />
      <KitButton
        icon-only
        size="sm"
        variant="secondary"
        icon="mdi-crosshairs-gps"
        :title="t('ft.ctrl.resetView')"
        @click="resetView"
      />
      <KitButton
        icon-only
        size="sm"
        :variant="state.follow ? 'tonal' : 'secondary'"
        :active="state.follow"
        icon="mdi-target"
        :title="t('ft.ctrl.follow')"
        @click="state.follow = !state.follow"
      />
      <KitButton
        icon-only
        size="sm"
        :variant="state.mode === '3d' ? 'tonal' : 'secondary'"
        :active="state.mode === '3d'"
        :icon="state.mode === '3d' ? 'mdi-cube' : 'mdi-square-rounded'"
        :title="t('ft.ctrl.mode3d')"
        @click="toggleMode"
      />
      <!-- touch-only escape hatch: orbit without a right mouse button (3D) -->
      <KitButton
        v-if="state.mode === '3d'"
        icon-only
        size="sm"
        :variant="touchRotate ? 'tonal' : 'secondary'"
        :active="touchRotate"
        icon="mdi-rotate-3d-variant"
        :aria-label="t('ft.ctrl.touchRotate', '触屏旋转')"
        :title="
          touchRotate
            ? t('ft.ctrl.touchRotateOn', '触屏旋转：开（单指拖动旋转视角）')
            : t('ft.ctrl.touchRotateOff', '触屏旋转：关（单指拖动平移，双指拖动旋转）')
        "
        @click="touchRotate = !touchRotate"
      />
    </div>

    <!-- right floating panel: collapses without affecting the main view -->
    <aside class="ft-panel kit-surface" :class="{ 'ft-panel--collapsed': collapsed }">
      <div class="ft-panel__head">
        <KitTitle v-if="!collapsed" level="sub">{{ t('ft.panelTitle') }}</KitTitle>
        <KitButton
          icon-only
          size="sm"
          variant="secondary"
          :icon="collapsed ? 'mdi-chevron-left' : 'mdi-chevron-right'"
          :title="collapsed ? t('ft.panelExpand') : t('ft.panelCollapse')"
          @click="collapsed = !collapsed"
        />
      </div>

      <div v-if="!collapsed" class="ft-panel__body">
        <div class="ft-accordion">
          <button
            type="button"
            class="ft-acc-btn"
            :aria-expanded="openSections.includes('info')"
            @click="toggleSection('info')"
          >
            <v-icon size="18" color="primary">mdi-information-outline</v-icon>
            <span class="flex-grow-1 text-left">{{ t('ft.section.info') }}</span>
            <v-icon size="16">{{
              openSections.includes('info') ? 'mdi-chevron-up' : 'mdi-chevron-down'
            }}</v-icon>
          </button>
          <div v-if="openSections.includes('info')" class="ft-acc-body">
            <InfoPanel />
          </div>
        </div>

        <div class="ft-accordion">
          <button
            type="button"
            class="ft-acc-btn"
            :aria-expanded="openSections.includes('controls')"
            @click="toggleSection('controls')"
          >
            <v-icon size="18" color="primary">mdi-tune-variant</v-icon>
            <span class="flex-grow-1 text-left">{{ t('ft.section.controls') }}</span>
            <v-icon size="16">{{
              openSections.includes('controls') ? 'mdi-chevron-up' : 'mdi-chevron-down'
            }}</v-icon>
          </button>
          <div v-if="openSections.includes('controls')" class="ft-acc-body">
            <ControlsPanel @repaint="repaint" @reset-view="resetView" />
          </div>
        </div>

        <div class="ft-accordion">
          <button
            type="button"
            class="ft-acc-btn"
            :aria-expanded="openSections.includes('vectors')"
            @click="toggleSection('vectors')"
          >
            <v-icon size="18" color="primary">mdi-vector-polyline</v-icon>
            <span class="flex-grow-1 text-left">{{ t('ft.section.vectors') }}</span>
            <v-icon size="16">{{
              openSections.includes('vectors') ? 'mdi-chevron-up' : 'mdi-chevron-down'
            }}</v-icon>
          </button>
          <div v-if="openSections.includes('vectors')" class="ft-acc-body">
            <VectorsPanel />
          </div>
        </div>

        <div class="ft-accordion">
          <button
            type="button"
            class="ft-acc-btn"
            :aria-expanded="openSections.includes('samples')"
            @click="toggleSection('samples')"
          >
            <v-icon size="18" color="primary">mdi-shape-outline</v-icon>
            <span class="flex-grow-1 text-left">{{ t('ft.section.samples') }}</span>
            <v-icon size="16">{{
              openSections.includes('samples') ? 'mdi-chevron-up' : 'mdi-chevron-down'
            }}</v-icon>
          </button>
          <div v-if="openSections.includes('samples')" class="ft-acc-body">
            <SamplesPanel />
          </div>
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.ft-root {
  /* The shell wrapper only carries a `min-height`, so `height: 100%` cannot
     resolve and the page collapses to `min-height` — clipping the right panel.
     Pin to the viewport like cli/View.vue: 100vh − appbar 64px − container 32px. */
  position: relative;
  height: calc(var(--app-vh) - 96px);
  min-height: 320px;
  width: 100%;
  overflow: hidden;
}

.ft-host {
  /* Reserves the docked panel on the right, so the scene canvas is exactly the
     visible area and the origin stays dead-center — never covered by the UI. */
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  right: 336px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
}

.ft-root--collapsed .ft-host {
  right: 72px;
}

.ft-host:active {
  cursor: grabbing;
}

/* top-left toolbar — matches the app's floating glass chrome */
.ft-toolbar {
  position: absolute;
  top: 12px;
  left: 12px;
  display: flex;
  gap: 6px;
  padding: 6px;
  border-radius: var(--kit-radius-lg);
}

/* right panel — docked beside the view (not floating), so the scene canvas
 * never gets covered and the origin stays centered in the visible area */
.ft-panel {
  position: absolute;
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: 312px;
  display: flex;
  flex-direction: column;
  border-radius: var(--kit-radius-lg);
  z-index: 5;
}

.ft-panel--collapsed {
  width: 48px;
  height: 48px;
  bottom: auto;
}

.ft-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  flex-shrink: 0;
}

.ft-panel--collapsed .ft-panel__head {
  justify-content: center;
  padding: 8px;
}

.ft-panel__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0 10px 12px;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.ft-panel__body::-webkit-scrollbar {
  display: none;
}

.ft-accordion + .ft-accordion {
  border-top: 1px solid var(--kit-divider);
}

.ft-acc-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 6px 4px;
  border: none;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font-size: var(--kit-text-body);
  font-weight: 500;
  cursor: pointer;
}

.ft-acc-body {
  padding: 4px 2px 12px;
}

/* ---------------------------------------------------------------------------
 * Narrow screens (≤720px): the docked right panel would eat ~80% of the width,
 * so it becomes a bottom sheet overlaying the canvas instead. The canvas keeps
 * its min-height and spans the full width below/above the sheet.
 * ------------------------------------------------------------------------ */
@media (max-width: 720px) {
  .ft-root {
    min-height: 220px;
  }

  /* canvas reclaims the width the panel used to reserve */
  .ft-host,
  .ft-root--collapsed .ft-host {
    right: 0;
    min-height: 220px;
  }

  .ft-panel {
    top: auto;
    left: 8px;
    right: 8px;
    bottom: 8px;
    width: auto;
    max-height: 45%;
    overflow-y: auto;
  }

  /* collapsed state must stay a small corner button, not inherit the sheet */
  .ft-panel--collapsed {
    top: 12px;
    left: auto;
    right: 12px;
    bottom: auto;
    width: 48px;
    height: 48px;
    max-height: none;
    overflow: visible;
  }
}
</style>
