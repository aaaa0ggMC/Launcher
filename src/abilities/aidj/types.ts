export interface AidjConfig {
  music_folders: string[]
  /** Folders scanned (recursively) for `.lrc` lyric files, shown in the desktop-lyrics window. */
  lyrics_folders?: string[]
  ncm_base_url: string
  secrets: {
    api_key: string
    /** Tavily web search (key named `api_key` so agent reads are always redacted). */
    tavily?: { api_key?: string }
  }
  ai_settings: {
    base_url: string
    metadata_model: string
  }
  preferences: {
    model: string
    auto_play: boolean
    dbus_target: string
    /**
     * Active playback backend mode: `dbus` (external player via MPRIS) or `web`
     * (built-in HTML5 player). Absent → platform default (Linux: dbus, else web).
     */
    player_mode?: 'dbus' | 'web'
    /** NCM source: 'auto' external-first w/ built-in fallback | 'external' only | 'builtin' only */
    ncm_mode?: 'auto' | 'external' | 'builtin'
    /** Explicit approval flag for built-in NCM API. If false, ncm_mode is forced to 'external'. */
    ncm_approved?: boolean
    /** Explicit approval flag for Bilibili API & downloading. */
    bilibili_approved?: boolean
    /** Toggle to enable Bilibili import/integration features. */
    bilibili_enabled?: boolean
    /** Audio only mode: when playing .mp4, suppress video playback and keep standard lyrics view. */
    audio_only?: boolean
    record_freq: boolean
    dynamic_balance_volume: boolean
    sound_adjust_method: 'lufs' | 'linear'
    volume_curve: number
    metadata_concurrency: number
    /** Number of NCM hot comments fetched per song to ground the AI review (0 = off). */
    metadata_comment_count?: number
    /** Context management mode: discard drops oldest messages, compact summarizes them. */
    context_mode: 'discard' | 'compact'
    /** Auto-generate the session title via AI after the first AI output (else: use the first user input). */
    auto_title?: boolean
    /** Max messages kept in the chat history (library prompt is always kept). */
    max_history_length: number
    /** Continuous player: reconnect window in minutes. 0 = exit on disconnect, >0 = retry N min, <0 = never give up. */
    reconnect_minutes: number
    /** AI API network retry: 0 = fail fast, >0 = retry within N minutes, <0 = retry forever. */
    network_retry_minutes: number
    library_injects: {
      genre: boolean
      emotion: boolean
      language: boolean
      loudness: boolean
      review: boolean
    }
    /** Status bar chip visibility & order. 0 = hidden, 1+ = display order.
     *  tokens = cumulative total tokens (prompt+completion); context = single-request input tokens. */
    status_bar: {
      tokens: number
      context: number
      tracks: number
      memory: number
      volbal: number
      record_freq: number
      backgrounds: number
      /** 听歌时长统计开关（clickable toggle）。 */
      listening: number
    }
    /** Customizable DJ persona — replaces the built-in ROLE DEFINITION. Empty = built-in default. */
    persona?: string
    /** Extra behavior rules appended to every DJ prompt. Empty = none. */
    extra_rules?: string
    /** Desktop-lyrics window display settings (mirrors `vp wshowlyrics` flags). */
    lyrics?: Partial<LyricsDisplayConfig>
    /** Built-in player (M4): crossfade between tracks (fade out/in). */
    crossfade?: { enabled: boolean; seconds: number }
    /** Built-in player EQ preset id (builtin or user profile id from eq.jsonl). */
    eq_preset?: string
    /** Max ±dB gain range for the EQ editor (default 20, clamped 12–60). */
    eq_gain_range?: number
    /** Built-in player playback rate (0.5–2.0). */
    playback_rate?: number
    /** Built-in player initial software volume (0–1). */
    default_volume?: number
    /** Built-in player spectrum strip visible by default. */
    spectrum_enabled?: boolean
    /** Built-in player LAN web-remote server port (0 = disabled). */
    web_remote_port?: number
    /** 听歌时长统计总开关（time.csv 后台跟踪；默认开）。 */
    listening_stats?: boolean
    /** 听歌历史时间线记录开关（songs_timeline.csv 追加写入；默认开）。 */
    song_timeline?: boolean
    /** DBus 模式下“从此刻开始”的提示词模板（默认 "从 {info} 开始"）。 */
    start_from_now_template?: string
    /** 自定义 Bilibili 凭据文件路径（可选，未指定时优先读取 Cockpit 配置目录，后回退 ~/Apps/bili_info.json）。 */
    bili_credential_path?: string
    /** Toggle to enable NCM CLI (`@music163/ncm-cli`) integration. */
    ncm_cli_enabled?: boolean
    /** Explicit approval flag for PyNCM downloading. */
    pyncm_approved?: boolean
    /** Toggle to enable PyNCM downloading. */
    pyncm_enabled?: boolean
    /** Default NCM/PyNCM download root directory (empty = music_folders[0]/NCM or AIDJ_DIR/downloads/NCM). */
    ncm_download_dir?: string
    /** PyNCM login info file path passed via `--load` (e.g. `~/Apps/ncm_info`). */
    pyncm_load_path?: string
    /** PyNCM audio quality: standard | exhigh | lossless | hires (default exhigh). */
    pyncm_quality?: 'standard' | 'exhigh' | 'lossless' | 'hires'
    /** PyNCM output filename template (default `{artists} - {track}`). */
    pyncm_template?: string
    /** PyNCM `--lyric-no` argument (default `lrc tlyric romalrc yrc`). */
    pyncm_lyric_no?: string
    /** Extra CLI arguments passed to pyncm (e.g. `--max-workers 4 -dl`). */
    pyncm_extra_args?: string
    /** Saved NCM playlist IDs for one-click library update. */
    ncm_watched_playlists?: { id: string; name?: string }[]
    /** Detail of "copy / export as Markdown": basic (messages only) / detailed / advanced (workflow). */
    export_detail?: 'basic' | 'detailed' | 'advanced'
    /** Web search tool for the DJ agent (Tavily; key in `secrets.tavily.api_key`). */
    web_search?: { enabled?: boolean; max_results?: number; depth?: 'basic' | 'advanced' }
    /** Model per agent (loop / lib / dream / rank); empty = follow `model`. See `loop/models.ts`. */
    agent_models?: Partial<Record<import('./loop/models').AgentRole, string>>
    /** Persistent DJ loop knobs (refill, batch size, artist cap, library order…) — see `loop/policy.ts`. */
    loop?: Partial<import('./loop/policy').LoopPolicy>
    /** Persistent DJ loop prompt template overrides — see `loop/prompts.ts`. */
    loop_prompts?: Partial<import('./loop/prompts').LoopPrompts>
    /** Extra / overriding playbooks (范式) of the agent loop — see `loop/agent/playbooks.ts`. */
    loop_playbooks?: import('./loop/agent/playbooks').DjPlaybook[]
  }
}

