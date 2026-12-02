import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeOpticalViewBox } from './optical-svg'

test('computeOpticalViewBox：居中消除原始留白与偏移', () => {
  // 图形偏在右下角，宽高 100×100
  const res = computeOpticalViewBox({ x: 80, y: 120, width: 100, height: 100 })
  assert.ok(res)
  // 包围盒中心 (130, 170) 应该正好等于新 viewBox 中心
  assert.ok(Math.abs(res.x + res.size / 2 - 130) < 1e-6)
  assert.ok(Math.abs(res.y + res.size / 2 - 170) < 1e-6)
  // 正方形默认 targetFill = 0.76 → size ≈ 100 / 0.76 ≈ 131.58
  assert.ok(Math.abs(res.size - 100 / 0.76) < 0.01)
})

test('computeOpticalViewBox：细长/扁平图标自动提大，但不突破 maxFill 防裁切下限', () => {
  const square = computeOpticalViewBox({ x: 0, y: 0, width: 100, height: 100 })!
  const thin = computeOpticalViewBox({ x: 0, y: 0, width: 40, height: 100 })!
  const extreme = computeOpticalViewBox({ x: 0, y: 0, width: 10, height: 100 })!

  // 细长图标的 viewBox 边长应小于正方形（即相对渲染更大，补偿面积损失）
  assert.ok(thin.size < square.size, `thin(${thin.size}) 应小于 square(${square.size})`)
  // 但极端细长图标受 maxFill=0.94 保护，绝不小于 100 / 0.94 ≈ 106.38
  assert.ok(extreme.size >= 100 / 0.94 - 0.01, `extreme(${extreme.size}) 不应低于安全下限`)
})

test('computeOpticalViewBox：墨水密度高的实心块略收小，细线条略提大', () => {
  const heavy = computeOpticalViewBox(
    { x: 0, y: 0, width: 100, height: 100 },
    { inkDensity: 0.72 }
  )!
  const normal = computeOpticalViewBox(
    { x: 0, y: 0, width: 100, height: 100 },
    { inkDensity: 0.36 }
  )!
  const light = computeOpticalViewBox(
    { x: 0, y: 0, width: 100, height: 100 },
    { inkDensity: 0.16 }
  )!

  assert.ok(heavy.size > normal.size, '实心重块 viewBox 更大 → 视觉略收小')
  assert.ok(light.size < normal.size, '细线条 viewBox 更小 → 视觉略提大')
  // 收放克制：都在安全范围内
  assert.ok(light.size >= 100 / 0.94 - 0.01)
})

test('computeOpticalViewBox：非法宽高返回 null', () => {
  assert.equal(computeOpticalViewBox({ x: 0, y: 0, width: 0, height: 10 }), null)
  assert.equal(computeOpticalViewBox({ x: 0, y: 0, width: 10, height: -5 }), null)
})
