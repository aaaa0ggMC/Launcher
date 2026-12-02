<script setup lang="ts">
defineOptions({ name: 'cockpit-settings' })

import {
  computed,
  inject,
  nextTick,
  ref,
  watch,
  onMounted,
  onActivated,
  onDeactivated,
  onBeforeUnmount
} from 'vue'
import type { ComponentPublicInstance, Ref } from 'vue'
import type { SettingsCategory, SettingsItem } from '@ui/ability-registry'
import AbilityIcon from '@ui/components/AbilityIcon.vue'
import SettingsCategoryView from '@ui/components/SettingsCategoryView.vue'
import { translate, translateTemplate } from '@ui/i18n'
import { useNavStack } from '@ui/back-nav'
import { scoreFields, type SearchField } from '@ui/composables/search'
import { KitButton, KitEmpty, KitTextField } from '@ui/kit'
import { settingsSessionMemory } from './session-memory'

/**
 * Settings page — consumes the injection list built & provided by App.vue
 * (`cockpit:settings`), so it never re-scans ability modules.
 *
 * Master-detail layout (AGENTS §11.8): a grouped, searchable category nav on
 * the left (「通用」= the settings ability's own sections, then one group per
 * ability sidebar category) and the active category on the right. Below
 * NARROW_PX of container width the nav collapses into a picker on top — no
 * horizontal scrolling. Search filters the nav and shows matching items inline.
 *
 * Other abilities open their own category via `useSettings().open(id)`, which
 * navigates here and calls `onActivate({ category, item })`.
 */

const NARROW_PX = 620

const injected = inject<Ref<SettingsCategory[]>>('cockpit:settings', ref([]))
const sections = computed<SettingsCategory[]>(() => injected.value)
const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

// ---------------------------------------------------------------------------
// Single-launch memory (module-level, survives remounts — page isn't cached)
// ---------------------------------------------------------------------------
const mem = settingsSessionMemory
let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null

const query = ref('')
/** 分类也是一个「整页切换」：进返回链（浏览器宿主写 history，App 宿主由 onBack pop） */
const catNav = useNavStack<string>(mem.category ?? '')
const activeCategoryId = computed<string | null>({
  get: () => catNav.current.value || null,
  set: (id) => {
    if (id) selectCategory(id)
  }
})
const highlight = ref<string | null>(null)

/** 右侧内容区自己滚动（页面本身不滚动，见 .settings-view）。 */
const contentEl = ref<HTMLElement | null>(null)
function findScroller(): HTMLElement | null {
  return contentEl.value
}
function saveScroll(el: HTMLElement): void {
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer)
  const id = activeCategoryId.value
  scrollSaveTimer = setTimeout(() => {
    if (id && id === activeCategoryId.value) mem.scrolls[id] = el.scrollTop
  }, 200)
}
function restoreScroll(): void {
  const el = findScroller()
  const top = activeCategoryId.value ? (mem.scrolls[activeCategoryId.value] ?? 0) : 0
  if (el && top > 0) el.scrollTop = top
}

function isMdiIcon(icon: string): boolean {
  return icon.startsWith('mdi')
}

watch(
  sections,
  (list) => {
    if (list.length && !list.some((c) => c.id === activeCategoryId.value)) {
      catNav.reset(list[0].id)
    }
  },
  { immediate: true }
)

watch(activeCategoryId, (id) => {
  if (id) mem.category = id
})

const trimmed = computed(() => query.value.trim().toLowerCase())
const searching = computed(() => trimmed.value.length > 0)

/**
 * 窄屏头部：搜索是低频操作（平时都是切分类 + 视觉浏览），默认只留「分类下拉 + 搜索图标」一行，
 * 点图标才展开搜索框——比原来「搜索框整行 + 下拉整行」少占约 56px。
 */