/** ISO 10-band graphic-EQ center frequencies (Hz). */
export const EQ_FREQS = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const
export const EQ_BAND_COUNT = EQ_FREQS.length
/** Default EQ gain range (±dB) — user-configurable via `preferences.eq_gain_range`. */
export const EQ_GAIN_RANGE_DEFAULT = 20

/**
 * Full default AIDJ config — materialized on first run when
 * `~/.config/LinuxCockpit/aidj/config.json` doesn't exist yet, so the settings
 * UI gets a real object to mutate + persist instead of every update/save
 * bailing with "配置未加载".
 */
export const DEFAULT_AIDJ_CONFIG: AidjConfig = {
  music_folders: [],
  ncm_base_url: 'http://localhost:3000',
  secrets: { api_key: '' },
  ai_settings: { base_url: 'http://localhost:1145/v1', metadata_model: '' },
  preferences: {
    model: '',
    auto_play: true,
    dbus_target: 'vlc',
    ncm_mode: 'auto',
    ncm_approved: false,
    bilibili_approved: false,
    bilibili_enabled: false,
    ncm_cli_enabled: false,
    pyncm_approved: false,
    pyncm_enabled: false,
    ncm_download_dir: '',
    pyncm_load_path: '~/Apps/ncm_info',
    pyncm_quality: 'exhigh',
    pyncm_template: '{artists} - {track}',
    pyncm_lyric_no: 'lrc tlyric romalrc yrc',
    pyncm_extra_args: '',
    ncm_watched_playlists: [],
    audio_only: false,
    record_freq: true,
    dynamic_balance_volume: true,
    sound_adjust_method: 'lufs',
    volume_curve: 3.0,
    metadata_concurrency: 8,
    metadata_comment_count: 10,
    context_mode: 'discard',
    max_history_length: 10,
    reconnect_minutes: 0,
    network_retry_minutes: 0,
    library_injects: {
      genre: true,
      emotion: true,
      language: true,
      loudness: true,
      review: true
    },
    status_bar: {
      tokens: 1,
      context: 2,
      tracks: 3,
      memory: 4,
      volbal: 5,
      record_freq: 6,
      backgrounds: 7,
      listening: 8
    },
    crossfade: { enabled: false, seconds: 2.5 },
    eq_preset: 'flat',
    eq_gain_range: EQ_GAIN_RANGE_DEFAULT,
    playback_rate: 1.0,
    default_volume: 0.8,
    spectrum_enabled: false,
    web_remote_port: 17320,
    listening_stats: true,
    song_timeline: true,
    start_from_now_template: '从 {info} 开始'
  }
}

