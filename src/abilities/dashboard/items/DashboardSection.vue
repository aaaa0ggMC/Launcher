<script setup lang="ts">
defineOptions({ name: 'cockpit-dashboard-reset' })

import { ref, inject } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitButton, KitProse, KitSection } from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

async function resetDashboardLayout(): Promise<void> {
  await window.cockpit.command('dashboard.reset-layout')
}
</script>

<template>
  <KitSection
    variant="card"
    :title="translate(uiLang, 'dashboardReset.title')"
    icon="mdi-view-dashboard-outline"
    class="card-fill"
  >
    <div class="d-flex flex-column align-start ga-3">
      <KitProse>{{ translate(uiLang, 'dashboardReset.desc') }}</KitProse>
      <KitButton variant="danger" icon="mdi-restore" @click="resetDashboardLayout">
        {{ translate(uiLang, 'dashboardReset.btn') }}
      </KitButton>
    </div>
  </KitSection>
</template>