const searchOpen = ref(false)
const searchInputWrap = ref<HTMLElement | null>(null)
function openSearch(): void {
  searchOpen.value = true
  void nextTick(() => searchInputWrap.value?.querySelector('input')?.focus())
}
function closeSearch(): void {
  searchOpen.value = false
  query.value = ''
}

const activeCategory = computed<SettingsCategory | null>(() => {
  if (!sections.value.length) return null
  return sections.value.find((c) => c.id === activeCategoryId.value) ?? sections.value[0]
})

function catLabel(cat: SettingsCategory): string {
  return t('label.' + cat.label, cat.label)
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
function catFields(cat: SettingsCategory): SearchField[] {
  return [
    { text: catLabel(cat).toLowerCase(), weight: 3 },
    { text: cat.label.toLowerCase(), weight: 3 },
    { text: cat.abilityName.toLowerCase(), weight: 2 },
    { text: cat.description.toLowerCase(), weight: 2 },
    { text: cat.keywords.join(' ').toLowerCase(), weight: 1 }
  ].filter((f) => f.text)
}

function itemFields(item: SettingsItem): SearchField[] {
  return [
    { text: t('label.' + item.label, item.label).toLowerCase(), weight: 3 },
    { text: item.label.toLowerCase(), weight: 3 },
    { text: item.description.toLowerCase(), weight: 2 },
    { text: item.keywords.join(' ').toLowerCase(), weight: 1 }
  ].filter((f) => f.text)
}

/** Items to show for a category during search: matches, else all when the
 *  category itself matched. */
function itemsForSearch(cat: SettingsCategory, q: string): SettingsItem[] {
  const matched = cat.items.filter((i) => scoreFields(q, itemFields(i)) > 0)
  if (matched.length) return matched
  return scoreFields(q, catFields(cat)) > 0 ? cat.items : []
}

const resultGroups = computed(() => {
  const q = trimmed.value
  if (!q) return []
  return sections.value
    .map((cat) => ({ category: cat, items: itemsForSearch(cat, q) }))
    .filter((g) => g.items.length)
})

const resultCount = computed(() => resultGroups.value.reduce((n, g) => n + g.items.length, 0))

// ---------------------------------------------------------------------------
// Grouped nav: 「通用」(settings' own) first, then ability categories A→Z
// ---------------------------------------------------------------------------
interface NavGroup {
  label: string
  categories: SettingsCategory[]
}

const navGroups = computed<NavGroup[]>(() => {
  const visible = searching.value ? resultGroups.value.map((g) => g.category) : sections.value
  const general: SettingsCategory[] = []
  const byGroup = new Map<string, SettingsCategory[]>()
  for (const cat of visible) {
    if (cat.abilityId === 'settings') {
      general.push(cat)
      continue
    }
    const g = cat.abilityCategory || t('settings.group.other', '其他')
    if (!byGroup.has(g)) byGroup.set(g, [])
    byGroup.get(g)!.push(cat)
  }
  const lang = uiLang.value
  const groups: NavGroup[] = [...byGroup]
    .sort(([a], [b]) => a.localeCompare(b, lang))
    .map(([label, cats]) => ({
      label,
      categories: cats.sort((a, b) => catLabel(a).localeCompare(catLabel(b), lang))
    }))
  if (general.length)
    groups.unshift({ label: t('settings.group.general', '通用'), categories: general })
  return groups
})

/** Narrow-mode picker items (grouped via subheaders). */
const pickerItems = computed(() =>
  navGroups.value.flatMap((g) => [
    { type: 'subheader' as const, title: g.label },
    ...g.categories.map((c) => ({ title: catLabel(c), value: c.id }))
  ])
)

function selectCategory(id: string, mode: 'go' | 'reset' = 'go'): void {
  const el = findScroller()
  const prev = activeCategoryId.value
  if (el && prev && !searching.value) mem.scrolls[prev] = el.scrollTop
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer)
  // `reset` = 把它当内部根（回收旧层级），用于跨能力着陆；`go` = 正常入链一级
  if (mode === 'reset') catNav.reset(id)
  else catNav.go(id)
  highlight.value = null
  query.value = ''
  // 每个分类回到自己上次的位置（没来过 = 顶部），渲染后再定位
  void nextTick(() => {
    const target = findScroller()
    if (target) target.scrollTop = mem.scrolls[id] ?? 0
  })
}

