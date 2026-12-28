<script setup lang="ts">
// Підвал нескінченної таблиці без рядка підсумків: скільки показано з усіх за
// фільтром. Де підсумки є, лічильник живе в них (TableLoadedCount).

import { Loader2 } from '@lucide/vue'
import { SharedConfig } from '../../config'
import { NumberHelper } from '../../helpers/number.helper'

defineProps<{
  loaded: number
  /** null — перша порція ще не приїхала: рядка не показуємо. */
  total: number | null
  isLoadingMore: boolean
  /** Наступна порція не прийшла (`data.isLoadMoreFailed`): каже про це й дає «Повторити» (@retry). */
  isLoadMoreFailed?: boolean
}>()
defineEmits<{ retry: [] }>()
const { labels } = SharedConfig.get()
const formatNumber = SharedConfig.get().formatNumber ?? NumberHelper.format
</script>

<template>
  <p v-if="total !== null" class="tlf" aria-live="polite">
    {{ labels.tableShown(formatNumber(loaded), formatNumber(total)) }}
    <Loader2 v-if="isLoadingMore" :size="13" class="tlf__spinner" :aria-label="labels.tableLoadingMore" />
    <template v-else-if="isLoadMoreFailed">
      <span class="tlf__failed">{{ labels.loadFailed }}</span>
      <button type="button" class="tlf__retry" @click="$emit('retry')">{{ labels.retry }}</button>
    </template>
  </p>
</template>

<style scoped lang="scss">
.tlf {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 8px 12px;
  border-top: 1px solid $color-border;
  background: $color-page-bg;
  // Службовий підпис — тихо, сірим і дрібніше: яскравий він читався як ще один рядок даних.
  font-size: var(--ui-table-footer-size, 12px);
  font-variant-numeric: tabular-nums;
  color: var(--ui-table-footer-color, #{$color-muted});

  &__spinner {
    color: $color-muted;
    animation: tlf-spin 0.9s linear infinite;
  }

  &__failed { color: $color-danger-ink; }

  &__retry {
    padding: 0;
    border: none;
    background: none;
    color: $color-accent-ink;
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
}

@keyframes tlf-spin { to { transform: rotate(360deg); } }
</style>
