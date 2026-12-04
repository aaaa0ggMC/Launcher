<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, inject, type Ref } from 'vue'
import { translate } from '../../../main/ui/i18n'
import { KitButton, KitChip, KitEmpty, KitCard } from '@ui/kit'

const emit = defineEmits<{
  (e: 'back'): void
}>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

type TabMode = 'discover' | 'playlists' | 'folders'
const activeTab = ref<TabMode>('discover')

interface DiscoveredTrack {
  id: number
  name: string
  artists: string
  album: string
  durationMs: number
  suggestedStem: string
  alreadyInLibrary: boolean
}

interface SubfolderItem {
  name: string
  path: string
  disabled: boolean
  fileCount: number
}

interface WatchedPlaylist {
  id: string
  name?: string
}

// Tool status
const detectLoading = ref(false)
const ncmCliAvailable = ref(false)
const ncmCliConfigured = ref(false)
const pyncmAvailable = ref(false)
const pyncmApproved = ref(false)
const pyncmEnabled = ref(false)
const downloadDir = ref('')

// Discover state
const discoverMode = ref<
  'trending' | 'soar' | 'new' | 'original' | 'daily' | 'search' | 'playlist' | 'album'
>('trending')
const searchQuery = ref('')
const discovering = ref(false)
const discoveredTitle = ref('')
const discoveredTracks = ref<DiscoveredTrack[]>([])
const selectedIds = ref<Set<number>>(new Set())

// Playlist / URL sync state
const customInput = ref('')
const watchedPlaylists = ref<WatchedPlaylist[]>([])
const syncingPlaylists = ref(false)

// Folders state
const folders = ref<SubfolderItem[]>([])
const loadingFolders = ref(false)

// Tokenless preview player state
const audioEl = ref<HTMLAudioElement | null>(null)
const currentTrack = ref<DiscoveredTrack | null>(null)
const isPlaying = ref(false)
const streamLoading = ref(false)

// Feedback snackbar
const snackOpen = ref(false)
const snackText = ref('')
const snackTone = ref<'success' | 'error' | 'warning' | 'info'>('info')
let snackTimer: ReturnType<typeof setTimeout> | null = null

function showSnack(text: string, tone: 'success' | 'error' | 'warning' | 'info' = 'info'): void {
  if (snackTimer) clearTimeout(snackTimer)
  snackText.value = text
  snackTone.value = tone
  snackOpen.value = true
  snackTimer = setTimeout(() => {
    snackOpen.value = false
    snackTimer = null
  }, 2600)
}

