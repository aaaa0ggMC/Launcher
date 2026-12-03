import { onScopeDispose, readonly, ref, type DeepReadonly, type Ref } from 'vue'
import { BREAKPOINTS, narrowQuery } from '../layout/tokens'

/**
 * 表面材质系统（@ui/kit 唯一表面真理源），支持三级自动退化链（毛玻璃优先）：
 *
 *   blur（毛玻璃模糊，默认优先） → translucent（纯半透明，关模糊抬高底色保可读） → solid（完全实心）
 *
 * 退化依据（全部跟随全局设置与系统环境，零硬编码）：
 *   1. `window.fuseAlpha >= 0.995` 或系统 `prefers-reduced-transparency: reduce`
 *      → 直接退化为 `solid`（alpha = 1，blur = 0px，saturate = 1）；
 *   2. `window.blur === 'off'`，或 `window.blur === 'auto'` 且处于窄屏（≤720px）
 *      → 退化为 `translucent`（blur = 0px，卡片 alpha 抬高到 ≥0.88，浮层 ≥0.95，防止无模糊时花纹干扰文字）；
 *   3. 其余情况（包含 `window.fuseBlur === 0` 仅保持背景壁纸清晰不糊）
 *      → `blur` 档（毛玻璃优先：卡片柔和半透明 + 14~24px 模糊、浮层 20~28px 模糊 + 1.25 饱和度增益）。
 */

export type KitSurfaceTier = 'blur' | 'translucent' | 'solid'

export interface SurfaceResolveInput {
  fuseAlpha?: unknown
  fuseBlur?: unknown
  blur?: unknown
  narrow?: boolean
  reducedTransparency?: boolean
}

export interface ResolvedSurfaceMaterial {
  tier: KitSurfaceTier
  /** 卡片 / 分区表面不透明度 */
  alpha: number
  /** 浮层 / 菜单表面不透明度 */
  popoverAlpha: number
  /** 卡片 / 分区模糊半径（px） */
  blur: number
  /** 浮层 / 菜单模糊半径（px） */
  popoverBlur: number
  /** 背景饱和度增益（blur 档增强毛玻璃通透感，其余为 1） */
  saturate: number
}