/**
 * Called by the shell when another ability opens its settings
 * (`useSettings().open(...)` → `activate('settings', { category, item })`).
 *
 * 着陆是「新的内部根」（`reset`，不再入链一级）：返回键直接跨 ability 回到来源页。
 * 之前走 `go` 会多压一层「着陆前记住的分类」（通常是外观），返回先弹回它、再跨
 * ability，跟来源页差一层——用户体感就是「返回没回上一级，跑回设置的外观去了」。
 * `reset` 会连带回收对应的 history 层级（`back-nav` 的 `resetInternal`），不会残留
 * 失效条目；历史里更早的设置层级在跨能力返回时由外壳继续向后弹（见 `onPopState`）。
 */
function onActivate(target: unknown): void {
  const tgt = (target ?? {}) as { category?: unknown; item?: unknown }
  const id = typeof tgt.category === 'string' ? tgt.category : null
  if (!id || !sections.value.some((c) => c.id === id)) return
  selectCategory(id, 'reset')
  highlight.value = typeof tgt.item === 'string' ? tgt.item : null
}

/** 外壳的返回键（系统返回 / 浏览器返回）经过这里：先弹分类层级，再让外壳切 ability。 */
function onBack(): boolean {
  if (!catNav.back()) return false
  const id = catNav.current.value
  void nextTick(() => {
    const el = findScroller()
    if (el) el.scrollTop = mem.scrolls[id] ?? 0
  })
  return true
}

// ---------------------------------------------------------------------------
// Responsive: container width, not window breakpoints (AGENTS §11.8)
// ---------------------------------------------------------------------------
const rootEl = ref<HTMLElement | null>(null)
const narrow = ref(false)
let ro: ResizeObserver | null = null

/**
 * 铺满宿主可视区、左右各自滚动（同 campusinfo / AIDJ）：根元素绝对定位，
 * 宿主包裹层的 min-height 临时置 0，避免外层再出一条滚动条；离开页面时还原。
 */
function holdHost(): void {
  const wrap = rootEl.value?.parentElement
  if (wrap) wrap.style.minHeight = '0px'
}
function releaseHost(): void {
  const wrap = rootEl.value?.parentElement
  if (wrap) wrap.style.minHeight = ''
}

// -- single-launch memory lifecycle -------------------------------------------
function captureScroll(): void {
  const el = findScroller()
  if (el) saveScroll(el)
}
function bindScroll(on: boolean): void {
  const el = findScroller()
  if (!el) return
  if (on) el.addEventListener('scroll', captureScroll)
  else el.removeEventListener('scroll', captureScroll)
}
onMounted(() => {
  holdHost()
  restoreScroll()
  bindScroll(true)
  if (rootEl.value) {
    ro = new ResizeObserver(([entry]) => {
      narrow.value = entry.contentRect.width < NARROW_PX
    })
    ro.observe(rootEl.value)
  }
})
onActivated(() => {
  holdHost()
  restoreScroll()
  bindScroll(true)
})
onDeactivated(() => {
  captureScroll()
  bindScroll(false)
  releaseHost()
})
onBeforeUnmount(() => {
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer)
  scrollSaveTimer = null
  bindScroll(false)
  releaseHost()
  ro?.disconnect()
})

/** 每个设置项组件的实例（ref 收集），用于 toMarkdown 深入导出当前配置值。 */
const itemRefs = new Map<string, ComponentPublicInstance | null>()
function setItemRef(id: string, inst: ComponentPublicInstance | null): void {
  itemRefs.set(id, inst)
}