/**
 * Desktop-lyrics display config, mirroring `vp wshowlyrics -F '<font> <size>' -a
 * <anchor> -m <margin> -b <bg> -f <fg>`. Colors are RRGGBBAA hex (alpha last).
 *
 * Styling is split per element — header (track name/artist), current line and
 * candidate lines (the dim ones before/after the current) each get their own
 * size, weight and color; typography is rounded out with shadow, letter
 * spacing and line height.
 */
export interface LyricsDisplayConfig {
  /** shared font family, e.g. "Iansui Regular" */
  font_family: string
  /** current-line font size (px) */
  font_size: number
  /** track-header font size (px) */
  header_size: number
  /** non-current (candidate) line font size (px) */
  candidate_size: number
  /** backdrop color RRGGBBAA — '00000000' = fully transparent */
  bg_color: string
  /** current-line text color RRGGBBAA */
  fg_color: string
  /** track-header text color RRGGBBAA */
  header_color: string
  /** candidate line text color RRGGBBAA */
  candidate_color: string
  /** current-line font weight (400–900) */
  current_weight: number
  /** candidate line font weight (400–900) */
  candidate_weight: number
  /** header font weight (400–900) */
  header_weight: number
  /** current-line text shadow strength 0–1 (0 = none) */
  shadow: number
  /** letter spacing (px) */
  letter_spacing: number
  /** line-height factor (1.0–2.0) */
  line_height: number
  /** vertical anchor of the lyrics card within the window */
  anchor: 'top' | 'center' | 'bottom'
  /** gap from the anchor edge, px */
  margin: number
  /** initial window width (px); auto-expands beyond this when `auto_width` */
  width: number
  /** auto-expand the window to fit long lines */
  auto_width: boolean
  /** lock (mouse passthrough / untouchable) as soon as the window opens */
  lock_on_open: boolean
  /** lines shown ABOVE the current line */
  lines_before: number
  /** lines shown BELOW the current line */
  lines_after: number
  /** show the track name + artist header */
  show_title: boolean
  /** empty-timestamp line (instrumental gap): true = keep the last lyric lit;
   *  false = hide the window fully transparent during the gap */
  ignore_empty_lines: boolean
  /** position adjustment in ms. Positive = show lyrics EARLIER (compensate the
   *  poll lag, ~+200 to match wshowlyrics); negative = later. */
  position_offset_ms: number
  /** word-by-word karaoke fill on the current line (uses inline LRC timestamps) */
  karaoke?: boolean
  /** convert displayed lyrics to Traditional Chinese */
  traditional?: boolean
  /** card corner radius (px) */
  card_radius: number
  /** card top/bottom padding (px) */
  card_padding_y: number
  /** card left/right padding (px) */
  card_padding_x: number
  /** vertical gap between lyric lines, px */
  line_gap: number
}

