<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-route-side-drawer' })

import { ref, computed } from 'vue'
import { KitButton, KitCard, KitChip, KitTextField, useKitSurface } from '@ui/kit'
import type { Route } from '../types'
import { isRouteIntersectingCircle } from '../route-parser'
import { useYarjCompact } from '../composables/useYarjCompact'
import { useSwipeDismiss } from '../composables/useSwipeDismiss'

const props = defineProps<{
  modelValue: boolean
  routes: Route[]
  activeRouteId: string | null
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', val: boolean): void
  (e: 'selectRoute', route: Route): void
  (e: 'openDetail', route: Route): void
  (e: 'toggleActive', routeId: string): void
  (e: 'deleteRoute', route: Route): void
}>()

const compact = useYarjCompact()
useKitSurface()
const swipe = useSwipeDismiss(
  computed(() => props.modelValue),
  () => emit('update:modelValue', false)
)

const searchQuery = ref('')
const selectedActivity = ref<string>('all')

const activityFilters = [
  { value: 'all', label: '全部' },
  { value: 'cycling', label: '骑行' },
  { value: 'running', label: '跑步' },
  { value: 'walking', label: '健步' },
  { value: 'hiking', label: '徒步' }
]

function formatDuration(sec: number): string {
  if (!sec || sec < 0) return '00:00'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

function formatDate(iso: string | null): string {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return iso
  }
}

// 过滤后的航线列表（支持关键词与 :gps(lon, lat, km) 空间区域相交）
const filteredRoutes = computed<Route[]>(() => {
  let list = props.routes

  if (selectedActivity.value !== 'all') {
    list = list.filter((r) => r.activityType === selectedActivity.value)
  }

  const query = searchQuery.value.trim().toLowerCase()
  if (!query) return list

  // 解析 :gps(lon, lat, km) 指令
  const gpsMatch = /:gps(?:\(([^)]+)\))?/i.exec(query)
  if (gpsMatch) {
    const args = (gpsMatch[1] || '').trim()
    if (args) {
      const parts = args
        .replace(/km/gi, '')
        .split(/[,;\s]+/)
        .map(parseFloat)
        .filter((n) => !Number.isNaN(n))
      if (parts.length >= 2) {
        const targetLon = parts[0]
        const targetLat = parts[1]
        const radiusKm = parts.length >= 3 ? parts[2] : 5
        list = list.filter((r) => isRouteIntersectingCircle(r, targetLon, targetLat, radiusKm))
      }
    }
  }

  // 移除指令后的文本关键字过滤
  const cleanQuery = query.replace(/:gps(?:\([^)]*\))?/gi, '').trim()
  if (!cleanQuery) return list

  return list.filter((r) => {
    return (
      r.name.toLowerCase().includes(cleanQuery) ||
      (r.desc && r.desc.toLowerCase().includes(cleanQuery)) ||
      (r.activityType && r.activityType.toLowerCase().includes(cleanQuery)) ||
      (r.startTime && r.startTime.includes(cleanQuery))
    )
  })
})

function close(): void {
  emit('update:modelValue', false)
}

function onRouteClick(route: Route): void {
  emit('selectRoute', route)
}
</script>

