import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { GRID } from './layout/tokens'
import { fitScale, fitState } from './layout/fit'

/**
 * 控件层契约测试（统一设计系统版）。
 *
 * 钉住核心设计标准：
 *   1. 令牌自洽：网格基础单位 4px，所有高度令牌与间距阶成体系；
 *   2. 统一表面与控件槽：kit.css 定义完整 --kit-control-* / --kit-radius-* / --kit-h-* 令牌，
 *      且零 Vuetify 控件内部类补丁、零 :deep() 语法泄露；
 *   3. 80% 内容率算法（fitState / fitScale）不回归。
 */

const css = readFileSync(fileURLToPath(new URL('./kit.css', import.meta.url)), 'utf8')

test('控件层契约：设计令牌完整且自洽', () => {
  assert.equal(GRID.inputHeight % GRID.unit, 0, '输入档必须是单位的整数倍')
  assert.match(css, /--kit-h-sm:\s*32px/, '小档高度 32px')
  assert.match(css, /--kit-h-md:\s*38px/, '默认档高度 38px')
  assert.match(css, /--kit-h-lg:\s*44px/, '大档高度 44px')
  assert.match(css, /--kit-control-bg:/, '统一控件槽底色令牌')
  assert.match(css, /--kit-control-border:/, '统一控件槽边框令牌')
  assert.match(css, /--kit-focus-ring:/, '统一聚焦环令牌')
})

test('控件层契约：彻底脱离 Vuetify 控件内部样式补丁，根盒统一高度与表面变量', () => {
  assert.match(
    css,
    /\.kit-control \{[^}]*min-height: var\(--kit-h-md\)/,
    '根盒子默认使用 --kit-h-md'
  )
  assert.doesNotMatch(css, /\.kit-control \.v-field/, '不再依赖 Vuetify .v-field 补丁')
  assert.doesNotMatch(css, /\.kit-control \.v-slider/, '不再依赖 Vuetify .v-slider 补丁')
  assert.doesNotMatch(css, /\.kit-control \.v-switch/, '不再依赖 Vuetify .v-switch 补丁')
  assert.doesNotMatch(
    css,
    /\.kit-control--inline \{[^}]*border-bottom:/,
    'inline 根盒不再画突兀底线'
  )
})

test('控件层契约：玻璃表面与内容率变量都在用，且全局表无 :deep()', () => {
  assert.match(css, /rgba\(var\(--kit-surface\), var\(--kit-glass-alpha\)\)/, '表面吃玻璃变量')
  assert.match(css, /backdrop-filter: blur\(var\(--kit-glass-blur\)\)/, '模糊吃玻璃变量')
  assert.match(
    css,
    /calc\(var\(--kit-text-base\) \* var\(--kit-fit-scale, 1\)\)/,
    '字号吃内容率变量'
  )
  assert.doesNotMatch(css, /:deep\(/, 'kit.css 是全局表，不出现 :deep()')
})

test('useFitBox 的降档系数就是 fitScale（overflow 时压回 80%）', () => {
  const content = { width: 120, height: 20 }
  const container = { width: 100, height: 44 }
  assert.equal(fitState(content, container), 'overflow')
  assert.equal(fitScale(content, container), 0.8 / 1.2, '超出 20% → 乘 0.8/1.2')
  assert.equal(fitScale({ width: 40, height: 20 }, container), 1)
})