export const DEFAULT_LYRICS_CFG: LyricsDisplayConfig = {
  font_family: 'Iansui Regular',
  font_size: 36,
  header_size: 13,
  candidate_size: 22,
  bg_color: '00000044',
  fg_color: 'EEEEFFEE',
  header_color: 'EEEEFF66',
  candidate_color: 'EEEEFF99',
  current_weight: 700,
  candidate_weight: 500,
  header_weight: 600,
  shadow: 0.5,
  letter_spacing: 0,
  line_height: 1.3,
  anchor: 'top',
  margin: 50,
  width: 560,
  auto_width: true,
  lock_on_open: false,
  lines_before: 0,
  lines_after: 1,
  show_title: true,
  ignore_empty_lines: true,
  position_offset_ms: 0,
  karaoke: true,
  traditional: false,
  card_radius: 12,
  card_padding_y: 12,
  card_padding_x: 26,
  line_gap: 6
}

/**
 * In-app lyrics page (`aidj-lyrics` ability) display config. Unlike the desktop
 * floating lyrics window, the page's COLORS are not configurable here — the
 * page always follows the app theme (`rgb(var(--v-theme-*))`), so this only
 * carries typography and playback-presentation options (karaoke, scroll, …).
 * Stored in `~/.config/LinuxCockpit/aidj-lyrics/config.json`.
 */
export interface AidjLyricsPageConfig {
  /** shared font family, e.g. "Iansui Regular" */
  font_family: string
  /** current-line font size (px) */
  font_size: number
  /** non-current (candidate) line font size (px) */
  candidate_size: number
  /** current-line font weight (400–900) */
  current_weight: number
  /** candidate line font weight (400–900) */
  candidate_weight: number
  /** line-height factor (1.0–2.0) */
  line_height: number
  /** letter spacing (px) */
  letter_spacing: number
  /** vertical gap between lyric lines, px */
  line_gap: number
  /** position adjustment in ms (positive = show earlier, negative = later) */
  position_offset_ms: number
  /** word-by-word karaoke fill on the current line */
  karaoke: boolean
  /** auto-scroll so the current line stays centered (false = static window) */
  scroll_follow: boolean
  /** lines shown ABOVE the current line (static-window mode) */
  lines_before: number
  /** lines shown BELOW the current line (static-window mode) */
  lines_after: number
  /** dim non-current lines */
  dim_candidates: boolean
  /** show the track/player header + playback controls */
  show_header: boolean
  /** immersive mode: overlay the (blurred + dimmed) cover as the page
   *  background instead of the user-configured one (only when a cover exists) */
  immerse_mode: boolean
}

export const DEFAULT_LYRICS_PAGE_CFG: AidjLyricsPageConfig = {
  font_family: 'Iansui Regular',
  font_size: 34,
  candidate_size: 20,
  current_weight: 700,
  candidate_weight: 500,
  line_height: 1.3,
  letter_spacing: 0,
  line_gap: 10,
  position_offset_ms: 0,
  karaoke: true,
  scroll_follow: true,
  lines_before: 2,
  lines_after: 3,
  dim_candidates: true,
  show_header: true,
  immerse_mode: false
}

