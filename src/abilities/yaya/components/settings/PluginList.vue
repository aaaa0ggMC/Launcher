<script setup lang="ts">
import { useI18n } from '@ui/i18n'
import { KitChip, KitProgress, KitSwitch, KitTextField } from '@ui/kit'
import { computed, inject, ref } from 'vue'
import type { Ref } from 'vue'
import type { PluginInfo } from '../../services/plugins/types'
import type { YayaConfig } from '../../types'
import { isPluginEnabled, pluginFallbackIcon, setPluginEnabled } from './plugin-state'

defineOptions({ name: 'cockpit-yaya-settings-plugin-list' })

const props = defineProps<{
  plugins: PluginInfo[]
  config: YayaConfig
  loading: boolean
}>()

const emit = defineEmits<{
  (e: 'select', plugin: PluginInfo): void
}>()

const lang = inject('cockpit:lang', ref('zh')) as Ref<string>
const { t, te } = useI18n(lang)

const query = ref('')

/** 一行 = 一个内置插件 + 命中的工具数（0 = 插件本身命中，不显示） */
interface PluginRow {
  plugin: PluginInfo
  matchedTools: number
}

const rows = computed<PluginRow[]>(() => {
  const q = query.value.trim().toLowerCase()
  return props.plugins
    .filter((plugin) => plugin.kind === 'builtin')
    .map((plugin) => {
      if (!q) return { plugin, matchedTools: 0 }
      const hitPlugin =
        plugin.label.toLowerCase().includes(q) || plugin.description.toLowerCase().includes(q)
      if (hitPlugin) return { plugin, matchedTools: 0 }
      const matchedTools = plugin.tools.filter(
        (tool) =>
          tool.name.toLowerCase().includes(q) ||
          tool.wireName.toLowerCase().includes(q) ||
          tool.description.toLowerCase().includes(q)
      ).length
      return { plugin, matchedTools }
    })
    .filter((row) => !query.value.trim() || row.matchedTools > 0)
})

function openRow(plugin: PluginInfo): void {
  emit('select', plugin)
}

function toggleEnabled(plugin: PluginInfo, on: boolean): void {
  setPluginEnabled(props.config, plugin, on)
}
</script>

