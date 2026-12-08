<script setup lang="ts">
// Картка налаштування: шапка (іконка + назва + дії праворуч на одній лінії), під нею чинне
// значення великим і приглушений підпис («Діє з 1 січня»). Будується на UiCard, тож вигляд
// шапки й картки — ті самі ручки `--ui-card-*`. Значення `null` — показуємо `emptyText`.

import type { Component } from 'vue'
import UiCard from './UiCard.vue'

withDefaults(defineProps<{
  title: string
  icon?: Component
  /** Чинне значення одним рядком («22,22% на рік»). */
  value: string | null
  /** Поки значення вантажиться — рядок-заглушка замість числа. */
  isLoading?: boolean
  loadingText?: string
  emptyText?: string
}>(), { isLoading: false, loadingText: '…', emptyText: '—' })
</script>

<template>
  <UiCard :title="title" :icon="icon">
    <template v-if="$slots.actions" #action><slot name="actions" /></template>
    <p v-if="isLoading" class="ui-setting__caption" role="status">{{ loadingText }}</p>
    <div v-else class="ui-setting">
      <strong v-if="value !== null" class="ui-setting__value">{{ value }}</strong>
      <p v-else class="ui-setting__caption">{{ emptyText }}</p>
      <!-- Підписи під значенням: «Діє з …», заплановані зміни — кожен окремим рядком. -->
      <div v-if="$slots.caption" class="ui-setting__caption"><slot name="caption" /></div>
    </div>
  </UiCard>
</template>

<style scoped lang="scss">
.ui-setting {
  display: grid;
  gap: 4px;
  // Розмір значення — від ширини картки: на вузькій воно дрібнішає, а не ламається на рядки.
  container-type: inline-size;

  &__value {
    overflow: hidden;
    font-size: min(var(--ui-setting-value-size, 20px), 8cqi);
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--ui-setting-value-weight, 600);
    line-height: 1.2;
    color: $color-text;
    font-variant-numeric: tabular-nums;
  }

  &__caption {
    display: grid;
    gap: 2px;
    margin: 0;
    font-size: 13px;
    color: $color-muted;
  }
}
</style>