/** 分类 / 设置项的描述（走 desc.<id> 翻译，回退原文）。 */
function catDesc(cat: SettingsCategory): string {
  return translate(uiLang.value, 'desc.' + cat.id, cat.description)
}
function itemDesc(item: SettingsItem): string {
  return translate(uiLang.value, 'desc.' + item.id, item.description)
}

/** 设置项组件可选的深入导出钩子：返回当前配置值的 markdown 文本。 */
type MarkdownExport = { toMarkdown?: () => string }

/** Export all injected settings sections as markdown: labels + descriptions
 *  (localized), and — when an item component exposes `toMarkdown()` — the
 *  actual current configuration values. */
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'settings.mdHeading')]
  if (sections.value.length === 0) {
    lines.push(`- ${translate(uiLang.value, 'settings.empty')}`)
    return lines.join('\n')
  }
  for (const cat of sections.value) {
    const desc = catDesc(cat)
    lines.push('', `### ${catLabel(cat)}${desc ? ` — ${desc}` : ''}`)
    for (const item of cat.items) {
      const ilabel = translate(uiLang.value, 'label.' + item.label, item.label)
      const idesc = itemDesc(item)
      const inst = itemRefs.get(item.id)
      const detail =
        inst && typeof (inst as MarkdownExport).toMarkdown === 'function'
          ? (inst as MarkdownExport).toMarkdown!()
          : ''
      const head = `- **${ilabel}**${idesc ? ` — ${idesc}` : ''}`
      lines.push(detail ? `${head}\n  ${detail}` : head)
    }
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown, onActivate, onBack })
</script>