function num(v: unknown, dflt: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : dflt
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

/** 纯函数：根据全局窗口配置与视口/系统偏好计算当前材质档与 CSS 参数 */
export function resolveSurfaceMaterial(input: SurfaceResolveInput): ResolvedSurfaceMaterial {
  const rawAlpha = clamp(num(input.fuseAlpha, 1), 0, 1)
  const rawBlur = Math.max(0, num(input.fuseBlur, 0))
  const blurMode = input.blur === 'off' || input.blur === 'auto' ? input.blur : 'on'

  // 档 3：实心（配置为不透明，或系统偏好降低透明度）
  if (input.reducedTransparency || rawAlpha >= 0.995) {
    return { tier: 'solid', alpha: 1, popoverAlpha: 1, blur: 0, popoverBlur: 0, saturate: 1 }
  }

  // 档 2：半透明（显式关闭模糊 / 窄屏 auto 省电；fuseBlur=0 仅控制壁纸，不降级 UI 毛玻璃）
  const blurDisabled = blurMode === 'off' || (blurMode === 'auto' && Boolean(input.narrow))
  if (blurDisabled) {
    return {
      tier: 'translucent',
      alpha: Number(Math.max(rawAlpha, 0.88).toFixed(3)),
      popoverAlpha: Number(Math.max(rawAlpha, 0.95).toFixed(3)),
      blur: 0,
      popoverBlur: 0,
      saturate: 1
    }
  }

  // 档 1：毛玻璃模糊（默认优先）
  return {
    tier: 'blur',
    alpha: Number(clamp(rawAlpha * 0.88, 0.56, 0.86).toFixed(3)),
    popoverAlpha: Number(clamp(Math.max(rawAlpha, 0.78), 0.78, 0.88).toFixed(3)),
    blur: rawBlur > 0 ? Math.round(clamp(rawBlur, 14, 24)) : 18,
    popoverBlur: rawBlur > 0 ? Math.round(clamp(rawBlur, 20, 28)) : 24,
    saturate: 1.25
  }
}

const currentTier = ref<KitSurfaceTier>('solid')
let installed = false
let refCount = 0
let unsubConfig: (() => void) | null = null
let mqNarrow: MediaQueryList | null = null
let mqReduceTrans: MediaQueryList | null = null
let lastWinCfg: { fuseAlpha?: unknown; fuseBlur?: unknown; blur?: unknown } = {}

function write(mat: ResolvedSurfaceMaterial): void {
  currentTier.value = mat.tier
  if (typeof document === 'undefined') return
  const html = document.documentElement
  html.dataset.kitSurface = mat.tier
  const root = html.style
  root.setProperty('--kit-glass-alpha', String(mat.alpha))
  root.setProperty('--kit-glass-blur', `${mat.blur}px`)
  root.setProperty('--kit-popover-alpha', String(mat.popoverAlpha))
  root.setProperty('--kit-popover-blur', `${mat.popoverBlur}px`)
  root.setProperty('--kit-glass-saturate', String(mat.saturate))
  root.setProperty('--kit-surface', 'var(--v-theme-surface)')
  root.setProperty('--kit-surface-variant', 'var(--v-theme-surface-variant)')
  root.setProperty('--kit-border', 'rgba(var(--v-theme-on-surface), 0.11)')
  root.setProperty('--kit-border-strong', 'rgba(var(--v-theme-on-surface), 0.2)')
  root.setProperty('--kit-divider', 'rgba(var(--v-theme-on-surface), 0.08)')
}

function recompute(): void {
  write(
    resolveSurfaceMaterial({
      fuseAlpha: lastWinCfg.fuseAlpha,
      fuseBlur: lastWinCfg.fuseBlur,
      blur: lastWinCfg.blur,
      narrow: mqNarrow?.matches ?? false,
      reducedTransparency: mqReduceTrans?.matches ?? false
    })
  )
}

async function applyFromConfig(): Promise<void> {
  try {
    const cfg = (await window.cockpit.getConfig()) as {
      window?: { fuseAlpha?: unknown; fuseBlur?: unknown; blur?: unknown }
    } | null
    lastWinCfg = cfg?.window ?? {}
    recompute()
  } catch {
    // 读不到配置时保持默认实心
  }
}

/** 安装一次：写默认值 + 读配置 + 订阅配置/视口/系统偏好变化 */
export function installKitSurface(): void {
  if (typeof document === 'undefined') return
  if (!installed) {
    installed = true
    write({ tier: 'solid', alpha: 1, popoverAlpha: 1, blur: 0, popoverBlur: 0, saturate: 1 })
    if (typeof window.matchMedia === 'function') {
      mqNarrow = window.matchMedia(narrowQuery(BREAKPOINTS.narrow))
      mqReduceTrans = window.matchMedia('(prefers-reduced-transparency: reduce)')
      mqNarrow.addEventListener('change', recompute)
      mqReduceTrans.addEventListener('change', recompute)
    }
    void applyFromConfig()
  }
  if (!unsubConfig && typeof window.cockpit?.on === 'function') {
    unsubConfig = window.cockpit.on('cockpit:config-changed', () => void applyFromConfig())
  }
}

/** 组件里调用：保证表面变量已就位，并返回当前生效材质档（blur / translucent / solid） */
export function useKitSurface(): { tier: DeepReadonly<Ref<KitSurfaceTier>> } {
  installKitSurface()
  refCount++
  onScopeDispose(() => {
    refCount = Math.max(0, refCount - 1)
    if (refCount === 0 && unsubConfig) {
      unsubConfig()
      unsubConfig = null
    }
  })
  return { tier: readonly(currentTier) }
}