function formatDuration(ms: number): string {
  if (!ms) return '--:--'
  const totalSec = Math.floor(ms / 1000)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const missingTracks = computed(() => discoveredTracks.value.filter((tr) => !tr.alreadyInLibrary))

async function refreshStatus(): Promise<void> {
  detectLoading.value = true
  try {
    const [det, cfgRes] = await Promise.all([
      window.cockpit.command('aidj.ncm-tools-detect') as Promise<{
        ok: boolean
        ncmCli?: { available: boolean; configured?: boolean }
        pyncm?: { available: boolean }
        downloadDir?: string
      }>,
      window.cockpit.command('aidj.get-config') as Promise<{
        ok: boolean
        config?: {
          preferences?: {
            pyncm_approved?: boolean
            pyncm_enabled?: boolean
            ncm_watched_playlists?: WatchedPlaylist[]
          }
        }
      }>
    ])
    if (det?.ok) {
      ncmCliAvailable.value = !!det.ncmCli?.available
      ncmCliConfigured.value = !!det.ncmCli?.configured
      pyncmAvailable.value = !!det.pyncm?.available
      downloadDir.value = det.downloadDir || ''
    }
    if (cfgRes?.ok && cfgRes.config?.preferences) {
      pyncmApproved.value = !!cfgRes.config.preferences.pyncm_approved
      pyncmEnabled.value = !!cfgRes.config.preferences.pyncm_enabled
      watchedPlaylists.value = Array.isArray(cfgRes.config.preferences.ncm_watched_playlists)
        ? cfgRes.config.preferences.ncm_watched_playlists
        : []
    }
  } finally {
    detectLoading.value = false
  }
}

async function runDiscover(
  mode: 'trending' | 'soar' | 'new' | 'original' | 'daily' | 'search' | 'playlist' | 'album',
  query?: string
): Promise<void> {
  discoverMode.value = mode
  discovering.value = true
  selectedIds.value = new Set()
  try {
    const res = (await window.cockpit.command('aidj.ncm-discover', {
      mode,
      query: query ?? searchQuery.value,
      limit: 50
    })) as {
      ok: boolean
      title?: string
      tracks?: DiscoveredTrack[]
      error?: string
    }
    if (res?.ok && Array.isArray(res.tracks)) {
      discoveredTracks.value = res.tracks
      discoveredTitle.value = res.title || mode
      const missing = new Set<number>()
      for (const tr of res.tracks) {
        if (!tr.alreadyInLibrary) missing.add(tr.id)
      }
      selectedIds.value = missing
    } else {
      discoveredTracks.value = []
      showSnack(res?.error || '获取曲目列表失败', 'error')
    }
  } finally {
    discovering.value = false
  }
}

function toggleSelect(id: number): void {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function selectAllMissing(): void {
  const next = new Set<number>()
  for (const tr of discoveredTracks.value) {
    if (!tr.alreadyInLibrary) next.add(tr.id)
  }
  selectedIds.value = next
}

function clearSelection(): void {
  selectedIds.value = new Set()
}

async function downloadSelected(): Promise<void> {
  const ids = [...selectedIds.value]
  if (ids.length === 0) {
    showSnack('请先勾选需要下载的歌曲', 'warning')
    return
  }
  const knownTracks = discoveredTracks.value
    .filter((tr) => selectedIds.value.has(tr.id))
    .map((tr) => ({ id: tr.id, stem: tr.suggestedStem }))
  const res = (await window.cockpit.command('aidj.ncm-download', {
    targets: ids.map(String),
    subfolder: discoveredTitle.value || discoverMode.value,
    knownTracks
  })) as { ok: boolean; message?: string; error?: string }
  if (res?.ok) {
    showSnack(res.message || '已启动后台下载任务', 'success')
  } else {
    showSnack(res?.error || '启动下载失败', 'error')
  }
}

async function downloadTrendingBatch(): Promise<void> {
  const mode =
    discoverMode.value === 'soar' ||
    discoverMode.value === 'new' ||
    discoverMode.value === 'original' ||
    discoverMode.value === 'daily'
      ? discoverMode.value
      : 'trending'
  const res = (await window.cockpit.command('aidj.ncm-trending', {
    mode,
    limit: 30,
    skipExisting: true
  })) as { ok: boolean; message?: string; error?: string }
  if (res?.ok) showSnack(res.message || '已启动榜单增量下载', 'success')
  else showSnack(res?.error || '启动失败', 'error')
}

async function parseCustomUrl(): Promise<void> {
  const q = customInput.value.trim()
  if (!q) {
    showSnack('请输入歌单/专辑/歌曲链接或 ID', 'warning')
    return
  }
  const isAlbum = /album/i.test(q)
  activeTab.value = 'discover'
  await runDiscover(isAlbum ? 'album' : 'playlist', q)
}

async function downloadCustomUrl(): Promise<void> {
  const q = customInput.value.trim()
  if (!q) {
    showSnack('请输入歌单/专辑/歌曲链接或 ID', 'warning')
    return
  }
  const res = (await window.cockpit.command('aidj.ncm-download', {
    targets: [q]
  })) as { ok: boolean; message?: string; error?: string }
  if (res?.ok) showSnack(res.message || '已启动下载任务', 'success')
  else showSnack(res?.error || '启动下载失败', 'error')
}

async function saveWatchedPlaylists(list: WatchedPlaylist[]): Promise<void> {
  watchedPlaylists.value = list
  await window.cockpit.command('aidj.update-config', {
    path: 'preferences.ncm_watched_playlists',
    value: list
  })
}

async function addWatchedPlaylist(): Promise<void> {
  const raw = customInput.value.trim()
  if (!raw) {
    showSnack('请先输入歌单链接或 ID', 'warning')
    return
  }
  const m = raw.match(/id=(\d+)/i) || raw.match(/(\d+)/)
  const id = m ? m[1] : raw
  if (watchedPlaylists.value.some((p) => p.id === id)) {
    showSnack('该歌单已在收藏列表中', 'info')
    return
  }
  const next = [...watchedPlaylists.value, { id, name: `歌单 ${id}` }]
  await saveWatchedPlaylists(next)
  customInput.value = ''
  showSnack(`已添加歌单 ${id} 到同步列表`, 'success')
}

async function removeWatchedPlaylist(id: string): Promise<void> {
  await saveWatchedPlaylists(watchedPlaylists.value.filter((p) => p.id !== id))
}

function previewWatchedPlaylist(id: string): void {
  activeTab.value = 'discover'
  void runDiscover('playlist', id)
}

async function syncAllWatchedPlaylists(): Promise<void> {
  syncingPlaylists.value = true
  try {
    const res = (await window.cockpit.command('aidj.ncm-sync-playlists')) as {
      ok: boolean
      message?: string
      error?: string
    }
    if (res?.ok) showSnack(res.message || '已启动收藏歌单增量同步', 'success')
    else showSnack(res?.error || '启动同步失败', 'error')
  } finally {
    syncingPlaylists.value = false
  }
}

async function loadFolders(): Promise<void> {
  loadingFolders.value = true
  try {
    const res = (await window.cockpit.command('aidj.ncm-folders')) as {
      ok: boolean
      folders?: SubfolderItem[]
    }
    if (res?.ok && Array.isArray(res.folders)) {
      folders.value = res.folders
    }
  } finally {
    loadingFolders.value = false
  }
}

async function toggleFolder(folder: SubfolderItem): Promise<void> {
  const res = (await window.cockpit.command('aidj.ncm-toggle-folder', {
    name: folder.name
  })) as { ok: boolean; disabled?: boolean; error?: string }
  if (res?.ok) {
    showSnack(res.disabled ? `已禁用文件夹（曲库扫描将跳过）` : `已重新启用文件夹`, 'success')
    await loadFolders()
  } else {
    showSnack(res?.error || '操作失败', 'error')
  }
}

// Tokenless preview playback
async function playTrackPreview(track: DiscoveredTrack): Promise<void> {
  currentTrack.value = track
  streamLoading.value = true
  try {
    const res = (await window.cockpit.command('aidj.ncm-stream-url', {
      id: track.id
    })) as { ok: boolean; url?: string; error?: string }
    if (!res?.ok || !res.url) {
      showSnack(res?.error || '无法获取试听直链（可能需要 VIP 或登录凭据）', 'warning')
      isPlaying.value = false
      return
    }
    if (audioEl.value) {
      audioEl.value.src = res.url
      await audioEl.value.play()
      isPlaying.value = true
    }
  } catch (e) {
    showSnack(e instanceof Error ? e.message : '播放失败', 'error')
    isPlaying.value = false
  } finally {
    streamLoading.value = false
  }
}

function togglePreviewPlay(): void {
  if (!audioEl.value || !currentTrack.value) return
  if (audioEl.value.paused) {
    void audioEl.value.play()
    isPlaying.value = true
  } else {
    audioEl.value.pause()
    isPlaying.value = false
  }
}

function playNextPreview(): void {
  if (!currentTrack.value || discoveredTracks.value.length === 0) return
  const idx = discoveredTracks.value.findIndex((tr) => tr.id === currentTrack.value?.id)
  const next = discoveredTracks.value[(idx + 1) % discoveredTracks.value.length]
  if (next) void playTrackPreview(next)
}

async function downloadCurrentTrack(): Promise<void> {
  if (!currentTrack.value) return
  const tr = currentTrack.value
  const res = (await window.cockpit.command('aidj.ncm-download', {
    targets: [String(tr.id)],
    knownTracks: [{ id: tr.id, stem: tr.suggestedStem }]
  })) as { ok: boolean; message?: string; error?: string }
  if (res?.ok) showSnack(`已开始下载《${tr.name}》并自动入库`, 'success')
  else showSnack(res?.error || '下载失败', 'error')
}

function openFoldersTab(): void {
  activeTab.value = 'folders'
  void loadFolders()
}

onMounted(() => {
  void refreshStatus()
  void runDiscover('trending')
})

onUnmounted(() => {
  if (snackTimer) clearTimeout(snackTimer)
  if (audioEl.value) {
    audioEl.value.pause()
    audioEl.value.src = ''
  }
})
</script>

<template>
  <div class="ncm-view d-flex flex-column" style="height: 100%; min-height: 0">
    <!-- Top bar -->
    <div class="d-flex align-center justify-space-between px-4 py-3 flex-wrap ga-2 border-b">
      <div class="d-flex align-center ga-2 flex-wrap">
        <KitButton
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-arrow-left"
          :title="t('aidj.sessions.back', '返回')"
          @click="emit('back')"
        />
        <span class="text-subtitle-1 font-weight-bold">
          {{ t('aidj.ncm.title', '网易云发现与下载 (NCM)') }}
        </span>
        <KitChip size="inline" :tone="pyncmApproved && pyncmEnabled ? 'success' : 'warning'">
          PyNCM:
          {{ pyncmApproved && pyncmEnabled ? (pyncmAvailable ? '就绪' : '未安装') : '未开启' }}
        </KitChip>
        <KitChip
          size="inline"
          :tone="ncmCliAvailable ? (ncmCliConfigured ? 'success' : 'info') : 'neutral'"
        >
          ncm-cli: {{ ncmCliAvailable ? (ncmCliConfigured ? '已配置' : '未配置凭证') : '未安装' }}
        </KitChip>
      </div>
      <KitButton
        icon-only
        size="sm"
        variant="ghost"
        icon="mdi-refresh"
        :loading="detectLoading"
        :title="t('aidj.ncm.refresh_status', '刷新状态')"
        @click="refreshStatus"
      />
    </div>

    <!-- Tab Bar -->
    <div class="d-flex align-center ga-2 px-4 py-3 border-b flex-wrap">
      <KitButton
        :variant="activeTab === 'discover' ? 'primary' : 'secondary'"
        icon="mdi-compass-outline"
        @click="activeTab = 'discover'"
      >
        {{ t('aidj.ncm.tab_discover', '榜单与发现') }}
      </KitButton>
      <KitButton
        :variant="activeTab === 'playlists' ? 'primary' : 'secondary'"
        icon="mdi-playlist-music-outline"
        @click="activeTab = 'playlists'"
      >
        {{ t('aidj.ncm.tab_playlists', '歌单同步与合集') }}
      </KitButton>
      <KitButton
        :variant="activeTab === 'folders' ? 'primary' : 'secondary'"
        icon="mdi-folder-cog-outline"
        @click="openFoldersTab"
      >
        {{ t('aidj.ncm.tab_folders', '下载文件夹管理') }}
      </KitButton>
    </div>

    <!-- Main Scroll Area -->
    <div class="flex-grow-1 overflow-y-auto px-4 py-3 d-flex flex-column ga-3">
      <!-- Tab 1: Discover & Trending -->
      <template v-if="activeTab === 'discover'">
        <div class="d-flex align-center ga-2 flex-wrap">
          <KitButton
            :variant="discoverMode === 'trending' ? 'primary' : 'secondary'"
            @click="runDiscover('trending')"
          >
            今日热歌
          </KitButton>
          <KitButton
            :variant="discoverMode === 'soar' ? 'primary' : 'secondary'"
            @click="runDiscover('soar')"
          >
            飙升榜
          </KitButton>
          <KitButton
            :variant="discoverMode === 'new' ? 'primary' : 'secondary'"
            @click="runDiscover('new')"
          >
            新歌榜
          </KitButton>
          <KitButton
            :variant="discoverMode === 'daily' ? 'primary' : 'secondary'"
            @click="runDiscover('daily')"
          >
            每日推荐
          </KitButton>
        </div>

        <div class="d-flex align-center ga-2">
          <v-text-field
            v-model="searchQuery"
            placeholder="搜索歌曲、歌手或专辑..."
            density="compact"
            variant="outlined"
            hide-details
            class="flex-grow-1"
            @keyup.enter="runDiscover('search', searchQuery)"
          />
          <KitButton
            variant="secondary"
            icon="mdi-magnify"
            :loading="discovering"
            @click="runDiscover('search', searchQuery)"
          >
            搜索
          </KitButton>
        </div>

        <div
          v-if="discoveredTracks.length > 0"
          class="d-flex align-center justify-space-between flex-wrap ga-2"
        >
          <div class="d-flex align-center ga-2 flex-wrap">
            <span class="text-body-2 font-weight-medium">{{ discoveredTitle }}</span>
            <KitChip size="inline" tone="info">共 {{ discoveredTracks.length }} 首</KitChip>
            <KitChip size="inline" tone="success">未入库 {{ missingTracks.length }} 首</KitChip>
          </div>
          <div class="d-flex align-center ga-2 flex-wrap">
            <KitButton variant="ghost" @click="selectAllMissing">全选未入库</KitButton>
            <KitButton variant="ghost" @click="clearSelection">清空</KitButton>
            <KitButton
              variant="secondary"
              icon="mdi-lightning-bolt-outline"
              @click="downloadTrendingBatch"
            >
              一键增量下载榜单
            </KitButton>
            <KitButton variant="primary" icon="mdi-download" @click="downloadSelected">
              下载选中 ({{ selectedIds.size }})
            </KitButton>
          </div>
        </div>

        <KitEmpty
          v-if="!discovering && discoveredTracks.length === 0"
          icon="mdi-music-note-off"
          title="暂无曲目"
          text="点击上方榜单或输入关键词搜索，获取曲目列表"
        />

        <div v-else class="d-flex flex-column ga-2">
          <KitCard v-for="tr in discoveredTracks" :key="tr.id" variant="subtle" padding="sm">
            <div class="d-flex align-center justify-space-between ga-2">
              <div class="d-flex align-center ga-2 flex-grow-1" style="min-width: 0">
                <v-checkbox
                  :model-value="selectedIds.has(tr.id)"
                  density="compact"
                  hide-details
                  @update:model-value="toggleSelect(tr.id)"
                />
                <div class="d-flex flex-column" style="min-width: 0">
                  <div class="text-body-2 font-weight-medium text-truncate">
                    {{ tr.name }}
                  </div>
                  <div class="text-caption text-medium-emphasis text-truncate">
                    {{ tr.artists }}{{ tr.album ? ` · ${tr.album}` : '' }} ·
                    {{ formatDuration(tr.durationMs) }}
                  </div>
                </div>
              </div>
              <div class="d-flex align-center ga-2 flex-shrink-0">
                <KitChip v-if="tr.alreadyInLibrary" size="inline" tone="success">已在曲库</KitChip>
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-play-circle-outline"
                  :loading="streamLoading && currentTrack?.id === tr.id"
                  title="无 Token 试听"
                  @click="playTrackPreview(tr)"
                />
              </div>
            </div>
          </KitCard>
        </div>
      </template>

      <!-- Tab 2: Playlists & Collections -->
      <template v-else-if="activeTab === 'playlists'">
        <KitCard variant="subtle" padding="sm">
          <div class="text-subtitle-2 mb-2">解析或直接下载歌单 / 合集 / 单曲</div>
          <div class="d-flex align-center ga-2 flex-wrap">
            <v-text-field
              v-model="customInput"
              placeholder="粘贴网易云歌单/专辑/歌曲链接或 ID"
              density="compact"
              variant="outlined"
              hide-details
              class="flex-grow-1"
            />
            <KitButton variant="secondary" icon="mdi-magnify" @click="parseCustomUrl">
              解析列表
            </KitButton>
            <KitButton
              variant="secondary"
              icon="mdi-bookmark-plus-outline"
              @click="addWatchedPlaylist"
            >
              加入收藏同步
            </KitButton>
            <KitButton variant="primary" icon="mdi-download" @click="downloadCustomUrl">
              直接下载
            </KitButton>
          </div>
        </KitCard>

        <div class="d-flex align-center justify-space-between flex-wrap ga-2 mt-1">
          <div class="text-subtitle-2">常驻收藏歌单（增量更新曲库）</div>
          <KitButton
            variant="primary"
            icon="mdi-sync"
            :loading="syncingPlaylists"
            :disabled="watchedPlaylists.length === 0"
            @click="syncAllWatchedPlaylists"
          >
            一键扫描并下载未入库歌曲
          </KitButton>
        </div>

        <KitEmpty
          v-if="watchedPlaylists.length === 0"
          icon="mdi-playlist-plus"
          title="还没有收藏歌单"
          text="在上方输入歌单链接或 ID 并点击「加入收藏同步」，即可一键扫描更新曲库（YRC 优先，无则 LRC）"
        />

        <div v-else class="d-flex flex-column ga-2">
          <KitCard v-for="pl in watchedPlaylists" :key="pl.id" variant="subtle" padding="sm">
            <div class="d-flex align-center justify-space-between ga-2">
              <div>
                <div class="text-body-2 font-weight-medium">{{ pl.name || `歌单 ${pl.id}` }}</div>
                <div class="text-caption text-medium-emphasis">ID: {{ pl.id }}</div>
              </div>
              <div class="d-flex align-center ga-2">
                <KitButton
                  variant="secondary"
                  icon="mdi-eye-outline"
                  @click="previewWatchedPlaylist(pl.id)"
                >
                  查看曲目
                </KitButton>
                <KitButton
                  icon-only
                  size="sm"
                  variant="danger"
                  icon="mdi-delete-outline"
                  title="移除"
                  @click="removeWatchedPlaylist(pl.id)"
                />
              </div>
            </div>
          </KitCard>
        </div>
      </template>

      <!-- Tab 3: Subfolder Disable/Enable Manager -->
      <template v-else-if="activeTab === 'folders'">
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <div class="text-caption text-medium-emphasis">
            下载根目录：{{ downloadDir || '未配置' }}（以 "-" 开头的文件夹在曲库扫描时自动忽略）
          </div>
          <KitButton
            variant="secondary"
            icon="mdi-refresh"
            :loading="loadingFolders"
            @click="loadFolders"
          >
            刷新目录
          </KitButton>
        </div>

        <KitEmpty
          v-if="!loadingFolders && folders.length === 0"
          icon="mdi-folder-outline"
          title="暂无下载子文件夹"
          text="批量下载歌单或榜单后，文件会自动归档到子文件夹中，可在此一键禁用或启用"
        />

        <div v-else class="d-flex flex-column ga-2">
          <KitCard v-for="f in folders" :key="f.name" variant="subtle" padding="sm">
            <div class="d-flex align-center justify-space-between ga-2 flex-wrap">
              <div>
                <div class="d-flex align-center ga-2">
                  <span class="text-body-2 font-weight-medium">{{ f.name }}</span>
                  <KitChip size="inline" :tone="f.disabled ? 'warning' : 'success'">
                    {{ f.disabled ? '已禁用 (不进曲库)' : '已启用' }}
                  </KitChip>
                </div>
                <div class="text-caption text-medium-emphasis">{{ f.fileCount }} 个音频文件</div>
              </div>
              <KitButton
                :variant="f.disabled ? 'primary' : 'secondary'"
                :icon="f.disabled ? 'mdi-eye-outline' : 'mdi-eye-off-outline'"
                @click="toggleFolder(f)"
              >
                {{ f.disabled ? '重新启用' : '禁用 (- 开头)' }}
              </KitButton>
            </div>
          </KitCard>
        </div>
      </template>
    </div>

    <!-- Tokenless Preview Player Bar -->
    <div
      v-if="currentTrack"
      class="px-4 py-3 border-t d-flex align-center justify-space-between flex-wrap ga-2"
    >
      <div class="d-flex flex-column" style="min-width: 0; max-width: 45%">
        <span class="text-body-2 font-weight-medium text-truncate">{{ currentTrack.name }}</span>
        <span class="text-caption text-medium-emphasis text-truncate">{{
          currentTrack.artists
        }}</span>
      </div>
      <div class="d-flex align-center ga-2">
        <KitButton
          icon-only
          size="sm"
          variant="secondary"
          :icon="isPlaying ? 'mdi-pause' : 'mdi-play'"
          @click="togglePreviewPlay"
        />
        <KitButton
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-skip-next"
          title="下一首"
          @click="playNextPreview"
        />
        <KitButton variant="primary" icon="mdi-download" @click="downloadCurrentTrack">
          下载当前歌曲入库
        </KitButton>
      </div>
      <audio
        ref="audioEl"
        style="display: none"
        @ended="playNextPreview"
        @pause="isPlaying = false"
        @play="isPlaying = true"
      />
    </div>

    <v-snackbar v-model="snackOpen" :color="snackTone" location="bottom" timeout="2600">
      {{ snackText }}
    </v-snackbar>
  </div>
</template>