<template>
  <Transition name="drawer-slide">
    <div
      v-if="modelValue"
      v-privacy="'yarj.location'"
      class="yarj-route-drawer kit-popover"
      :class="{ 'is-compact': compact }"
      :style="swipe.style.value"
      v-on="swipe.handlers"
      @click.capture="swipe.onClickCapture"
    >
      <!-- 抽屉头部 -->
      <div class="pa-4 pb-2 border-b d-flex align-center justify-space-between flex-shrink-0">
        <div class="d-flex align-center ga-2">
          <v-icon color="primary" size="24">mdi-routes</v-icon>
          <span class="text-subtitle-1 font-weight-bold">运动轨迹航线</span>
          <KitChip size="inline" tone="primary" variant="soft" class="font-weight-medium">
            {{ filteredRoutes.length }} / {{ routes.length }}
          </KitChip>
        </div>
        <KitButton icon-only size="sm" variant="ghost" icon="mdi-close" @click="close" />
      </div>

      <!-- 搜索与空间筛选 -->
      <div class="px-4 py-3 border-b flex-shrink-0">
        <KitTextField
          v-model="searchQuery"
          size="sm"
          clearable
          prefix-icon="mdi-magnify"
          placeholder="搜索航线名称或 :gps(经度, 纬度, 距离km)"
          class="mb-2"
        />

        <div class="d-flex align-center justify-space-between flex-wrap ga-1">
          <div class="d-flex ga-1 flex-wrap">
            <KitChip
              v-for="act in activityFilters"
              :key="act.value"
              size="inline"
              interactive
              :active="selectedActivity === act.value"
              :tone="selectedActivity === act.value ? 'primary' : 'neutral'"
              :variant="selectedActivity === act.value ? 'soft' : 'outline'"
              @click="selectedActivity = act.value"
            >
              {{ act.label }}
            </KitChip>
          </div>

          <!-- 若有当前聚焦航线，提示重置聚焦 -->
          <KitButton
            v-if="activeRouteId"
            variant="ghost"
            icon="mdi-eye-off-outline"
            @click="emit('toggleActive', '')"
          >
            显示全部航线
          </KitButton>
        </div>
      </div>

      <!-- 航线卡片列表 -->
      <div class="route-list-body flex-grow-1 overflow-y-auto pa-4">
        <div v-if="filteredRoutes.length === 0" class="text-center py-12 text-disabled">
          <v-icon size="48" class="mb-2 opacity-50">mdi-map-marker-distance</v-icon>
          <div>暂无符合条件的运动航线</div>
          <div class="text-caption mt-1">支持输入 :gps(114.4, 30.5, 5km) 检索穿过该区域的轨迹</div>
        </div>

        <div v-else class="d-flex flex-column ga-3">
          <KitCard
            v-for="route in filteredRoutes"
            :key="route.id"
            variant="subtle"
            padding="sm"
            :class="[
              'route-card cursor-pointer flex-shrink-0',
              { 'route-card-active': activeRouteId === route.id }
            ]"
            @click="onRouteClick(route)"
          >
            <div>
              <div class="d-flex align-center justify-space-between mb-2">
                <div class="d-flex align-center ga-2 min-w-0">
                  <v-icon
                    size="20"
                    :color="
                      route.activityType === 'cycling'
                        ? 'primary'
                        : route.activityType === 'running'
                          ? 'secondary'
                          : route.activityType === 'walking'
                            ? 'success'
                            : route.activityType === 'hiking'
                              ? 'warning'
                              : 'info'
                    "
                  >
                    {{
                      route.activityType === 'cycling'
                        ? 'mdi-bike'
                        : route.activityType === 'running'
                          ? 'mdi-run'
                          : route.activityType === 'walking'
                            ? 'mdi-walk'
                            : route.activityType === 'hiking'
                              ? 'mdi-hiking'
                              : 'mdi-routes'
                    }}
                  </v-icon>
                  <span class="text-subtitle-2 font-weight-bold text-truncate">{{
                    route.name
                  }}</span>
                </div>

                <div class="d-flex align-center ga-1 flex-shrink-0">
                  <!-- 独立聚焦开关（降低其他路线存在感，防止光污染） -->
                  <KitButton
                    icon-only
                    size="sm"
                    :variant="activeRouteId === route.id ? 'tonal' : 'ghost'"
                    :icon="activeRouteId === route.id ? 'mdi-lightbulb' : 'mdi-lightbulb-outline'"
                    :title="
                      activeRouteId === route.id ? '取消单独高亮' : '高亮此航线并暗化其余航线'
                    "
                    @click.stop="emit('toggleActive', activeRouteId === route.id ? '' : route.id)"
                  />

                  <!-- 详情看板 -->
                  <KitButton
                    icon-only
                    size="sm"
                    variant="ghost"
                    icon="mdi-chart-box-outline"
                    title="查看完整运动数据看板"
                    @click.stop="emit('openDetail', route)"
                  />

                  <!-- 从库中移除此记录 -->
                  <KitButton
                    icon-only
                    size="sm"
                    variant="danger"
                    icon="mdi-delete-outline"
                    title="从数据库移除此航线记录"
                    @click.stop="emit('deleteRoute', route)"
                  />
                </div>
              </div>

              <!-- 数据统计条 -->
              <div
                class="d-flex align-center justify-space-between text-caption text-medium-emphasis"
              >
                <div>
                  <span class="font-weight-bold text-high-emphasis text-body-2">
                    {{ (route.totalDistanceM / 1000).toFixed(2) }}
                  </span>
                  km
                </div>
                <div>
                  <span class="font-weight-bold text-high-emphasis text-body-2">
                    {{ route.avgSpeedKmh }}
                  </span>
                  km/h
                </div>
                <div>
                  {{ formatDuration(route.durationSec) }}
                </div>
                <div>
                  {{ formatDate(route.startTime) }}
                </div>
              </div>

              <!-- 次要指标徽章条（心率、卡路里、步数、设备） -->
              <div
                v-if="route.avgHr || route.calories || route.steps || route.deviceType"
                class="d-flex align-center ga-3 mt-2 pt-2 border-t text-caption text-medium-emphasis flex-wrap"
              >
                <div v-if="route.avgHr" class="d-flex align-center ga-1 text-error">
                  <v-icon size="14">mdi-heart-pulse</v-icon>
                  <span>{{ route.avgHr }} bpm</span>
                </div>
                <div v-if="route.calories" class="d-flex align-center ga-1 text-warning">
                  <v-icon size="14">mdi-fire</v-icon>
                  <span>{{ route.calories }} kcal</span>
                </div>
                <div v-if="route.steps" class="d-flex align-center ga-1 text-info">
                  <v-icon size="14">mdi-shoe-sneaker</v-icon>
                  <span>{{ route.steps.toLocaleString() }} 步</span>
                </div>
                <div
                  v-if="route.deviceType"
                  class="d-flex align-center ga-1 ml-auto text-medium-emphasis"
                >
                  <v-icon size="14">
                    {{
                      route.deviceType === 'smart_watch'
                        ? 'mdi-watch'
                        : route.deviceType === 'indoor'
                          ? 'mdi-home-fitness'
                          : 'mdi-cellphone'
                    }}
                  </v-icon>
                  <span>{{
                    route.deviceType === 'smart_watch'
                      ? '手表'
                      : route.deviceType === 'indoor'
                        ? '室内'
                        : '手机'
                  }}</span>
                </div>
              </div>
            </div>
          </KitCard>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.yarj-route-drawer {
  position: absolute;
  top: 16px;
  right: 16px;
  bottom: 16px;
  width: 420px;
  max-width: calc(100% - 32px);
  z-index: 25;
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.28);
  border-radius: 18px;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.4);
  overflow: hidden;
  user-select: none;
}

.yarj-route-drawer.is-compact {
  /* 让出顶部菜单的下拉把手 */
  top: 32px;
  right: 8px;
  bottom: 8px;
  left: 8px;
  width: auto;
  max-width: none;
  touch-action: pan-y;
}

.route-list-body {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}

.route-list-body::-webkit-scrollbar {
  width: 6px;
}

.route-list-body::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface-variant), 0.4);
  border-radius: 3px;
}

.route-card {
  flex-shrink: 0;
  transition: all 0.2s ease;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.route-card:hover {
  border-color: rgba(var(--v-theme-primary), 0.4);
  transform: translateY(-1px);
}

.route-card-active {
  border-color: rgb(var(--v-theme-primary)) !important;
  box-shadow: 0 0 12px rgba(var(--v-theme-primary), 0.3);
  background: rgba(var(--v-theme-primary), 0.08) !important;
}

/* 过渡动画 */
.drawer-slide-enter-active,
.drawer-slide-leave-active {
  transition:
    transform 0.25s cubic-bezier(0.16, 1, 0.3, 1),
    opacity 0.2s ease;
}

.drawer-slide-enter-from,
.drawer-slide-leave-to {
  transform: translateX(440px);
  opacity: 0;
}
</style>
