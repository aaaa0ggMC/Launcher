import { onScopeDispose } from 'vue'

/**
 * 玻璃材质与表面变量（@ui/kit 唯一表面真理源）。
 *
 * 跟随全局外观配置（window.fuseAlpha / window.fuseBlur / window.blur）与 10 套主题配色
 * （--v-theme-*），确保所有卡片、控件、浮层在任意主题下都具备统一、克制、清晰的层级。
 */

const DEFAULTS = { alpha: 1, blur: 0 }

let installed = false
let refCount = 0
let unsub: (() => void) | null = null

function write(alpha: number, blur: number): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement.style
  root.setProperty('--kit-glass-alpha', String(alpha))
  root.setProperty('--kit-glass-blur', `${blur}px`)
  root.setProperty('--kit-surface', 'var(--v-theme-surface)')
  root.setProperty('--kit-surface-variant', 'var(--v-theme-surface-variant)')
  root.setProperty('--kit-border', 'rgba(var(--v-theme-on-surface), 0.11)')
  root.setProperty('--kit-border-strong', 'rgba(var(--v-theme-on-surface), 0.2)')
  root.setProperty('--kit-divider', 'rgba(var(--v-theme-on-surface), 0.08)')
}

function num(v: unknown, dflt: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : dflt
}

async function applyFromConfig(): Promise<void> {
  try {
    const cfg = (await window.cockpit.getConfig()) as {
      window?: { fuseAlpha?: unknown; fuseBlur?: unknown; blur?: unknown }
    } | null
    const win = cfg?.window ?? {}
    const alpha = num(win.fuseAlpha, DEFAULTS.alpha)
    const blurMode = win.blur
    const blurOff = blurMode === 'off' || blurMode === 'auto'
    write(alpha, blurOff ? 0 : num(win.fuseBlur, DEFAULTS.blur))
  } catch {
    // 读不到配置时保持默认实心 surface
  }
}

/** 安装一次：写默认值 + 读配置 + 订阅变化 */
export function installKitSurface(): void {
  if (typeof document === 'undefined') return
  if (!installed) {
    installed = true
    write(DEFAULTS.alpha, DEFAULTS.blur)
    void applyFromConfig()
  }
  if (!unsub && typeof window.cockpit?.on === 'function') {
    unsub = window.cockpit.on('cockpit:config-changed', () => void applyFromConfig())
  }
}

/** 组件里调用：保证表面变量已就位（引用计数，最后一个卸载时才退订） */
export function useKitSurface(): void {
  installKitSurface()
  refCount++
  onScopeDispose(() => {
    refCount = Math.max(0, refCount - 1)
    if (refCount === 0 && unsub) {
      unsub()
      unsub = null
    }
  })
}
