/**
 * 光学 SVG 归一化工具（Optical SVG Normalizer）。
 *
 * 解决「逻辑尺寸都是 20×20，但因为各 SVG 原始留白、长宽比、实心面积不同导致视觉大小千奇百怪」的问题：
 *   1. 通过 getBBox() 提取图形真实包围盒，消除各 SVG 参差不齐的原始留白并精准居中；
 *   2. 结合长边 L = max(w, h) 与几何均边 G = sqrt(w * h) 做长宽比阻尼补偿，让细长/扁平图标不再偏小；
 *   3. 可选离屏 32×32 Canvas 采样墨水覆盖率（inkDensity），对实心厚重块略收、细线条略提；
 *   4. 严格钳制最大占比 maxFill，确保任何图形绝不被裁边；
 *   5. 通过改写 SVG 的 viewBox 实现，100% 矢量无损，不破坏外部盒模型。
 */

export interface SvgBBox {
  x: number
  y: number
  width: number
  height: number
}

export interface OpticalViewBoxOptions {
  /** 标准方正图标占画布的视觉比例（默认 0.76） */
  targetFill?: number
  /** 允许的最大单边占比上限，防止细长图标被裁切（默认 0.94） */
  maxFill?: number
  /** 几何均边混合指数 α ∈ [0, 1]：0 = 纯按长边，1 = 纯按面积（默认 0.42） */
  aspectBalance?: number
  /** 图形在自身 bbox 内的墨水覆盖率 ∈ (0, 1]（不传则只做几何光学平衡） */
  inkDensity?: number
  /** 基准墨水密度（普通图标约 0.36） */
  refDensity?: number
  /** 墨水密度补偿阻尼指数（默认 0.16） */
  densityPower?: number
}

export interface OpticalViewBoxResult {
  x: number
  y: number
  size: number
  viewBox: string
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

/**
 * 纯函数：根据图形真实包围盒与可选墨水密度，计算光学均衡且精准居中的正方形 viewBox。
 */
export function computeOpticalViewBox(
  bbox: SvgBBox,
  opts: OpticalViewBoxOptions = {}
): OpticalViewBoxResult | null {
  const { x, y, width, height } = bbox
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null
  }

  const targetFill = opts.targetFill ?? 0.76
  const maxFill = opts.maxFill ?? 0.94
  const alpha = opts.aspectBalance ?? 0.42
  const refDensity = opts.refDensity ?? 0.36
  const densityPower = opts.densityPower ?? 0.16

  const longest = Math.max(width, height)
  const geomMean = Math.sqrt(width * height)

  // 1. 几何光学跨度：长边与面积几何均值的加权折中
  const effectiveSpan = Math.pow(longest, 1 - alpha) * Math.pow(geomMean, alpha)

  // 2. 墨水体量微调：实心重块（inkDensity > ref）→ 略增大 viewBox（视觉收敛）；细线条 → 略缩小 viewBox（视觉提大）
  let weightFactor = 1
  if (
    typeof opts.inkDensity === 'number' &&
    Number.isFinite(opts.inkDensity) &&
    opts.inkDensity > 0.02
  ) {
    const raw = Math.pow(opts.inkDensity / refDensity, densityPower)
    weightFactor = clamp(raw, 0.88, 1.14)
  }

  // 3. 最终正方形 viewBox 边长，并保证长边占比不超过 maxFill（永不裁切）
  const idealBox = (effectiveSpan / targetFill) * weightFactor
  const minSafeBox = longest / maxFill
  const size = Math.max(idealBox, minSafeBox)

  // 4. 精准居中到图形包围盒中心
  const cx = x + width / 2
  const cy = y + height / 2
  const vx = cx - size / 2
  const vy = cy - size / 2

  const fmt = (n: number): string => Number(n.toFixed(3)).toString()
  return {
    x: vx,
    y: vy,
    size,
    viewBox: `${fmt(vx)} ${fmt(vy)} ${fmt(size)} ${fmt(size)}`
  }
}

/** 缓存每个 SVG 源码（按内容指纹）对应的光学 viewBox，避免重复测量 */
const viewBoxCache = new Map<string, string>()