<template>
  <div class="plugin-list d-flex flex-column ga-3">
    <div class="text-caption text-medium-emphasis">
      {{ t('yaya.settings.plugins.desc', '插件为助手提供工具；点进去可查看文档、逐个启停工具') }}
    </div>

    <KitTextField
      v-model="query"
      :label="t('yaya.settings.plugins.search', '搜索插件')"
      :placeholder="t('yaya.settings.plugins.search_placeholder', '按名称、描述或工具名搜索')"
      prefix-icon="mdi-magnify"
      clearable
    />

    <!--
      初次加载（一份插件数据都没有）才整块替换；后台刷新时保留列表，
      只在顶部叠一条进度线，几何与滚动位置都不动。
    -->
    <div
      v-if="loading && plugins.length === 0"
      class="d-flex flex-column align-center justify-center ga-2 py-6 text-medium-emphasis"
    >
      <v-icon icon="mdi-loading" color="primary" size="24" class="plugin-spin" />
      <span class="text-body-2">
        {{ t('yaya.settings.plugins.loading', '正在加载插件列表…') }}
      </span>
    </div>
    <div
      v-else-if="rows.length === 0"
      class="d-flex flex-column align-center justify-center ga-2 py-6 text-medium-emphasis"
    >
      <v-icon :icon="query ? 'mdi-magnify-close' : 'mdi-puzzle-outline'" size="32" />
      <span class="text-body-2">
        {{
          query
            ? t('yaya.settings.plugins.filter_empty', '没有匹配的插件')
            : t('yaya.settings.plugins.empty', '暂无可用的内置插件')
        }}
      </span>
    </div>
    <div v-else class="plugin-rows d-flex flex-column ga-2">
      <div v-if="loading" class="refresh-line" aria-hidden="true">
        <KitProgress indeterminate :height="2" />
      </div>
      <div
        v-for="row in rows"
        :key="row.plugin.id"
        class="plugin-row d-flex align-center ga-3 pa-3 rounded-lg border"
        role="button"
        :aria-label="row.plugin.label"
        tabindex="0"
        @click="openRow(row.plugin)"
        @keydown.enter.prevent="openRow(row.plugin)"
        @keydown.space.prevent="openRow(row.plugin)"
      >
        <v-icon
          :icon="row.plugin.icon || pluginFallbackIcon(row.plugin)"
          color="primary"
          size="24"
          class="flex-shrink-0"
        />
        <div class="row-main">
          <div class="d-flex align-center flex-wrap ga-2">
            <span class="font-weight-bold text-subtitle-2">{{ row.plugin.label }}</span>
            <KitChip size="inline" tone="neutral" variant="soft" class="chip-pad flex-shrink-0">
              {{
                te(
                  'yaya.settings.plugins.tools_count',
                  { n: String(row.plugin.tools.length) },
                  '{n} 个工具'
                )
              }}
            </KitChip>
            <span v-if="row.matchedTools > 0" class="text-caption text-primary matched-tip">
              {{
                te(
                  'yaya.settings.plugins.matched_tools',
                  { n: String(row.matchedTools) },
                  '匹配 {n} 个工具'
                )
              }}
            </span>
          </div>
          <div class="text-caption text-medium-emphasis row-desc">{{ row.plugin.description }}</div>
        </div>
        <v-icon
          v-if="row.plugin.status.state === 'connecting'"
          icon="mdi-loading"
          size="16"
          color="primary"
          class="flex-shrink-0 plugin-spin"
        />
        <span
          v-else-if="row.plugin.status.state === 'error'"
          class="status-dot status-dot--error flex-shrink-0"
          :title="row.plugin.status.message || t('yaya.settings.plugins.status_error', '错误')"
        />
        <v-icon icon="mdi-chevron-right" class="row-chevron flex-shrink-0" />
        <!-- 开关单独一层：点击 / 按键都不触发行进详情 -->
        <div class="row-switch flex-shrink-0" @click.stop @keydown.stop>
          <KitSwitch
            :model-value="isPluginEnabled(config, row.plugin)"
            size="sm"
            @update:model-value="toggleEnabled(row.plugin, $event)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.plugin-list {
  width: 100%;
  min-width: 0;
}

/* 列表容器：相对定位，供刷新进度线定位用（绝对定位，不占布局） */
.plugin-rows {
  position: relative;
  min-width: 0;
}

.refresh-line {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  border-radius: 2px;
  overflow: hidden;
  z-index: 1;
}

.plugin-row {
  cursor: pointer;
  background: rgba(var(--v-theme-surface-variant), 0.12);
  border-color: rgba(var(--v-theme-surface-bright), 0.2) !important;
}

/* chip：默认密度 + 显式内边距，label 不贴边框 */
.chip-pad {
  padding-block: 4px;
  min-height: 24px;
}

/* 插件描述一行省略，行高保持稳定 */
.row-desc {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.matched-tip {
  white-space: nowrap;
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}

.status-dot--error {
  background: rgb(var(--v-theme-error));
}

/* 文字区按 0 起算宽度：长描述只会让自己省略 / 换行，不会把图标、开关挤到下一行 */
.row-main {
  flex: 1 1 0;
  min-width: 0;
}

/* 窄屏：一行 = 图标 | 名称 + 两行描述 | 开关；整行可点，省掉箭头 */
@media (max-width: 560px) {
  .plugin-row {
    gap: 10px !important;
    padding: 10px 8px 10px 12px !important;
  }

  .row-chevron {
    display: none;
  }

  .row-desc {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
  }
}

/* 触屏设备：开关的触摸热区不小于 48px */
.plugin-spin {
  animation: yaya-plugin-spin 0.9s linear infinite;
}

@keyframes yaya-plugin-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (pointer: coarse) {
  .plugin-rows :deep(.kit-switch) {
    min-width: 48px;
    min-height: 48px;
    justify-content: center;
  }
}
</style>
