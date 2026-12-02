/**
 * @ui/kit —— Launcher 统一设计系统与内置 UI 组件库（框架代码）。
 *
 * 唯一 barrel，显式导出：导入路径稳定，tree-shaking 友好。
 *
 *   import {
 *     KitPage, KitSection, KitCard, KitGrid, KitDivider,
 *     KitButton, KitTextField, KitSelect, KitSwitch, KitSlider,
 *     KitNumberStepper, KitSegmented, KitTabs, KitSettingRow,
 *     KitChip, KitAlert, KitEmpty, KitCircleStat
 *   } from '@ui/kit'
 */
import './kit.css'

// 排版引擎（纯函数，可单测）
export {
  deriveMinWidth,
  estimateTextWidth,
  groupMinWidth,
  planRow,
  planSignature,
  resolveItemWidth,
  resolveRowItems,
  rowSlots,
  shouldReplan,
  type ItemKind,
  type ItemPriority,
  type PlanKey,
  type PlanRowOptions,
  type PlanRowResult,
  type RowItem,
  type RowItemInput,
  type RowSlot
} from './layout/engine'

// 网格与断点令牌
export { BREAKPOINTS, GRID, grid, narrowQuery } from './layout/tokens'

// 布局与容器
export { default as KitGrid } from './layout/KitGrid.vue'
export { default as KitPage } from './layout/KitPage.vue'
export { default as KitSection } from './layout/KitSection.vue'
export { default as KitSmartRow } from './layout/KitSmartRow.vue'
export { default as KitRowItem } from './layout/KitRowItem.vue'
export { default as KitRowGroup } from './layout/KitRowGroup.vue'
export { default as KitCard } from './components/KitCard.vue'
export { default as KitDivider } from './components/KitDivider.vue'
export { default as KitListItem } from './components/KitListItem.vue'
export { default as KitModal } from './components/KitModal.vue'
export { default as KitToolbar } from './components/KitToolbar.vue'

// 交互控件
export {
  default as KitButton,
  type KitButtonSize,
  type KitButtonVariant
} from './components/KitButton.vue'
export { default as KitCheckbox } from './components/KitCheckbox.vue'
export { default as KitTextField } from './components/KitTextField.vue'
export { default as KitTextarea } from './components/KitTextarea.vue'
export { default as KitSelect } from './components/KitSelect.vue'
export { default as KitSwitch } from './components/KitSwitch.vue'
export { default as KitSlider } from './components/KitSlider.vue'
export { default as KitNumberStepper } from './components/KitNumberStepper.vue'
export { default as KitSegmented, type SegmentedOption } from './components/KitSegmented.vue'
export { default as KitTabs, type KitTabItem } from './components/KitTabs.vue'
export { default as KitSettingRow } from './components/KitSettingRow.vue'

// 反馈与数据展示
export { default as KitAlert, type KitAlertTone } from './components/KitAlert.vue'
export { default as KitChip } from './components/KitChip.vue'
export { default as KitCircleStat } from './components/KitCircleStat.vue'
export { default as KitEmpty } from './components/KitEmpty.vue'
export { default as KitPlaceholder } from './components/KitPlaceholder.vue'
export { default as KitProgress } from './components/KitProgress.vue'
export { default as KitTruncated } from './components/KitTruncated.vue'
export { default as KitBuildStamp } from './components/KitBuildStamp.vue'
export { default as KitDebugOutline } from './components/KitDebugOutline.vue'

// 排版原语
export { default as KitTitle } from './components/KitTitle.vue'
export { default as KitProse } from './components/KitProse.vue'
export { default as KitCaption } from './components/KitCaption.vue'
export { default as KitHint } from './components/KitHint.vue'
export { default as KitCodeInline } from './components/KitCodeInline.vue'
export { default as KitImport } from './components/KitImport.vue'

// 测量 / 断点 / 材质 / 适配原语
export {
  useTruncatable,
  isTruncatedProbe,
  clipRightOf,
  recheckAllTruncatables,
  type Truncatable,
  type TruncateProbe
} from './composables/useTruncatable'
export {
  appVh,
  useAdaptive,
  useContainerWidth,
  useNarrow,
  type Adaptive
} from './composables/useAdaptive'
export { anchorPosition, rootZoom, useAnchor, type AnchorPlacement } from './composables/useAnchor'
export {
  clearOpticalSvgCache,
  computeOpticalViewBox,
  normalizeSvgElement,
  type NormalizeSvgOptions,
  type OpticalViewBoxOptions,
  type OpticalViewBoxResult,
  type SvgBBox
} from './composables/optical-svg'
export {
  installKitSurface,
  resolveSurfaceMaterial,
  useKitSurface,
  type KitSurfaceTier,
  type ResolvedSurfaceMaterial,
  type SurfaceResolveInput
} from './composables/useKitSurface'
export { useFitBox } from './composables/useFitBox'
export { circleDiameter, fitRatio, fitScale, fitState, type FitState } from './layout/fit'

// 行内上下文与对齐/密度工具
export { smartRowKey, rowGroupKey, DEFAULT_SLOT } from './layout/smart-row-context'
export {
  clusterLines,
  lineMidpoint,
  isAlignOverride,
  DEFAULT_ALIGN,
  type AlignSample,
  type KitAlign
} from './layout/align'
export { kitDensityKey, resolveDensity, useKitDensity, type KitDensity } from './layout/density'
export type { SmartRowContext, SmartRowItemInput, SmartRowSlot } from './layout/smart-row-context'