function cacheKeyOf(svg: SVGSVGElement, opts: OpticalViewBoxOptions): string {
  const fill = opts.targetFill ?? 0.76
  const max = opts.maxFill ?? 0.94
  const body = svg.innerHTML
  return `${fill}:${max}:${body.length}:${body}`
}

/** 检测 SVG 内可能存在的描边半宽，避免 getBBox() 漏算 stroke 导致边缘微裁 */
function maxStrokePad(svg: SVGSVGElement): number {
  let pad = 0
  const nodes = svg.querySelectorAll('[stroke], [stroke-width]')
  for (const el of nodes) {
    const sw = Number.parseFloat(el.getAttribute('stroke-width') || '')
    if (Number.isFinite(sw) && sw > 0) pad = Math.max(pad, sw / 2)
  }
  return pad
}

/** 在 32×32 离屏 Canvas 上估算图形在其包围盒内的墨水覆盖率（异步、失败自动降级） */
async function measureInkDensity(svg: SVGSVGElement, bbox: SvgBBox): Promise<number | undefined> {
  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof Image === 'undefined'
  ) {
    return undefined
  }
  try {
    const sampleSize = 32
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('viewBox', `${bbox.x} ${bbox.y} ${bbox.width} ${bbox.height}`)
    clone.setAttribute('width', String(sampleSize))
    clone.setAttribute('height', String(sampleSize))
    clone.setAttribute('fill', '#000000')
    clone.style.color = '#000000'
    clone.removeAttribute('class')

    const markup = new XMLSerializer().serializeToString(clone)
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)

    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image()
        i.onload = () => res(i)
        i.onerror = rej
        i.src = url
      })

      const canvas = document.createElement('canvas')
      canvas.width = sampleSize
      canvas.height = sampleSize
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return undefined
      ctx.drawImage(img, 0, 0, sampleSize, sampleSize)
      const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data
      let alphaSum = 0
      const pixels = sampleSize * sampleSize
      for (let i = 3; i < data.length; i += 4) {
        alphaSum += data[i] / 255
      }
      const density = alphaSum / pixels
      return density > 0.02 ? density : undefined
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return undefined
  }
}

export interface NormalizeSvgOptions extends OpticalViewBoxOptions {
  /** 是否启用异步离屏 Canvas 墨水密度微调（默认 true） */
  measureInk?: boolean
}

/**
 * 对已挂载到 DOM 的 SVG 元素执行光学归一化：
 *   - 同步命中缓存或立即按 getBBox() 居中均衡（首帧无闪烁）；
 *   - 可选异步采样墨水密度，对大实心块/细线条做二次精细微调并缓存。
 */
export function normalizeSvgElement(
  svg: SVGSVGElement | null | undefined,
  opts: NormalizeSvgOptions = {}
): void {
  if (!svg || typeof svg.getBBox !== 'function') return

  const key = cacheKeyOf(svg, opts)
  const cached = viewBoxCache.get(key)
  if (cached) {
    svg.setAttribute('viewBox', cached)
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
    return
  }

  let rawBox: DOMRect
  try {
    rawBox = svg.getBBox()
  } catch {
    return
  }
  if (rawBox.width <= 0 || rawBox.height <= 0) return

  const pad = maxStrokePad(svg)
  const bbox: SvgBBox = {
    x: rawBox.x - pad,
    y: rawBox.y - pad,
    width: rawBox.width + pad * 2,
    height: rawBox.height + pad * 2
  }

  const syncRes = computeOpticalViewBox(bbox, opts)
  if (!syncRes) return

  svg.setAttribute('viewBox', syncRes.viewBox)
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')

  if (opts.measureInk === false) {
    viewBoxCache.set(key, syncRes.viewBox)
    return
  }

  void measureInkDensity(svg, bbox).then((inkDensity) => {
    const refined = computeOpticalViewBox(bbox, { ...opts, inkDensity })
    const finalVb = refined?.viewBox ?? syncRes.viewBox
    viewBoxCache.set(key, finalVb)
    if (svg.isConnected) {
      svg.setAttribute('viewBox', finalVb)
    }
  })
}

/** 清空缓存（测试用） */
export function clearOpticalSvgCache(): void {
  viewBoxCache.clear()
}
