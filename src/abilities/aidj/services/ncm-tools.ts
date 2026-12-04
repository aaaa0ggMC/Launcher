import { execFile, spawn } from 'child_process'
import { existsSync } from 'fs'
import { mkdir, readdir, rename } from 'fs/promises'
import { homedir } from 'os'
import { extname, join } from 'path'
import { promisify } from 'util'
import OpenAI from 'openai'
import { makeLogger } from '../../../main/process/logger'
import { ncmLyric, ncmSearch } from '../ncm_api'
import type { AidjConfig, SongMeta } from '../types'
import { AIDJ_DIR } from './config'
import { appendMetadata, loadLyrics, loadMetadata, scanMusicFiles } from './library'
import { analyzeLoudness } from './loudness'
import { appendLyric, yrcToInlineLrc } from './lyrics'
import {
  extractMetadataAi,
  searchNcmApi,
  setNcmApproved,
  setNcmBaseUrl,
  setNcmCommentCount,
  setNcmMode
} from './ncm'

const execFileAsync = promisify(execFile)
const log = makeLogger('aidj-ncm-tools')

const MUSIC_EXTS = new Set(['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.opus', '.mp4'])

export interface NcmToolInfo {
  available: boolean
  path?: string
  version?: string
  configured?: boolean
  error?: string
}

export interface NcmToolsDetectResult {
  ncmCli: NcmToolInfo
  pyncm: NcmToolInfo
  downloadDir: string
}

export interface NcmDiscoveredTrack {
  id: number
  name: string
  artists: string
  album: string
  durationMs: number
  /** Suggested filename stem matching `{artists} - {track}`. */
  suggestedStem: string
  alreadyInLibrary: boolean
}

export interface NcmDiscoverResult {
  ok: boolean
  mode: string
  title?: string
  source?: string
  tracks: NcmDiscoveredTrack[]
  error?: string
}

export interface NcmSubfolderInfo {
  name: string
  path: string
  disabled: boolean
  fileCount: number
}

export function expandHome(p: string): string {
  const trimmed = p.trim()
  if (!trimmed) return ''
  if (trimmed === '~') return homedir()
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return join(homedir(), trimmed.slice(2))
  }
  return trimmed
}

export function sanitizeFolderName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  // Never let an auto-created folder start with '-' (reserved for user-disabled folders)
  const noLeadingDash = cleaned.replace(/^-+/, '').trim()
  return noLeadingDash || 'NCM_Batch'
}

export function resolveNcmDownloadDir(config: AidjConfig | null | undefined): string {
  const custom = config?.preferences?.ncm_download_dir?.trim()
  if (custom) return expandHome(custom)
  const firstFolder = config?.music_folders?.[0]?.trim()
  if (firstFolder) return join(expandHome(firstFolder), 'NCM')
  return join(AIDJ_DIR, 'downloads', 'NCM')
}

