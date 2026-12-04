import { execFile } from 'child_process'
import { promisify } from 'util'
import type { CommandSpec } from '../../../main/process/commands/types'
import { startJobByName } from '../../../main/process/background-tasks'
import { loadAidjConfig } from '../services/config'
import {
  detectNcmTools,
  discoverNcmTracks,
  listNcmSubfolders,
  resolveNcmStreamUrl,
  toggleNcmSubfolder
} from '../services/ncm-tools'

const execFileAsync = promisify(execFile)

export const ncmToolsCommands: CommandSpec[] = [
  {
    name: 'aidj.ncm-tools-detect',
    description: '检测本地 ncm-cli 与 pyncm 可用性及配置状态',
    usage: 'aidj.ncm-tools-detect',
    run: async () => {
      const config = await loadAidjConfig()
      const result = await detectNcmTools(config)
      return { ok: true, ...result }
    }
  },
  {
    name: 'aidj.ncm-discover',
    description: '获取网易云榜单、每日推荐、歌单、专辑或搜索结果并比对曲库',
    usage:
      'aidj.ncm-discover --mode <trending|soar|new|original|daily|playlist|album|search> [--query <id_or_url_or_kw>] [--limit <n>]',
    run: async (ctx) => {
      const config = await loadAidjConfig()
      const mode = String(ctx.named.mode || 'trending') as
        'trending' | 'soar' | 'new' | 'original' | 'daily' | 'playlist' | 'album' | 'search'
      const query = ctx.named.query ? String(ctx.named.query) : undefined
      const limit = ctx.named.limit ? Number(ctx.named.limit) : 50
      return await discoverNcmTracks(config, { mode, query, limit })
    }
  },
  {
    name: 'aidj.ncm-stream-url',
    description: '解析网易云歌曲直链试听地址（无 Token 播歌联动）',
    usage: 'aidj.ncm-stream-url --id <songId>',
    run: async (ctx) => {
      const id = Number(ctx.named.id ?? ctx.positional[0])
      if (!id || Number.isNaN(id)) return { ok: false, error: '请提供有效的歌曲 --id' }
      const config = await loadAidjConfig()
      return await resolveNcmStreamUrl(id, config)
    }
  },
  {
    name: 'aidj.ncm-download',
    description: '使用 PyNCM 下载歌曲/歌单/专辑并自动生成曲库元数据与歌词',
    usage: 'aidj.ncm-download --targets <url_or_id,...> [--subfolder <name>]',
    run: async (ctx) => {
      const config = await loadAidjConfig()
      if (!config?.preferences?.pyncm_approved || !config.preferences?.pyncm_enabled) {
        return {
          ok: false,
          error: 'PyNCM 未授权或未启用，请先在设置中同意免责声明并开启'
        }
      }
      const rawTargets = ctx.named.targets ?? ctx.named.target ?? ctx.positional[0]
      const targets = Array.isArray(rawTargets)
        ? rawTargets.map(String)
        : typeof rawTargets === 'string'
          ? rawTargets
              .split(/[\s,]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : []
      if (targets.length === 0) return { ok: false, error: '请提供下载目标 --targets' }

      const subfolder = ctx.named.subfolder ? String(ctx.named.subfolder) : undefined
      const knownTracks = Array.isArray(ctx.named.knownTracks)
        ? (ctx.named.knownTracks as { id: number; stem: string }[])
        : undefined

      const task = await startJobByName('aidj.ncm-download', {
        name: subfolder ? `NCM 下载: ${subfolder}` : `NCM 下载 (${targets.length} 项)`,
        description: '使用 PyNCM 下载音乐并生成曲库元数据与歌词',
        targets,
        subfolder,
        knownTracks
      })
      if (!task) return { ok: false, error: '启动 PyNCM 下载任务失败' }
      return { ok: true, taskId: task.id, message: `已启动后台下载任务 [${task.id}]` }
    }
  },
  {
    name: 'aidj.ncm-sync-playlists',
    description: '扫描收藏歌单，将未记录的歌曲下载并更新元数据与歌词 (YRC 优先)',
    usage: 'aidj.ncm-sync-playlists [--ids <id1,id2>]',
    run: async (ctx) => {
      const config = await loadAidjConfig()
      if (!config?.preferences?.pyncm_approved || !config.preferences?.pyncm_enabled) {
        return {
          ok: false,
          error: 'PyNCM 未授权或未启用，请先在设置中同意免责声明并开启'
        }
      }
      const rawIds = ctx.named.ids
      const playlistIds = Array.isArray(rawIds)
        ? rawIds.map(String)
        : typeof rawIds === 'string'
          ? rawIds
              .split(/[\s,]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined

      const task = await startJobByName('aidj.ncm-sync-playlists', {
        name: 'NCM 收藏歌单增量同步',
        description: '扫描收藏歌单并下载未入库歌曲，构建元数据与 YRC/LRC 歌词',
        playlistIds
      })
      if (!task) return { ok: false, error: '启动歌单同步任务失败' }
      return { ok: true, taskId: task.id, message: `已启动后台歌单同步 [${task.id}]` }
    }
  },
  {
    name: 'aidj.ncm-trending',
    description: '获取今日热歌/榜单/每日推荐并下载未入库歌曲与构建元数据',
    usage: 'aidj.ncm-trending [--mode <trending|soar|new|original|daily>] [--limit <n>]',
    run: async (ctx) => {
      const config = await loadAidjConfig()
      if (!config?.preferences?.pyncm_approved || !config.preferences?.pyncm_enabled) {
        return {
          ok: false,
          error: 'PyNCM 未授权或未启用，请先在设置中同意免责声明并开启'
        }
      }
      const mode = (ctx.named.mode ? String(ctx.named.mode) : 'trending') as
        'trending' | 'soar' | 'new' | 'original' | 'daily'
      const limit = ctx.named.limit ? Number(ctx.named.limit) : 30
      const skipExisting =
        ctx.named.skipExisting === undefined
          ? true
          : ctx.named.skipExisting === true || ctx.named.skipExisting === 'true'

      const task = await startJobByName('aidj.ncm-trending', {
        name: `NCM ${mode} 增量下载`,
        description: '获取榜单/推荐曲目并下载未入库歌曲',
        mode,
        limit,
        skipExisting
      })
      if (!task) return { ok: false, error: '启动榜单下载任务失败' }
      return { ok: true, taskId: task.id, message: `已启动榜单下载任务 [${task.id}]` }
    }
  },
  {
    name: 'aidj.ncm-folders',
    description: '列出 NCM 下载目录中的子文件夹及禁用状态（- 开头为禁用）',
    usage: 'aidj.ncm-folders',
    run: async () => {
      const config = await loadAidjConfig()
      const folders = await listNcmSubfolders(config)
      return { ok: true, folders }
    }
  },
  {
    name: 'aidj.ncm-toggle-folder',
    description: '切换 NCM 子文件夹的禁用状态（重命名添加或移除 "- " 前缀）',
    usage: 'aidj.ncm-toggle-folder --name <folderName>',
    run: async (ctx) => {
      const name = String(ctx.named.name ?? ctx.positional[0] ?? '').trim()
      if (!name) return { ok: false, error: '请提供 --name 文件夹名' }
      const config = await loadAidjConfig()
      return await toggleNcmSubfolder(config, name)
    }
  },
  {
    name: 'aidj.ncm-cli-control',
    description: '调用 ncm-cli 执行播放控制（play/pause/resume/next/prev/stop/state/volume）',
    usage: 'aidj.ncm-cli-control --action <action> [--arg <value>]',
    run: async (ctx) => {
      const config = await loadAidjConfig()
      if (!config?.preferences?.ncm_cli_enabled) {
        return { ok: false, error: 'NCM CLI 未在设置中启用' }
      }
      const action = String(ctx.named.action ?? ctx.positional[0] ?? 'state').trim()
      const allowed = new Set([
        'play',
        'pause',
        'resume',
        'next',
        'prev',
        'stop',
        'state',
        'volume'
      ])
      if (!allowed.has(action)) return { ok: false, error: `不支持的动作: ${action}` }
      const args = [action]
      if (ctx.named.arg !== undefined && String(ctx.named.arg).trim()) {
        args.push(String(ctx.named.arg).trim())
      }
      args.push('--output', 'json')
      try {
        const { stdout, stderr } = await execFileAsync('ncm-cli', args, { timeout: 10000 })
        try {
          return { ok: true, data: JSON.parse(stdout) }
        } catch {
          return { ok: true, raw: stdout.trim() || stderr.trim() }
        }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) }
      }
    }
  }
]