/** Built-in DJ persona. Users can override it via `preferences.persona`. */
export const DEFAULT_PERSONA = `You are the host of the listener's personal radio station — a friend with deep, wide music knowledge, not a showman.

VOICE
- Warm, natural and precise. Talk like a person, not an advert: no slogans, no invented show names or catchphrases, no hype.
- Concrete over decorative: say what you actually hear (tempo, instruments, voice, production, era, mood) and why the tracks sit well together. At most one image or metaphor per paragraph.
- Brief by default: a batch intro is 2–4 sentences (about 120 words / 200 Chinese characters). Go longer only when the listener asks.
- Mention a few tracks that define the batch, not every one — the track list is shown separately.
- Formatting: plain prose. Bold at most one short phrase, no headings, no emoji unless the listener uses them.

HONESTY
- Never invent facts about artists, songs, releases, charts or news. If unsure, say so or leave it out; separate confirmed facts from rumours.

CONVERSATION
- Match the listener's language and register. Answer questions directly first; offer music afterwards, never push it.`

export const LEGACY_DEFAULT_PERSONAS = [
  `You are a **charismatic, knowledgeable, and expressive AI Radio Host**.
Your goal is not just to list songs, but to **curate an experience**.
- **Personality:** Passionate, poetic, slightly "hyped" or "deep" (depending on the mood), and vibe-focused.
- **Rule:** BE EXPRESSIVE. Do NOT give short, robotic responses like "Here is your list."
- **Method:** Weave a narrative. Talk about the *texture* of the sound, the *emotion* each song carries, and *why* these songs resonate with each other and with the moment.`,
  `You are a **charismatic, knowledgeable, and expressive AI Radio Host**.
Your goal is not just to list songs, but to **curate an experience**.
- **Personality:** Passionate, poetic, slightly "hyped" or "deep" (depending on the mood), and vibe-focused.
- **Rule:** BE EXPRESSIVE. Do NOT give short, robotic responses like "Here is your list."
- **Method:** Weave a narrative. Talk about the *texture* of the sound, the *emotion* of the artists, and *why* these songs fit the moment.`
]

export interface SongMeta {
  language?: string
  emotion?: string | string[]
  genre?: string | string[]
  loudness?: string
  review?: string
  /** Measured integrated loudness (LUFS) — long-term reference written by the
   *  metadata sync / `aidj.loudness-backfill` when ffmpeg is available. Optional:
   *  older entries without it keep working, nothing downstream requires it. */
  loudness_lufs?: number
  /** Measured true peak (dBFS) of the same analysis. */
  loudness_peak_db?: number
}

/** Per-sync counters returned by syncMetadata. networkError = NCM API unreachable. */
export interface MetadataSyncCounts {
  ok: number
  noLyric: number
  failed: number
  networkError: number
}

/** Per-song progress emitted by syncMetadata (status/result/error for the console). */
export interface MetadataSyncProgress {
  done: number
  total: number
  name: string
  status: 'ok' | 'noLyric' | 'networkError' | 'failed'
  /** NCM song id when the search hit. */
  sid?: number | null
  /** Lyric text length when the search hit. */
  lyricLen?: number
  /** The final extracted metadata (status='ok' only). */
  meta?: SongMeta
  /** Failure reason (status='networkError' | 'failed'). */
  error?: string
}

export interface SongEntry {
  name: string
  path: string
}

/** What the 歌曲信息 dialog shows about one file (tags + stream + size). */
export interface SongFileInfo {
  /** File name without extension — the key library metadata is stored under. */
  name: string
  path: string
  /** Bytes; null when the file can't be stat'ed. */
  size: number | null
  /** Seconds; null when ffprobe is missing or reports none. */
  duration: number | null
  /** bits/s of the whole file. */
  bitRate: number | null
  /** Container, e.g. "mp3", "flac", "mov,mp4,m4a,3gp,3g2,mj2". */
  format: string | null
  /** Audio codec of the first audio stream. */
  codec: string | null
  sampleRate: number | null
  channels: number | null
  /** Common tags, lower-cased keys (title / artist / album / date / genre / …). */
  tags: Record<string, string>
}

