import { join } from 'path'
import { registerJobHandler, type JobControl } from '../../../main/process/background-tasks'
import { getBroadcast } from '../../../main/process/broadcast'
import type { AidjConfig } from '../types'
import { loadAidjConfig } from '../services/config'
import { invalidateLibrary } from '../services/library'
import {
  discoverNcmTracks,
  parseNcmTarget,
  resolveNcmDownloadDir,
  runPyncmDownload,
  sanitizeFolderName,
  syncDownloadedFolder
} from '../services/ncm-tools'

function unpackArgs<T>(rawArgs: Record<string, unknown>): T {
  const merged =
    rawArgs.args && typeof rawArgs.args === 'object' && !Array.isArray(rawArgs.args)
      ? { ...rawArgs, ...(rawArgs.args as Record<string, unknown>) }
      : rawArgs
  return merged as unknown as T
}

function todayPrefix(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function guardPyncm(control: JobControl): Promise<AidjConfig | null> {
  const config = await loadAidjConfig()
  if (!config) {
    control.pushLine('错误: AIDJ 配置未找到', 'stderr')
    control.finish('error')
    return null
  }
  if (!config.preferences?.pyncm_approved || !config.preferences?.pyncm_enabled) {
    control.pushLine(
      '错误: PyNCM 未获授权或未启用。请先在设置中查看并同意免责声明，或运行 aidj.approve-pyncm',
      'stderr'
    )
    control.finish('error')
    return null
  }
  return config
}

function notifyLibraryUpdated(): void {
  invalidateLibrary()
  try {
    getBroadcast()?.('aidj:library-updated', { source: 'ncm-download' })
  } catch {
    /* ignore */
  }
}

export interface NcmDownloadJobArgs {
  targets: string[]
  subfolder?: string
  knownTracks?: { id: number; stem: string }[]
}

registerJobHandler(
  'aidj.ncm-download',
  async (control: JobControl, rawArgs: Record<string, unknown>) => {
    const args = unpackArgs<NcmDownloadJobArgs>(rawArgs)
    const ac = new AbortController()
    control.setCancel(() => ac.abort())

    const config = await guardPyncm(control)
    if (!config) return

    const targets = (args.targets ?? []).map((t) => t.trim()).filter(Boolean)
    if (targets.length === 0) {
      control.pushLine('错误: 未提供下载目标', 'stderr')
      control.finish('error')
      return
    }

    const baseDir = resolveNcmDownloadDir(config)
    const isMulti =
      targets.length > 1 ||
      targets.some((t) => {
        const parsed = parseNcmTarget(t)
        return parsed.type === 'playlist' || parsed.type === 'album'
      })

    const sub = args.subfolder?.trim()
      ? sanitizeFolderName(args.subfolder)
      : isMulti
        ? sanitizeFolderName(`NCM_${todayPrefix()}`)
        : ''
    const targetDir = sub ? join(baseDir, sub) : baseDir

    control.pushLine(`下载目录: ${targetDir}`)
    const normalizedTargets = targets.map((t) => {
      if (/^\d+$/.test(t)) return `https://music.163.com/song?id=${t}`
      return parseNcmTarget(t).url
    })

    const dlRes = await runPyncmDownload(
      config,
      targetDir,
      normalizedTargets,
      (line, stream) => control.pushLine(line, stream),
      ac.signal
    )

    if (ac.signal.aborted) {
      control.pushLine('任务已取消', 'stderr')
      control.finish('cancelled')
      return
    }
    if (!dlRes.ok) {
      control.pushLine(`PyNCM 下载返回异常: ${dlRes.error ?? '未知错误'}`, 'stderr')
    }

    const knownMap = new Map<string, number>()
    for (const kt of args.knownTracks ?? []) {
      if (kt.stem && kt.id) knownMap.set(kt.stem, kt.id)
    }

    control.pushLine('正在构建曲库元数据与歌词 (YRC 优先，无则回退 LRC)...')
    const syncRes = await syncDownloadedFolder(
      targetDir,
      config,
      (line, stream) => control.pushLine(line, stream),
      () => ac.signal.aborted,
      knownMap
    )

    notifyLibraryUpdated()
    control.pushLine(
      `完成: 新增元数据 ${syncRes.synced} 首，更新歌词 ${syncRes.lyricsUpdated} 首，跳过已有 ${syncRes.skipped} 首`
    )
    control.finish(dlRes.ok ? 'exited' : 'error')
  }
)

export interface NcmSyncPlaylistsJobArgs {
  playlistIds?: string[]
  limitPerPlaylist?: number
}

registerJobHandler(
  'aidj.ncm-sync-playlists',
  async (control: JobControl, rawArgs: Record<string, unknown>) => {
    const args = unpackArgs<NcmSyncPlaylistsJobArgs>(rawArgs)
    const ac = new AbortController()
    control.setCancel(() => ac.abort())

    const config = await guardPyncm(control)
    if (!config) return

    const ids =
      args.playlistIds && args.playlistIds.length > 0
        ? args.playlistIds
        : (config.preferences?.ncm_watched_playlists ?? []).map((p) => p.id)

    if (ids.length === 0) {
      control.pushLine('没有需要同步的歌单 ID，请先添加收藏夹或传入 playlistIds', 'stderr')
      control.finish('error')
      return
    }

    const baseDir = resolveNcmDownloadDir(config)
    const limit = args.limitPerPlaylist ?? 200
    let totalDownloaded = 0
    let totalSynced = 0

    for (const rawId of ids) {
      if (ac.signal.aborted) break
      const parsed = parseNcmTarget(rawId)
      control.pushLine(`正在扫描歌单: ${parsed.id}...`)
      const disc = await discoverNcmTracks(config, {
        mode: 'playlist',
        query: parsed.id,
        limit
      })
      if (!disc.ok) {
        control.pushLine(`扫描歌单 ${parsed.id} 失败: ${disc.error}`, 'stderr')
        continue
      }
      const missing = disc.tracks.filter((t) => !t.alreadyInLibrary)
      control.pushLine(
        `歌单《${disc.title || parsed.id}》共 ${disc.tracks.length} 首，未入库 ${missing.length} 首`
      )
      if (missing.length === 0) continue

      const targetDir = join(baseDir, sanitizeFolderName(disc.title || `歌单_${parsed.id}`))
      const songUrls = missing.map((t) => `https://music.163.com/song?id=${t.id}`)
      await runPyncmDownload(
        config,
        targetDir,
        songUrls,
        (line, stream) => control.pushLine(line, stream),
        ac.signal
      )
      if (ac.signal.aborted) break

      totalDownloaded += missing.length
      const knownMap = new Map<string, number>()
      for (const t of missing) knownMap.set(t.suggestedStem, t.id)

      const syncRes = await syncDownloadedFolder(
        targetDir,
        config,
        (line, stream) => control.pushLine(line, stream),
        () => ac.signal.aborted,
        knownMap
      )
      totalSynced += syncRes.synced
    }

    if (ac.signal.aborted) {
      control.finish('cancelled')
      return
    }

    notifyLibraryUpdated()
    control.pushLine(`歌单同步完成: 待下载 ${totalDownloaded} 首，新生成元数据 ${totalSynced} 首`)
    control.finish('exited')
  }
)

export interface NcmTrendingJobArgs {
  mode?: 'trending' | 'soar' | 'new' | 'original' | 'daily'
  limit?: number
  skipExisting?: boolean
}

registerJobHandler(
  'aidj.ncm-trending',
  async (control: JobControl, rawArgs: Record<string, unknown>) => {
    const args = unpackArgs<NcmTrendingJobArgs>(rawArgs)
    const ac = new AbortController()
    control.setCancel(() => ac.abort())

    const config = await guardPyncm(control)
    if (!config) return

    const mode = args.mode ?? 'trending'
    const limit = args.limit ?? 30
    control.pushLine(`正在获取 ${mode} 榜单/推荐曲目 (最多 ${limit} 首)...`)
    const disc = await discoverNcmTracks(config, { mode, limit })
    if (!disc.ok || disc.tracks.length === 0) {
      control.pushLine(`获取曲目失败: ${disc.error ?? '列表为空'}`, 'stderr')
      control.finish('error')
      return
    }

    const targets =
      args.skipExisting !== false ? disc.tracks.filter((t) => !t.alreadyInLibrary) : disc.tracks
    control.pushLine(
      `《${disc.title}》共 ${disc.tracks.length} 首，本次将下载 ${targets.length} 首`
    )
    if (targets.length === 0) {
      control.pushLine('所有曲目均已在曲库中，无需下载')
      control.finish('exited')
      return
    }

    const baseDir = resolveNcmDownloadDir(config)
    const targetDir = join(baseDir, sanitizeFolderName(`${todayPrefix()} ${disc.title || mode}`))
    const songUrls = targets.map((t) => `https://music.163.com/song?id=${t.id}`)
    const dlRes = await runPyncmDownload(
      config,
      targetDir,
      songUrls,
      (line, stream) => control.pushLine(line, stream),
      ac.signal
    )

    if (ac.signal.aborted) {
      control.finish('cancelled')
      return
    }

    const knownMap = new Map<string, number>()
    for (const t of targets) knownMap.set(t.suggestedStem, t.id)

    control.pushLine('正在构建曲库元数据与歌词...')
    const syncRes = await syncDownloadedFolder(
      targetDir,
      config,
      (line, stream) => control.pushLine(line, stream),
      () => ac.signal.aborted,
      knownMap
    )

    notifyLibraryUpdated()
    control.pushLine(`完成: 新增元数据 ${syncRes.synced} 首，更新歌词 ${syncRes.lyricsUpdated} 首`)
    control.finish(dlRes.ok ? 'exited' : 'error')
  }
)