<template>
  <div ref="rootEl" class="settings-view d-flex flex-column">
    <!-- 窄模式不显示页头：app-bar 已有标题，把高度留给内容 -->
    <div v-if="!narrow" class="flex-shrink-0 pb-4">
      <div class="text-h6 font-weight-medium pb-1">
        {{ translate(uiLang, 'ability.settings.name') }}
      </div>
      <div class="text-body-2 on-surface-variant">
        {{ translate(uiLang, 'settings.caption') }}
      </div>
    </div>

    <div
      v-if="sections.length"
      class="settings-layout flex-grow-1 min-h-0 d-flex"
      :class="narrow ? 'flex-column' : 'ga-4'"
    >
      <!-- 宽：左侧分组导航（自己滚动）；窄：顶部搜索 + 分类下拉（固定） -->
      <aside v-if="!narrow" class="settings-nav d-flex flex-column min-h-0 flex-shrink-0">
        <div class="flex-shrink-0 pb-2">
          <KitTextField
            v-model="query"
            size="md"
            prefix-icon="mdi-magnify"
            :placeholder="translate(uiLang, 'settings.searchPlaceholder')"
            clearable
            @clear="query = ''"
          />
        </div>
        <nav class="settings-nav-list min-h-0" aria-label="Settings categories">
          <template v-for="g in navGroups" :key="g.label">
            <div class="settings-nav-group">{{ g.label }}</div>
            <button
              v-for="cat in g.categories"
              :key="cat.id"
              type="button"
              class="settings-nav-item"
              :class="{ 'is-active': !searching && activeCategory?.id === cat.id }"
              @click="selectCategory(cat.id)"
            >
              <v-icon v-if="isMdiIcon(cat.icon)" size="18" class="flex-shrink-0">{{
                cat.icon
              }}</v-icon>
              <AbilityIcon v-else :icon="cat.icon" :size="18" class="flex-shrink-0" />
              <span class="settings-nav-title text-truncate">{{ catLabel(cat) }}</span>
            </button>
          </template>
          <div
            v-if="searching && !navGroups.length"
            class="text-body-2 on-surface-variant px-3 py-2"
          >
            {{ translate(uiLang, 'settings.searchEmpty') }}
          </div>
        </nav>
      </aside>

      <div v-else class="settings-narrow-bar d-flex align-center ga-2 pb-3 flex-shrink-0">
        <!-- 平时：分类下拉（主操作）+ 搜索图标；点图标才换成搜索框（带回退） -->
        <template v-if="!searchOpen">
          <v-select
            :model-value="activeCategory?.id"
            :items="pickerItems"
            :aria-label="t('settings.jumpTo', '设置分类')"
            :menu-props="{ contentClass: 'kit-popover' }"
            variant="solo-filled"
            flat
            rounded="lg"
            hide-details
            class="settings-narrow-picker"
            @update:model-value="(id: string) => selectCategory(id)"
          />
          <KitButton
            icon-only
            size="md"
            variant="ghost"
            icon="mdi-magnify"
            :title="t('settings.searchAction', '搜索设置')"
            :aria-label="t('settings.searchAction', '搜索设置')"
            @click="openSearch"
          />
        </template>
        <template v-else>
          <KitButton
            icon-only
            size="md"
            variant="ghost"
            icon="mdi-arrow-left"
            :title="t('settings.searchBack', '返回分类')"
            :aria-label="t('settings.searchBack', '返回分类')"
            @click="closeSearch"
          />
          <div ref="searchInputWrap" class="settings-narrow-search">
            <KitTextField
              v-model="query"
              size="md"
              prefix-icon="mdi-magnify"
              :placeholder="translate(uiLang, 'settings.searchPlaceholder')"
              clearable
              @clear="query = ''"
            />
          </div>
        </template>
      </div>

      <!-- 内容：自己滚动 -->
      <section ref="contentEl" class="settings-content flex-grow-1 min-w-0 min-h-0">
        <template v-if="searching">
          <template v-if="resultGroups.length">
            <div class="text-body-2 on-surface-variant pb-3">
              {{ translateTemplate(uiLang, 'settings.resultCount', { n: String(resultCount) }) }}
            </div>
            <SettingsCategoryView
              v-for="g in resultGroups"
              :key="g.category.id"
              :category="g.category"
              :items="g.items"
              compact-header
              class="pb-6"
              @item-ref="setItemRef"
            />
          </template>
          <KitEmpty
            v-else
            icon="mdi-magnify-close"
            :title="translate(uiLang, 'settings.searchEmpty')"
            :description="translate(uiLang, 'settings.searchEmptyText')"
          />
        </template>
        <SettingsCategoryView
          v-else-if="activeCategory"
          :key="activeCategory.id"
          :category="activeCategory"
          :highlight="highlight"
          :compact-header="narrow"
          @item-ref="setItemRef"
        />
      </section>
    </div>

    <KitEmpty
      v-else
      icon="mdi-tune"
      :title="translate(uiLang, 'settings.empty')"
      :description="translate(uiLang, 'settings.emptyText')"
    />
  </div>
</template>

<style scoped>
/* 铺满宿主滚动容器的可视区；inset 16px 对应宿主 v-container 的 pa-4（同 campusinfo） */
.settings-view {
  position: absolute;
  inset: 16px;
  overflow: hidden;
  min-width: 0;
}
.settings-nav {
  width: 200px;
}
.settings-nav-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  flex: 1 1 auto;
}
.settings-nav-group {
  min-height: 28px;
  padding: 10px 10px 4px;
  font-size: 0.75rem;
  font-weight: 600;
  opacity: 0.65;
}
.settings-nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--kit-radius-md, 8px);
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.875rem;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.settings-nav-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.settings-nav-item.is-active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
  font-weight: 500;
}
.settings-nav-title {
  min-width: 0;
  flex: 1 1 auto;
}
.settings-narrow-bar > * {
  min-width: 0;
}
/* 分类下拉与搜索框吃满剩余宽度；图标按钮保持方形不拉伸 */
.settings-narrow-picker,
.settings-narrow-search {
  flex: 1 1 auto;
  min-width: 0;
}
.settings-content {
  overflow-y: auto;
  /* 给滚动条留出空间，内容不贴着滚动条 */
  padding-right: 8px;
}
</style>