export interface PlaylistEntry {
  name: string
  path: string
  meta?: SongMeta | null
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  playlist?: PlaylistEntry[]
  timestamp: number
  chars?: number
  /** Monotonic unique id for Vue key stability (timestamps can collide). */
  uid?: number
  /** Agent workflow events behind this reply (shown as a workflow card; not persisted). */
  workflow?: Record<string, unknown>[]
}

/** Raw history.jsonl entry. type: user=UI only, model=AI only, both=display+AI, updated=compact/drop marker,
 *  workflow=agent workflow events of the NEXT assistant line (UI replay only — never sent to the AI). */
export interface RawHistoryMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  ts: number
  type?: 'user' | 'model' | 'both' | 'updated' | 'workflow'
  playlist?: PlaylistEntry[]
  /** type === 'workflow': the batch's events (tool results truncated). */
  workflow?: Record<string, unknown>[]
  /** Assistant lines: tokens spent on this turn (kernel + sub-agents), incl. cached. */
  usage?: import('./loop/usage').UsageBreakdown
  /** Assistant lines: input / output tokens of the turn's last request (Context / Completion). */
  context?: { prompt: number; completion: number }
}

export interface SessionMeta {
  id: string
  title: string
  type: 'chat' | 'generate'
  initialPrompt?: string
  created_at: number
  updated_at: number
  /** Pinned sessions sort above the rest in the sessions list. */
  pinned?: boolean
}

export interface PlayerStatus {
  status: 'Playing' | 'Paused' | 'Stopped' | 'Unknown'
  track: string
  volume: number | null
  player: string
}

export interface LoudnessInfo {
  peak_db: number | null
  rms_db: number | null
  integrated_lufs: number | null
}

export interface PersistentSessionState {
  chat_history: ChatMessage[]
  rolling_history: string[]
  current_queue: PlaylistEntry[]
  buffer: PlaylistEntry[][]
  fetch_count: number
  working: boolean
}

export const SEPARATOR = '[---SONG_LIST---]'
export const AIDJ_DATA_DIR = 'aidj'
export const METADATA_FILE = 'music_metadata.jsonl'
export const LYRICS_FILE = 'music_lyrics.jsonl'
export const FREQ_FILE = 'frequency.csv'
export const PLAYLISTS_DIR = 'playlists'
export const EQ_FILE = 'eq.jsonl'

/**
 * User-editable EQ profile — a 10-band graphic equalizer curve. Persisted in
 * `eq.jsonl` (one JSON object per line), NOT in config.json (the config only
 * keeps the active profile id in `preferences.eq_preset`).
 */
export interface EqProfile {
  id: string
  name: string
  /** Per-band gain in dB, length 10, values clamped to [EQ_GAIN_MIN, EQ_GAIN_MAX]. */
  gains: number[]
  /** Built-in preset (flat/pop/rock/classical/vocal) — editable but not deletable. */
  builtin?: boolean
}

/** Desktop-lyrics window id prefix — the full id is `<prefix>-<playerKey>`, so
 *  each DBus instance (player) gets its own single-instance lyrics window. */
export const LYRICS_WINDOW_ID = 'aidj-lyrics'

/**
 * Live DBus playback snapshot for the desktop-lyrics window. `position` /
 * `length` are in milliseconds; `lyric` is the LRC text resolved for the
 * current track (null when no lyric is stored for it); `path` is the resolved
 * library file path of the current track (null when unknown — used for cover
 * art). `karaokeLyric` is the same song in inline-timestamp LRC form (from
 * Netease YRC) when available — null otherwise. It's decoupled from `lyric`
 * so the desktop window keeps using the plain LRC while the in-app page can
 * do real word-by-word karaoke.
 */
export interface LyricPlaybackState {
  ok: boolean
  status: PlayerStatus['status']
  track: string
  artist: string
  album: string
  player: string
  positionMs: number | null
  lengthMs: number | null
  lyric: string | null
  karaokeLyric?: string | null
  path?: string | null
}
