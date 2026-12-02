import { defineAsyncComponent } from 'vue'
import type { Ability } from '../../main/ui/ability'

export default {
  id: 'settings',
  name: '设置',
  icon: 'gi:settings',
  category: '系统',
  component: defineAsyncComponent(() => import('./View.vue')),
  settings: [
    {
      key: 'appearance',
      label: '外观',
      icon: 'mdi-palette-outline',
      description: '主题、界面缩放、窗口边框、背景与 Fuse 蒙层、启动与关于',
      keywords: ['外观', '显示', '界面', 'appearance'],
      items: [
        {
          key: 'theme',
          label: '主题',
          icon: 'mdi-palette',
          description: '多套配色方案 / 跟随系统',
          keywords: [
            '深色',
            '纯黑',
            '亮色',
            '月光',
            '森林',
            '极光',
            '玫瑰',
            '石板',
            '羊皮纸',
            '跟随系统',
            '明亮',
            'dark',
            'theme',
            'color scheme'
          ],
          component: defineAsyncComponent(() => import('./items/ThemeSection.vue'))
        },
        {
          key: 'zoom',
          label: '界面缩放',
          icon: 'mdi-magnify-plus-outline',
          description: '整体 UI 等比缩放比例',
          keywords: ['缩放', '大小', '比例', 'zoom', 'scale'],
          component: defineAsyncComponent(() => import('./items/ZoomSection.vue'))
        },
        {
          key: 'font',
          label: '字体',
          icon: 'mdi-format-font',
          description: '全局界面字体：默认 Noto / 跟随系统 / 自定义字体族',
          keywords: [
            '字体',
            '字形',
            '默认',
            '跟随系统',
            '自定义',
            'font',
            'family',
            'Noto',
            'system',
            'typography'
          ],
          component: defineAsyncComponent(() => import('./items/FontSection.vue'))
        },
        {
          key: 'window',
          label: '窗口',
          icon: 'mdi-window-maximize',
          description: '无边框、圆角、背景与 Fuse 蒙层',
          keywords: ['无边框', '圆角', '背景', '图片', '壁纸', '蒙层', '模糊', '透明', '不透明'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/WindowSection.vue'))
        },
        {
          key: 'animations',
          label: '界面动画',
          icon: 'mdi-motion-play-outline',
          description: '现代动效总开关、切换能力页面的过渡动画',
          keywords: [
            '动画',
            '过渡',
            '切换',
            '淡入淡出',
            '滑动',
            '现代动效',
            'transition',
            'motion'
          ],
          component: defineAsyncComponent(() => import('./items/AnimationSection.vue'))
        },
        {
          key: 'language',
          label: '语言',
          icon: 'mdi-translate',
          description: 'Interface language (中文 / English)',
          keywords: ['语言', 'language', '翻译', 'translate', 'i18n'],
          component: defineAsyncComponent(() => import('./items/LanguageSection.vue'))
        },
        {
          key: 'sidebar',
          label: '侧边栏',
          icon: 'mdi-view-dashboard-outline',
          description: '侧栏排序规则：字母序 / 使用频次 / 最近使用 / 自定义排序',
          keywords: [
            '侧边栏',
            '排序',
            '顺序',
            '频次',
            '最近',
            '自定义',
            'sidebar',
            'sort',
            'frequency',
            'custom'
          ],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/SidebarSection.vue'))
        },
        {
          key: 'launch',
          label: '启动',
          icon: 'mdi-rocket-launch-outline',
          description: '启动前确认行为',
          keywords: ['启动', '确认', 'confirm', '弹窗'],
          component: defineAsyncComponent(() => import('./items/LaunchSection.vue'))
        },
        {
          key: 'web',
          label: '网页服务',
          icon: 'mdi-web',
          description: '在浏览器 / 手机上打开同一个 Cockpit',
          keywords: ['网页', '浏览器', '手机', '远程', 'web', 'browser', 'phone', 'lan', 'http'],
          component: defineAsyncComponent(() => import('./items/WebHostSection.vue'))
        },
        {
          key: 'android',
          label: 'Android 客户端',
          icon: 'mdi-cellphone',
          description: '后台保持运行、切换宿主（只在安卓 App 里出现）',
          keywords: ['安卓', '手机', 'app', '客户端', '后台', '保活', '宿主', 'android', 'client'],
          // 只在安卓 App 里（原生客户端注入了 window.cockpit.client）
          visible: () => !!window.cockpit.client,
          component: defineAsyncComponent(() => import('./items/AndroidClientSection.vue'))
        },
        {
          key: 'screenshot',
          label: '截图模式',
          icon: 'mdi-camera-outline',
          description: '标题栏相机按钮：左键截图保存、右键拼接多张',
          keywords: ['截图', '截屏', '相机', '拼接', '审美', 'screenshot', 'capture', 'camera'],
          component: defineAsyncComponent(() => import('./items/ScreenshotSection.vue'))
        },
        {
          key: 'about',
          label: '关于',
          icon: 'mdi-information-outline',
          description: '版本与技术栈',
          keywords: ['版本', '关于', 'electron', 'vue', 'vuetify'],
          component: defineAsyncComponent(() => import('./items/AboutSection.vue'))
        }
      ]
    },
    {
      key: 'ui-kit',
      label: 'UI 库',
      icon: 'mdi-widgets-outline',
      description:
        'Cockpit 统一设计系统（@ui/kit）：色彩与表面令牌、全套统一交互控件、反馈组件、设置行与响应式布局',
      keywords: [
        'UI',
        '组件',
        '组件库',
        '设计系统',
        'demo',
        '示例',
        '画廊',
        '按钮',
        '表单',
        '排版',
        '智能行',
        'kit',
        'gallery',
        'layout'
      ],
      items: [
        {
          key: 'design-system',
          label: '设计令牌 · 色彩、表面与字阶',
          icon: 'mdi-palette-swatch-outline',
          description: '100% 驱动自主题变量的三层表面层级、语义色板、圆角阶与字号阶',
          keywords: ['令牌', '颜色', '主题', '表面', '圆角', '字号', 'tokens', 'surface'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/ui-kit/KitDesignSystemDemo.vue'))
        },
        {
          key: 'controls',
          label: '交互控件 · 按钮与表单家族',
          icon: 'mdi-form-select',
          description: 'Button / TextField / Select / Switch / Slider / Stepper / Segmented / Tabs',
          keywords: [
            '按钮',
            '输入框',
            '下拉',
            '开关',
            '滑块',
            '步进器',
            '分段',
            '标签页',
            'button',
            'input',
            'select',
            'switch',
            'slider',
            'stepper',
            'segmented',
            'tabs'
          ],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/ui-kit/KitControlsDemo.vue'))
        },
        {
          key: 'feedback',
          label: '反馈与展示 · 标签、横幅、指标环与空状态',
          icon: 'mdi-bell-badge-outline',
          description: 'KitChip / KitAlert / KitCircleStat / KitEmpty / KitPlaceholder',
          keywords: ['标签', '胶囊', '提示', '横幅', '空状态', '环形', 'chip', 'alert', 'empty'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/ui-kit/KitFeedbackDemo.vue'))
        },
        {
          key: 'setting-row',
          label: '设置行 · 桌面宽栏与窄屏适配',
          icon: 'mdi-tune-variant',
          description: '统一设置行：宽屏单行对齐、窄屏自动折行并切换滑块为步进器',
          keywords: ['设置行', '滑块', '步进器', '数值', 'settingrow', 'slider', 'stepper'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/ui-kit/KitSettingRowDemo.vue'))
        },
        {
          key: 'smart-row',
          label: '智能行 · 宽度模拟器',
          icon: 'mdi-page-layout-body',
          description: '拖动容器宽度，实时观察元素按优先级收起至「更多」或优雅折行',
          keywords: ['智能行', '排版', '宽度', '模拟器', '退化', '换行', 'smartrow', 'layout'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/ui-kit/KitSmartRowDemo.vue'))
        },
        {
          key: 'page',
          label: '页面外壳与分区 · 三种滚动模式',
          icon: 'mdi-page-layout-header-footer',
          description: 'KitPage (document / app / canvas) 与 KitSection 卡片容器',
          keywords: ['页面', '外壳', '分区', '卡片', '滚动', 'page', 'section', 'scroll'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/ui-kit/KitPageDemo.vue'))
        }
      ]
    },
    {
      key: 'boot',
      label: '开机服务',
      icon: 'mdi-power-cycle',
      description: '能力登记的开机自启服务：开启后每次启动 Launcher 自动运行对应的后台任务',
      keywords: ['开机', '自启', '启动', '服务', '后台', 'boot', 'autostart', 'service'],
      items: [
        {
          key: 'boot-services',
          label: '开机服务',
          icon: 'mdi-power-cycle',
          description: '各能力登记的开机自启任务开关',
          keywords: ['开机', '自启', '启动', '服务', 'boot', 'autostart'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/BootServicesSection.vue'))
        }
      ]
    },
    {
      key: 'shortcuts',
      label: '快捷键',
      icon: 'mdi-keyboard-outline',
      description: '各能力注入的快捷键：逐项改键 / 清除，或整组禁用（类似游戏的「控制」设置）',
      keywords: ['快捷键', '热键', '按键', '键位', 'shortcut', 'hotkey', 'keybinding', 'controls'],
      items: [
        {
          key: 'shortcut-editor',
          label: '快捷键',
          icon: 'mdi-keyboard-outline',
          description: '按能力分组，点击按键后按下新组合键即可修改',
          keywords: ['快捷键', '热键', '冲突', '禁用', 'shortcut', 'hotkey'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/ShortcutsSection.vue'))
        }
      ]
    },
    {
      key: 'abilities',
      label: '能力',
      icon: 'mdi-puzzle-outline',
      description: '运行时启用/禁用能力（临时，不持久化；禁用后侧边栏与命令即时隐藏）',
      keywords: ['能力', '启用', '禁用', 'enable', 'disable', 'ability'],
      items: [
        {
          key: 'ability-toggle',
          label: '能力开关',
          icon: 'mdi-toggle-switch-outline',
          description: '切换各能力的可用状态',
          keywords: ['启用', '禁用', 'enable', 'disable', 'toggle'],
          fullWidth: true,
          component: defineAsyncComponent(() => import('./items/AbilityToggleSection.vue'))
        }
      ]
    }
  ]
} satisfies Ability