export function parseExtraArgs(raw: string): string[] {
  const args: string[] = []
  let cur = ''
  let quote: '"' | "'" | null = null
  let escaped = false
  for (const ch of raw) {
    if (escaped) {
      cur += ch
      escaped = false
      continue
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true
      continue
    }
    if (quote) {
      if (ch === quote) quote = null
      else cur += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (/\s/.test(ch)) {
      if (cur) {
        args.push(cur)
        cur = ''
      }
      continue
    }
    cur += ch
  }
  if (cur) args.push(cur)
  return args
}

async function whichBin(name: string): Promise<string | undefined> {
  const cmd = process.platform === 'win32' ? 'where' : 'which'
  try {
    const { stdout } = await execFileAsync(cmd, [name], { timeout: 4000 })
    const line = stdout.split(/\r?\n/).find((l) => l.trim())
    return line?.trim()
  } catch {
    return undefined
  }
}

export async function detectNcmTools(config?: AidjConfig | null): Promise<NcmToolsDetectResult> {
  const downloadDir = resolveNcmDownloadDir(config)

  // 1. Detect ncm-cli
  const ncmCliPath = await whichBin('ncm-cli')
  const ncmCli: NcmToolInfo = { available: Boolean(ncmCliPath), path: ncmCliPath }
  if (ncmCliPath) {
    try {
      const { stdout, stderr } = await execFileAsync(ncmCliPath, ['--version'], { timeout: 6000 })
      const combined = `${stdout}\n${stderr}`.trim()
      if (combined.includes('API key 未设置')) {
        ncmCli.configured = false
      } else {
        ncmCli.configured = true
        const verMatch = combined.match(/\d+\.\d+\.\d+/)
        if (verMatch) ncmCli.version = verMatch[0]
      }
    } catch (e) {
      const errObj = e as { stdout?: string; stderr?: string; message?: string }
      const combined = `${errObj.stdout ?? ''}\n${errObj.stderr ?? ''}\n${errObj.message ?? ''}`
      if (combined.includes('API key 未设置')) {
        ncmCli.configured = false
      } else {
        ncmCli.error = errObj.message || String(e)
      }
    }
    if (ncmCli.configured) {
      try {
        const { stdout } = await execFileAsync(ncmCliPath, ['config', 'list', '--output', 'json'], {
          timeout: 6000
        })
        if (stdout.includes('appId')) ncmCli.configured = true
      } catch {
        /* keep previous state */
      }
    }
  }

  // 2. Detect pyncm
  const pyncmPath = await whichBin('pyncm')
  const pyncm: NcmToolInfo = { available: Boolean(pyncmPath), path: pyncmPath }
  if (pyncmPath) {
    try {
      const { stdout, stderr } = await execFileAsync(pyncmPath, ['--help'], { timeout: 6000 })
      const combined = `${stdout}\n${stderr}`
      const verMatch = combined.match(/PyNCM[^\d]*(\d+\.\d+\.\d+)/i)
      if (verMatch) pyncm.version = verMatch[1]
    } catch (e) {
      pyncm.error = e instanceof Error ? e.message : String(e)
    }
  }

  return { ncmCli, pyncm, downloadDir }
}

export function buildPyncmArgs(
  config: AidjConfig | null | undefined,
  targetDir: string,
  targets: string[],
  overrides?: { quality?: string; template?: string; lyricNo?: string; loadPath?: string }
): string[] {
  const prefs = config?.preferences
  const args: string[] = []
  const loadPathRaw = overrides?.loadPath ?? prefs?.pyncm_load_path ?? ''
  if (loadPathRaw.trim()) {
    const expanded = expandHome(loadPathRaw)
    if (existsSync(expanded)) {
      args.push('--load', expanded)
    }
  }
  args.push('-o', targetDir)
  args.push(
    '--template',
    overrides?.template || prefs?.pyncm_template?.trim() || '{artists} - {track}'
  )
  args.push(
    '--lyric-no',
    overrides?.lyricNo ?? (prefs?.pyncm_lyric_no?.trim() || 'lrc tlyric romalrc yrc')
  )
  args.push('--quality', overrides?.quality || prefs?.pyncm_quality || 'exhigh')
  args.push('--no-overwrite')
  if (prefs?.pyncm_extra_args?.trim()) {
    args.push(...parseExtraArgs(prefs.pyncm_extra_args))
  }
  args.push(...targets)
  return args
}

export function parseNcmTarget(input: string): {
  type: 'playlist' | 'album' | 'song' | 'unknown'
  id: string
  url: string
} {
  const raw = input.trim()
  const playlistMatch = raw.match(/playlist\?[^#]*\bid=(\d+)/i) || raw.match(/playlist\/(\d+)/i)
  if (playlistMatch) {
    const id = playlistMatch[1]
    return { type: 'playlist', id, url: `https://music.163.com/playlist?id=${id}` }
  }
  const albumMatch = raw.match(/album\?[^#]*\bid=(\d+)/i) || raw.match(/album\/(\d+)/i)
  if (albumMatch) {
    const id = albumMatch[1]
    return { type: 'album', id, url: `https://music.163.com/album?id=${id}` }
  }
  const songMatch = raw.match(/song\?[^#]*\bid=(\d+)/i) || raw.match(/song\/(\d+)/i)
  if (songMatch) {
    const id = songMatch[1]
    return { type: 'song', id, url: `https://music.163.com/song?id=${id}` }
  }
  if (/^\d+$/.test(raw)) {
    return { type: 'unknown', id: raw, url: raw }
  }
  return { type: 'unknown', id: raw, url: raw }
}

const TOPLIST_IDS: Record<string, { id: string; title: string }> = {
  trending: { id: '3778678', title: '云音乐热歌榜' },
  soar: { id: '19723756', title: '云音乐飙升榜' },
  new: { id: '3779629', title: '云音乐新歌榜' },
  original: { id: '2884035', title: '网易原创歌曲榜' }
}

async function runPythonPyncmHelper(
  loadPath: string | undefined,
  script: string,
  args: string[]
): Promise<unknown> {
  const pythonBin = (await whichBin('python3')) || (await whichBin('python')) || 'python3'
  const env = { ...process.env }
  const { stdout } = await execFileAsync(
    pythonBin,
    ['-c', script, loadPath ? expandHome(loadPath) : '', ...args],
    { timeout: 25000, env, maxBuffer: 8 * 1024 * 1024 }
  )
  return JSON.parse(stdout.trim())
}

const PY_PLAYLIST_SCRIPT = `
import sys, json, os
load_path, pid = sys.argv[1], sys.argv[2]
from pyncm import LoadSessionFromFile, SetCurrentSession, apis
if load_path and os.path.exists(load_path):
    with open(load_path, 'r', encoding='utf-8') as f:
        SetCurrentSession(LoadSessionFromFile(f.read()))
res = apis.playlist.GetPlaylistInfo(pid)
pl = res.get('playlist') or {}
tracks = pl.get('tracks') or []
if not tracks and pl.get('trackIds'):
    ids = [t['id'] for t in pl['trackIds'][:200]]
    d = apis.track.GetTrackDetail(ids)
    tracks = d.get('songs') or []
out = {
    'title': pl.get('name', ''),
    'tracks': [
        {
            'id': t.get('id'),
            'name': t.get('name', ''),
            'artists': ', '.join(a.get('name', '') for a in (t.get('ar') or t.get('artists') or [])),
            'album': (t.get('al') or t.get('album') or {}).get('name', ''),
            'durationMs': t.get('dt') or t.get('duration') or 0,
        }
        for t in tracks
    ]
}
print(json.dumps(out, ensure_ascii=False))
`

const PY_ALBUM_SCRIPT = `
import sys, json, os
load_path, aid = sys.argv[1], sys.argv[2]
from pyncm import LoadSessionFromFile, SetCurrentSession, apis
if load_path and os.path.exists(load_path):
    with open(load_path, 'r', encoding='utf-8') as f:
        SetCurrentSession(LoadSessionFromFile(f.read()))
res = apis.album.GetAlbumInfo(aid)
al = res.get('album') or {}
tracks = res.get('songs') or []
out = {
    'title': al.get('name', ''),
    'tracks': [
        {
            'id': t.get('id'),
            'name': t.get('name', ''),
            'artists': ', '.join(a.get('name', '') for a in (t.get('ar') or t.get('artists') or [])),
            'album': (t.get('al') or t.get('album') or {}).get('name', ''),
            'durationMs': t.get('dt') or t.get('duration') or 0,
        }
        for t in tracks
    ]
}
print(json.dumps(out, ensure_ascii=False))
`

const PY_DAILY_SCRIPT = `
import sys, json, os
load_path = sys.argv[1]
from pyncm import LoadSessionFromFile, SetCurrentSession, apis
if load_path and os.path.exists(load_path):
    with open(load_path, 'r', encoding='utf-8') as f:
        SetCurrentSession(LoadSessionFromFile(f.read()))
res = apis.cloudsearch.GetRecommendSongs() if hasattr(apis.cloudsearch, 'GetRecommendSongs') else None
if res is None:
    from pyncm.apis import WeapiCryptoRequest
    @WeapiCryptoRequest
    def _rec():
        return '/weapi/v3/discovery/recommend/songs', {}
    res = _rec()
data = (res or {}).get('data') or {}
tracks = data.get('dailySongs') or []
out = {
    'title': '每日推荐',
    'tracks': [
        {
            'id': t.get('id'),
            'name': t.get('name', ''),
            'artists': ', '.join(a.get('name', '') for a in (t.get('ar') or t.get('artists') or [])),
            'album': (t.get('al') or t.get('album') or {}).get('name', ''),
            'durationMs': t.get('dt') or t.get('duration') or 0,
        }
        for t in tracks
    ]
}
print(json.dumps(out, ensure_ascii=False))
`

const PY_STREAM_URL_SCRIPT = `
import sys, json, os
load_path, sid, bitrate = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
from pyncm import LoadSessionFromFile, SetCurrentSession, apis
if load_path and os.path.exists(load_path):
    with open(load_path, 'r', encoding='utf-8') as f:
        SetCurrentSession(LoadSessionFromFile(f.read()))
res = apis.track.GetTrackAudio([sid], bitrate=bitrate)
item = (res.get('data') or [{}])[0]
print(json.dumps({'url': item.get('url') or '', 'type': item.get('type') or '', 'br': item.get('br') or 0}))
`

function normalizeTrackList(
  rawTracks: {
    id: number
    name: string
    artists: string
    album: string
    durationMs: number
  }[],
  metadataKeys: Set<string>,
  fileKeys: Set<string>
): NcmDiscoveredTrack[] {
  return rawTracks
    .filter((t) => t && t.id && t.name)
    .map((t) => {
      const artists = t.artists || 'Unknown'
      const stem = `${artists} - ${t.name}`
      const stemLower = stem.toLowerCase()
      const nameLower = t.name.toLowerCase()
      const alreadyInLibrary =
        metadataKeys.has(stemLower) ||
        fileKeys.has(stemLower) ||
        metadataKeys.has(nameLower) ||
        fileKeys.has(nameLower)
      return {
        id: Number(t.id),
        name: t.name,
        artists,
        album: t.album || '',
        durationMs: Number(t.durationMs || 0),
        suggestedStem: stem,
        alreadyInLibrary
      }
    })
}

async function getLibraryKeySets(config: AidjConfig | null | undefined): Promise<{
  metadataKeys: Set<string>
  fileKeys: Set<string>
}> {
  const [meta, files] = await Promise.all([
    loadMetadata(),
    scanMusicFiles(config?.music_folders ?? [])
  ])
  const metadataKeys = new Set<string>()
  for (const k of meta.keys()) metadataKeys.add(k.toLowerCase())
  const fileKeys = new Set<string>()
  for (const k of files.keys()) fileKeys.add(k.toLowerCase())
  return { metadataKeys, fileKeys }
}

export async function discoverNcmTracks(
  config: AidjConfig | null | undefined,
  opts: {
    mode: 'trending' | 'soar' | 'new' | 'original' | 'daily' | 'playlist' | 'album' | 'search'
    query?: string
    limit?: number
  }
): Promise<NcmDiscoverResult> {
  const { metadataKeys, fileKeys } = await getLibraryKeySets(config)
  const baseUrl = (config?.ncm_base_url || 'http://localhost:3000').replace(/\/$/, '')
  const limit = opts.limit ?? 50
  const loadPath = config?.preferences?.pyncm_load_path

  // 1. Search via ncm-cli first if enabled & configured
  if (opts.mode === 'search' && opts.query?.trim()) {
    const q = opts.query.trim()
    if (config?.preferences?.ncm_cli_enabled) {
      try {
        const { stdout } = await execFileAsync(
          'ncm-cli',
          ['search', 'song', '--keyword', q, '--output', 'json'],
          { timeout: 12000 }
        )
        const parsed = JSON.parse(stdout) as {
          songs?: {
            id: number
            name: string
            artists?: string
            album?: string
            duration?: number
          }[]
          data?: {
            songs?: {
              id: number
              name: string
              artists?: string
              album?: string
              duration?: number
            }[]
          }
        }
        const arr = parsed.songs || parsed.data?.songs || []
        if (Array.isArray(arr) && arr.length > 0) {
          const tracks = normalizeTrackList(
            arr.slice(0, limit).map((s) => ({
              id: s.id,
              name: s.name,
              artists: typeof s.artists === 'string' ? s.artists : 'Unknown',
              album: typeof s.album === 'string' ? s.album : '',
              durationMs: s.duration || 0
            })),
            metadataKeys,
            fileKeys
          )
          return { ok: true, mode: opts.mode, title: `搜索: ${q}`, source: 'ncm-cli', tracks }
        }
      } catch (e) {
        log.debug('ncm-cli search fallback to NCM API', { error: String(e) })
      }
    }

    // Fallback to built-in ncmSearch or external baseUrl
    try {
      const sRes = await ncmSearch(q, Math.min(limit, 30))
      const songs = sRes.result?.songs ?? []
      if (songs.length > 0) {
        const tracks = normalizeTrackList(
          songs.map((s) => ({
            id: s.id,
            name: s.name,
            artists: (s.artists ?? []).map((a) => a.name).join(', '),
            album: s.album?.name ?? '',
            durationMs: s.duration ?? 0
          })),
          metadataKeys,
          fileKeys
        )
        return { ok: true, mode: opts.mode, title: `搜索: ${q}`, source: 'ncm-api', tracks }
      }
    } catch {
      /* continue */
    }
  }

  // 2. Daily recommend
  if (opts.mode === 'daily') {
    // Try external NeteaseCloudMusicApi first
    try {
      const res = await fetch(`${baseUrl}/recommend/songs`, { signal: AbortSignal.timeout(8000) })
      if (res.ok) {
        const data = (await res.json()) as {
          code?: number
          data?: {
            dailySongs?: {
              id: number
              name: string
              ar?: { name: string }[]
              al?: { name: string }
              dt?: number
            }[]
          }
        }
        const dailySongs = data?.data?.dailySongs ?? []
        if (dailySongs.length > 0) {
          const tracks = normalizeTrackList(
            dailySongs.map((t) => ({
              id: t.id,
              name: t.name,
              artists: (t.ar ?? []).map((a) => a.name).join(', '),
              album: t.al?.name ?? '',
              durationMs: t.dt ?? 0
            })),
            metadataKeys,
            fileKeys
          )
          return { ok: true, mode: 'daily', title: '每日推荐', source: 'external-api', tracks }
        }
      }
    } catch {
      /* fallback to pyncm */
    }

    if (config?.preferences?.pyncm_approved) {
      try {
        const data = (await runPythonPyncmHelper(loadPath, PY_DAILY_SCRIPT, [])) as {
          title?: string
          tracks: { id: number; name: string; artists: string; album: string; durationMs: number }[]
        }
        return {
          ok: true,
          mode: 'daily',
          title: data.title || '每日推荐',
          source: 'pyncm',
          tracks: normalizeTrackList(data.tracks ?? [], metadataKeys, fileKeys)
        }
      } catch (e) {
        return {
          ok: false,
          mode: 'daily',
          tracks: [],
          error: `获取每日推荐失败（需要有效登录凭据）: ${e instanceof Error ? e.message : String(e)}`
        }
      }
    }
    return {
      ok: false,
      mode: 'daily',
      tracks: [],
      error: '获取每日推荐需要启用 PyNCM（并配置登录凭据）或本地 NeteaseCloudMusicApi 服务'
    }
  }

  // 3. Playlist / Toplist / Album
  let playlistId = ''
  let fallbackTitle = ''
  if (opts.mode in TOPLIST_IDS) {
    playlistId = TOPLIST_IDS[opts.mode].id
    fallbackTitle = TOPLIST_IDS[opts.mode].title
  } else if (opts.mode === 'playlist' && opts.query?.trim()) {
    const parsed = parseNcmTarget(opts.query)
    playlistId = parsed.id
  } else if (opts.mode === 'album' && opts.query?.trim()) {
    const parsed = parseNcmTarget(opts.query)
    const albumId = parsed.id
    // External API
    try {
      const res = await fetch(`${baseUrl}/album?id=${encodeURIComponent(albumId)}`, {
        signal: AbortSignal.timeout(8000)
      })
      if (res.ok) {
        const data = (await res.json()) as {
          code?: number
          album?: { name?: string }
          songs?: {
            id: number
            name: string
            ar?: { name: string }[]
            al?: { name: string }
            dt?: number
          }[]
        }
        if (data.code === 200 && Array.isArray(data.songs)) {
          const tracks = normalizeTrackList(
            data.songs.slice(0, limit).map((t) => ({
              id: t.id,
              name: t.name,
              artists: (t.ar ?? []).map((a) => a.name).join(', '),
              album: t.al?.name ?? data.album?.name ?? '',
              durationMs: t.dt ?? 0
            })),
            metadataKeys,
            fileKeys
          )
          return {
            ok: true,
            mode: 'album',
            title: data.album?.name || `专辑 ${albumId}`,
            source: 'external-api',
            tracks
          }
        }
      }
    } catch {
      /* fallback */
    }
    if (config?.preferences?.pyncm_approved) {
      try {
        const data = (await runPythonPyncmHelper(loadPath, PY_ALBUM_SCRIPT, [albumId])) as {
          title?: string
          tracks: { id: number; name: string; artists: string; album: string; durationMs: number }[]
        }
        return {
          ok: true,
          mode: 'album',
          title: data.title || `专辑 ${albumId}`,
          source: 'pyncm',
          tracks: normalizeTrackList((data.tracks ?? []).slice(0, limit), metadataKeys, fileKeys)
        }
      } catch (e) {
        return {
          ok: false,
          mode: 'album',
          tracks: [],
          error: `解析专辑失败: ${e instanceof Error ? e.message : String(e)}`
        }
      }
    }
  }

  if (playlistId) {
    // External API first
    try {
      const res = await fetch(`${baseUrl}/playlist/detail?id=${encodeURIComponent(playlistId)}`, {
        signal: AbortSignal.timeout(8000)
      })
      if (res.ok) {
        const data = (await res.json()) as {
          code?: number
          playlist?: {
            name?: string
            tracks?: {
              id: number
              name: string
              ar?: { name: string }[]
              al?: { name: string }
              dt?: number
            }[]
          }
        }
        if (data.code === 200 && data.playlist?.tracks?.length) {
          const tracks = normalizeTrackList(
            data.playlist.tracks.slice(0, limit).map((t) => ({
              id: t.id,
              name: t.name,
              artists: (t.ar ?? []).map((a) => a.name).join(', '),
              album: t.al?.name ?? '',
              durationMs: t.dt ?? 0
            })),
            metadataKeys,
            fileKeys
          )
          return {
            ok: true,
            mode: opts.mode,
            title: data.playlist.name || fallbackTitle || `歌单 ${playlistId}`,
            source: 'external-api',
            tracks
          }
        }
      }
    } catch {
      /* fallback */
    }

    // PyNCM python API fallback
    if (config?.preferences?.pyncm_approved) {
      try {
        const data = (await runPythonPyncmHelper(loadPath, PY_PLAYLIST_SCRIPT, [playlistId])) as {
          title?: string
          tracks: { id: number; name: string; artists: string; album: string; durationMs: number }[]
        }
        return {
          ok: true,
          mode: opts.mode,
          title: data.title || fallbackTitle || `歌单 ${playlistId}`,
          source: 'pyncm',
          tracks: normalizeTrackList((data.tracks ?? []).slice(0, limit), metadataKeys, fileKeys)
        }
      } catch (e) {
        return {
          ok: false,
          mode: opts.mode,
          tracks: [],
          error: `获取歌单失败: ${e instanceof Error ? e.message : String(e)}`
        }
      }
    }
  }

  return {
    ok: false,
    mode: opts.mode,
    tracks: [],
    error: '未能获取曲目列表，请确认已启用 PyNCM（授权并安装）或本地 NeteaseCloudMusicApi 服务可用'
  }
}

export async function resolveNcmStreamUrl(
  songId: number,
  config: AidjConfig | null | undefined
): Promise<{ ok: boolean; url?: string; error?: string }> {
  const baseUrl = (config?.ncm_base_url || 'http://localhost:3000').replace(/\/$/, '')
  // 1. Try external NeteaseCloudMusicApi
  try {
    const res = await fetch(`${baseUrl}/song/url?id=${songId}&br=320000`, {
      signal: AbortSignal.timeout(6000)
    })
    if (res.ok) {
      const data = (await res.json()) as { data?: { url?: string }[] }
      const url = data?.data?.[0]?.url
      if (url) return { ok: true, url }
    }
  } catch {
    /* fallback */
  }

  // 2. Try PyNCM Python helper if approved
  if (config?.preferences?.pyncm_approved) {
    try {
      const loadPath = config.preferences.pyncm_load_path
      const res = (await runPythonPyncmHelper(loadPath, PY_STREAM_URL_SCRIPT, [
        String(songId),
        '320000'
      ])) as { url?: string }
      if (res?.url) return { ok: true, url: res.url }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }

  return {
    ok: false,
    error: '无法解析试听流地址（需要开启 PyNCM 授权或连接 NeteaseCloudMusicApi）'
  }
}

export async function runPyncmDownload(
  config: AidjConfig,
  targetDir: string,
  targets: string[],
  onLine: (line: string, stream?: 'stdout' | 'stderr') => void,
  abortSignal?: AbortSignal
): Promise<{ ok: boolean; code: number | null; error?: string }> {
  await mkdir(targetDir, { recursive: true })
  const args = buildPyncmArgs(config, targetDir, targets)
  onLine(`执行: pyncm ${args.join(' ')}`)

  return new Promise((resolve) => {
    const child = spawn('pyncm', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
    })

    const onAbort = (): void => {
      try {
        child.kill('SIGTERM')
      } catch {
        /* ignore */
      }
    }
    if (abortSignal) {
      if (abortSignal.aborted) onAbort()
      else abortSignal.addEventListener('abort', onAbort, { once: true })
    }

    let bufOut = ''
    let bufErr = ''
    const flushLines = (chunk: Buffer, isErr: boolean): void => {
      const text = chunk.toString('utf-8')
      if (isErr) bufErr += text
      else bufOut += text
      const lines = (isErr ? bufErr : bufOut).split(/\r?\n/)
      const rem = lines.pop() ?? ''
      if (isErr) bufErr = rem
      else bufOut = rem
      for (const l of lines) {
        if (l.trim()) onLine(l, isErr ? 'stderr' : 'stdout')
      }
    }

    child.stdout?.on('data', (c: Buffer) => flushLines(c, false))
    child.stderr?.on('data', (c: Buffer) => flushLines(c, true))

    child.on('error', (err) => {
      abortSignal?.removeEventListener('abort', onAbort)
      resolve({ ok: false, code: null, error: err.message })
    })

    child.on('close', (code) => {
      abortSignal?.removeEventListener('abort', onAbort)
      if (bufOut.trim()) onLine(bufOut.trim(), 'stdout')
      if (bufErr.trim()) onLine(bufErr.trim(), 'stderr')
      resolve({ ok: code === 0, code, error: code === 0 ? undefined : `pyncm exited with ${code}` })
    })
  })
}

export async function syncDownloadedFolder(
  targetDir: string,
  config: AidjConfig,
  onLine: (line: string, stream?: 'stdout' | 'stderr') => void,
  isCancelled?: () => boolean,
  knownIdsByStem?: Map<string, number>
): Promise<{ synced: number; skipped: number; lyricsUpdated: number; failed: number }> {
  setNcmBaseUrl(config.ncm_base_url)
  setNcmMode(config.preferences?.ncm_mode)
  setNcmApproved(config.preferences?.ncm_approved)
  setNcmCommentCount(config.preferences?.metadata_comment_count)

  const files = await scanMusicFiles([targetDir])
  if (files.size === 0) {
    onLine('目标目录未发现新的音频文件')
    return { synced: 0, skipped: 0, lyricsUpdated: 0, failed: 0 }
  }

  const [metadata, lyricsObj] = await Promise.all([loadMetadata(), loadLyrics()])
  const hasAiKey = Boolean(config.secrets?.api_key?.trim())
  const aiClient = hasAiKey
    ? new OpenAI({ apiKey: config.secrets.api_key, baseURL: config.ai_settings.base_url })
    : null
  const model = config.ai_settings.metadata_model || config.preferences.model

  let synced = 0
  let skipped = 0
  let lyricsUpdated = 0
  let failed = 0

  for (const [name, filePath] of files.entries()) {
    if (isCancelled?.()) break

    const hasMeta = metadata.has(name)
    const hasLyric = lyricsObj.lyrics.has(name) || lyricsObj.karaoke.has(name)

    if (hasMeta && hasLyric) {
      skipped++
      continue
    }

    onLine(`处理曲目: ${name}`)
    let sid: number | null = knownIdsByStem?.get(name) ?? null
    let lyric = ''
    let karaoke = ''
    let comments: string[] = []

    // Prefer direct lyric fetch if sid is known & built-in NCM approved, else searchNcmApi
    if (sid && config.preferences?.ncm_approved) {
      try {
        const lRes = await ncmLyric(sid)
        lyric = lRes.lrc?.lyric ?? ''
        const yrc = lRes.yrc?.lyric ?? ''
        karaoke = yrc ? yrcToInlineLrc(yrc) : ''
      } catch {
        /* fallback to searchNcmApi */
      }
    }
    if (!lyric && !karaoke) {
      const sr = await searchNcmApi(name)
      sid = sr.sid ?? sid
      lyric = sr.lyric
      karaoke = sr.karaoke
      comments = sr.comments
    }

    if (!hasLyric && (lyric || karaoke)) {
      await appendLyric(name, lyric, karaoke)
      lyricsUpdated++
      onLine(`  ↳ 已写入歌词 (${karaoke ? 'YRC 逐字 + LRC' : 'LRC'})`)
    }

    if (!hasMeta) {
      if (!aiClient || !model) {
        onLine('  ↳ 未配置 AI API Key/模型，已跳过 AI 元数据提取')
        continue
      }
      const loudness = await analyzeLoudness(filePath)
      const { meta, error } = await extractMetadataAi(
        aiClient,
        name,
        lyric,
        model,
        comments,
        loudness
      )
      if (meta) {
        const withLoudness: SongMeta = loudness
          ? {
              ...meta,
              ...(loudness.integrated_lufs != null
                ? { loudness_lufs: loudness.integrated_lufs }
                : {}),
              ...(loudness.peak_db != null ? { loudness_peak_db: loudness.peak_db } : {})
            }
          : meta
        await appendMetadata(name, withLoudness)
        metadata.set(name, withLoudness)
        synced++
        onLine(`  ↳ 元数据已入库 (${withLoudness.genre} / ${withLoudness.emotion})`)
      } else {
        failed++
        onLine(`  ↳ 元数据提取失败: ${error ?? '未知错误'}`, 'stderr')
      }
    }
  }

  return { synced, skipped, lyricsUpdated, failed }
}

export async function listNcmSubfolders(
  config: AidjConfig | null | undefined
): Promise<NcmSubfolderInfo[]> {
  const root = resolveNcmDownloadDir(config)
  if (!existsSync(root)) return []
  const entries = await readdir(root, { withFileTypes: true })
  const list: NcmSubfolderInfo[] = []
  for (const e of entries) {
    if (!e.isDirectory()) continue
    const full = join(root, e.name)
    let fileCount = 0
    try {
      const sub = await readdir(full, { withFileTypes: true })
      for (const s of sub) {
        if (s.isFile() && MUSIC_EXTS.has(extname(s.name).toLowerCase())) fileCount++
      }
    } catch {
      /* ignore */
    }
    list.push({
      name: e.name,
      path: full,
      disabled: e.name.startsWith('-'),
      fileCount
    })
  }
  return list.sort((a, b) => a.name.localeCompare(b.name))
}

export async function toggleNcmSubfolder(
  config: AidjConfig | null | undefined,
  folderName: string
): Promise<{ ok: boolean; newName?: string; disabled?: boolean; error?: string }> {
  const root = resolveNcmDownloadDir(config)
  const src = join(root, folderName)
  if (!existsSync(src)) return { ok: false, error: '文件夹不存在' }
  const isDisabled = folderName.startsWith('-')
  const targetName = isDisabled ? folderName.replace(/^-\s*/, '') : `- ${folderName}`
  const dst = join(root, targetName)
  if (existsSync(dst)) return { ok: false, error: `目标名称已存在: ${targetName}` }
  await rename(src, dst)
  return { ok: true, newName: targetName, disabled: !isDisabled }
}
