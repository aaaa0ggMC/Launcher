#!/usr/bin/env node
/**
 * shadow-dev — build the current workspace (including any gitignored local
 * abilities/packages), copy the build output + runtime files to ../Launcher-HEAD,
 * and launch Electron from there with COCKPIT_NO_SINGLE_INSTANCE=1.
 *
 * This lets you keep editing and rebuilding in the main workspace without
 * disrupting the running shadow instance.
 *
 * Flags:
 *   --skip-build   Reuse existing out/ in the current workspace
 */
import { createHash } from 'crypto'
import { spawnSync } from 'child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'

const root = process.cwd()
const shadowDir = join(dirname(root), 'Launcher-HEAD')
const skipBuild = process.argv.includes('--skip-build')
const ELECTRON_VITE_BIN = join(root, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js')

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function syncPath(rel, isDir) {
  const src = join(root, rel)
  const dst = join(shadowDir, rel)
  if (!existsSync(src)) return
  if (isDir) {
    rmSync(dst, { recursive: true, force: true })
  }
  cpSync(src, dst, { recursive: isDir })
}

if (!skipBuild) {
  console.log('[shadow-dev] building current workspace...')
  run(process.execPath, [ELECTRON_VITE_BIN, 'build'], { cwd: root })
} else {
  console.log('[shadow-dev] --skip-build: reusing existing out/')
}

mkdirSync(shadowDir, { recursive: true })
console.log(`[shadow-dev] syncing build output & runtime files to ${shadowDir}...`)
for (const dir of ['out', 'scripts', 'resources']) {
  syncPath(dir, true)
}
for (const file of [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'electron.vite.config.ts'
]) {
  syncPath(file, false)
}

// Reinstall runtime node_modules in shadowDir only when missing or lockfile changed.
const lockPath = join(shadowDir, 'pnpm-lock.yaml')
const lockHash = existsSync(lockPath)
  ? createHash('sha256').update(readFileSync(lockPath)).digest('hex')
  : ''
const lockHashFile = join(shadowDir, 'node_modules', '.cache', 'shadow-pnpm.hash')
const prevLockHash = existsSync(lockHashFile) ? readFileSync(lockHashFile, 'utf8') : ''

if (!existsSync(join(shadowDir, 'node_modules')) || (lockHash && prevLockHash !== lockHash)) {
  console.log('[shadow-dev] syncing dependencies in Launcher-HEAD...')
  run('pnpm', ['install'], { cwd: shadowDir })
  if (lockHash) {
    mkdirSync(join(shadowDir, 'node_modules', '.cache'), { recursive: true })
    writeFileSync(lockHashFile, lockHash)
  }
}

const shadowViteBin = join(shadowDir, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js')
console.log(`[shadow-dev] launching ${shadowDir} (multi-instance)...`)
run(process.execPath, [shadowViteBin, 'preview', '--skipBuild'], {
  cwd: shadowDir,
  env: { ...process.env, COCKPIT_NO_SINGLE_INSTANCE: '1' }
})
