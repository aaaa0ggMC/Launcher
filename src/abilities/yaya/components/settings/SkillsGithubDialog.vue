<script setup lang="ts">
/**
 * 从 GitHub 链接导入 Skill：宿主（yaya.skills-import-github）负责下载，这里只收链接；
 * 链接下有多个 Skill 时宿主返回候选路径，选一个再带 `path` 调一次。
 */
import { useI18n } from '@ui/i18n'
import { KitAlert, KitButton, KitCheckbox, KitModal, KitTextField } from '@ui/kit'
import { inject, ref, watch } from 'vue'
import type { Ref } from 'vue'

defineOptions({ name: 'cockpit-yaya-skills-github-dialog' })

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'imported', name: string): void
}>()

const lang = inject('cockpit:lang', ref('zh')) as Ref<string>
const { t, te } = useI18n(lang)

const url = ref<string | null>('')
const overwrite = ref(false)
const busy = ref(false)
const error = ref('')
/** 多个 Skill 时的候选（仓库内路径）与选中项；链接一改就作废 */
const candidates = ref<string[]>([])
const pick = ref<string | null>(null)

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    error.value = ''
    candidates.value = []
    pick.value = null
  }
)
watch(url, () => {
  candidates.value = []
  pick.value = null
})

async function submit(): Promise<void> {
  const link = (url.value ?? '').trim()
  if (!link || busy.value) return
  if (candidates.value.length && !pick.value) return
  busy.value = true
  error.value = ''
  try {
    const args: Record<string, unknown> = { url: link, overwrite: overwrite.value }
    if (pick.value) args.path = pick.value
    const res = (await window.cockpit.command('yaya.skills-import-github', args)) as {
      ok: boolean
      name?: string
      id?: string
      candidates?: string[]
    }
    if (res.candidates?.length) {
      candidates.value = res.candidates
      pick.value = null
      return
    }
    if (!res.ok) return
    emit('imported', res.name ?? res.id ?? '')
    emit('update:modelValue', false)
    url.value = ''
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <KitModal
    :model-value="modelValue"
    :title="t('yaya.settings.plugins.skills_gh_title', '从 GitHub 导入 Skill')"
    :subtitle="
      t(
        'yaya.settings.plugins.skills_gh_hint',
        '支持仓库链接、tree / blob 子目录链接，或 raw 的 SKILL.md 链接。'
      )
    "
    icon="mdi-github"
    :max-width="560"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <KitTextField
      v-model="url"
      :label="t('yaya.settings.plugins.skills_gh_url', 'GitHub 链接')"
      placeholder="https://github.com/owner/repo/tree/main/skills/xxx"
      prefix-icon="mdi-link-variant"
      clearable
      :disabled="busy"
      @keydown.enter.prevent="submit"
    />
    <div class="mt-3">
      <KitCheckbox
        v-model="overwrite"
        size="sm"
        :label="t('yaya.settings.plugins.skills_gh_overwrite', '覆盖同名 Skill')"
      />
    </div>

    <template v-if="candidates.length">
      <div class="text-body-2 mt-3 mb-2">
        {{
          te(
            'yaya.settings.plugins.skills_gh_pick',
            { n: String(candidates.length) },
            '这个链接下有 {n} 个 Skill，选一个导入：'
          )
        }}
      </div>
      <div class="cand-list d-flex flex-column ga-2">
        <label
          v-for="c in candidates"
          :key="c"
          class="cand-radio d-flex align-center ga-2 pa-2 rounded-lg"
        >
          <input v-model="pick" type="radio" :value="c" />
          <span class="cand-path">{{ c || '/' }}</span>
        </label>
      </div>
    </template>

    <KitAlert v-if="error" tone="error" class="mt-3 gh-error">
      {{ error }}
    </KitAlert>

    <template #footer>
      <KitButton variant="ghost" :disabled="busy" @click="emit('update:modelValue', false)">
        {{ t('yaya.settings.cancel', '取消') }}
      </KitButton>
      <KitButton
        variant="primary"
        icon="mdi-download"
        :loading="busy"
        :disabled="!url?.trim() || (candidates.length > 0 && !pick)"
        @click="submit"
      >
        {{ t('yaya.settings.plugins.skills_gh_submit', '导入') }}
      </KitButton>
    </template>
  </KitModal>
</template>

<style scoped>
.cand-list {
  max-height: min(40vh, 320px);
  overflow-y: auto;
}
.cand-radio {
  cursor: pointer;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.2);
}
.cand-path {
  font-family: ui-monospace, monospace;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
.gh-error {
  overflow-wrap: anywhere;
}
</style>
