import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveSurfaceMaterial } from './useKitSurface'

test('材质退化链 · 档 1（blur）：开启半透明与模糊时保留毛玻璃效果', () => {
  const m = resolveSurfaceMaterial({ fuseAlpha: 0.85, fuseBlur: 28, blur: 'on', narrow: false })
  assert.equal(m.tier, 'blur')
  assert.ok(m.alpha >= 0.48 && m.alpha <= 0.72)
  assert.equal(m.blur, 24, '卡片模糊半径受 24px 上限保护')
  assert.ok(m.popoverBlur >= 22)
  assert.ok(m.popoverAlpha >= m.alpha, '浮层不透明度不低于卡片，保证菜单可读')
  assert.equal(m.saturate, 1.3)
})

test('材质退化链 · 毛玻璃优先：fuseBlur=0 仅保持壁纸清晰，UI 仍保持毛玻璃', () => {
  const m = resolveSurfaceMaterial({ fuseAlpha: 0.83, fuseBlur: 0, blur: 'on', narrow: false })
  assert.equal(m.tier, 'blur')
  assert.equal(m.alpha, 0.598)
  assert.equal(m.popoverAlpha, 0.664)
  assert.equal(m.blur, 18)
  assert.equal(m.popoverBlur, 24)
  assert.equal(m.saturate, 1.3)
})

test('材质退化链 · 宽屏 blur=auto 保持模糊，窄屏 auto 自动退化为 translucent', () => {
  const desktop = resolveSurfaceMaterial({
    fuseAlpha: 0.8,
    fuseBlur: 20,
    blur: 'auto',
    narrow: false
  })
  assert.equal(desktop.tier, 'blur')
  assert.equal(desktop.blur, 20)

  const mobile = resolveSurfaceMaterial({
    fuseAlpha: 0.8,
    fuseBlur: 20,
    blur: 'auto',
    narrow: true
  })
  assert.equal(mobile.tier, 'translucent')
  assert.equal(mobile.blur, 0)
  assert.equal(mobile.popoverBlur, 0)
  assert.equal(mobile.saturate, 1)
  assert.ok(mobile.alpha >= 0.88, '关模糊后自动抬高底色不透明度，防止背景花纹干扰文字')
})

test('材质退化链 · 档 2（translucent）：blur=off 时零模糊半透明', () => {
  const m = resolveSurfaceMaterial({ fuseAlpha: 0.72, fuseBlur: 24, blur: 'off' })
  assert.equal(m.tier, 'translucent')
  assert.equal(m.blur, 0)
  assert.equal(m.popoverBlur, 0)
  assert.equal(m.alpha, 0.88)
  assert.equal(m.popoverAlpha, 0.95)
  assert.equal(m.saturate, 1)
})

test('材质退化链 · 档 3（solid）：fuseAlpha=1 或系统降低透明度时完全实心', () => {
  const opaque = resolveSurfaceMaterial({ fuseAlpha: 1, fuseBlur: 28, blur: 'on' })
  assert.equal(opaque.tier, 'solid')
  assert.equal(opaque.alpha, 1)
  assert.equal(opaque.blur, 0)

  const reduced = resolveSurfaceMaterial({
    fuseAlpha: 0.7,
    fuseBlur: 28,
    blur: 'on',
    reducedTransparency: true
  })
  assert.equal(reduced.tier, 'solid')
  assert.equal(reduced.alpha, 1)
  assert.equal(reduced.popoverAlpha, 1)
  assert.equal(reduced.blur, 0)
})
