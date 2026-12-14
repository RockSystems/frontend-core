<script setup lang="ts">
// Секція тіла модалки — базовий блок групування полів.
// Розділення сусідніх секцій — повітрям + волосінню, А НЕ заголовком:
// заголовок опційний і потрібен лише там, де сам додає сенс (напр. "Чеки" + лічильник).
//
//   <ModalSection title="Чеки">
//     <template #meta>3 / 10</template>
//     ...поля...
//   </ModalSection>
//   <ModalSection>  <!-- без заголовка: просто відбито волосінню -->
//     ...поля...
//   </ModalSection>

import type { Component } from 'vue'

// Значок біля заголовка — як у картки: за ним око чіпляється за початок розділу у довгій формі.
defineProps<{ title?: string; icon?: Component }>()
</script>

<template>
  <section class="m-section">
    <header v-if="title || $slots.meta" class="m-section__head">
      <span v-if="title" class="m-section__title">
        <span v-if="icon" class="m-section__icon" aria-hidden="true"><component :is="icon" :size="14" /></span>
        {{ title }}
      </span>
      <span v-if="$slots.meta" class="m-section__meta"><slot name="meta" /></span>
    </header>
    <slot />
  </section>
</template>

<style scoped lang="scss">
.m-section {
  display: flex;
  flex-direction: column;
  gap: 10px;

  // Сусідні секції: волосінь + повітря. Працює саме між інстансами ModalSection,
  // тому окремих класів-роздільників у модалках писати не треба.
  & + & {
    padding-top: 16px;
    border-top: 1px solid $color-border;
  }

  &__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  // Заголовок розділу — ручки `--ui-modal-section-*` (пресет робить його помітнішим за підписи
  // полів); без них — як підпис-капс, що й був.
  &__title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--ui-modal-section-title-size, var(--ui-caption-size, 11px));
    font-weight: var(--ui-modal-section-title-weight, var(--ui-caption-weight, 600));
    text-transform: var(--ui-modal-section-title-transform, var(--ui-caption-transform, uppercase));
    letter-spacing: var(--ui-modal-section-title-spacing, var(--ui-caption-spacing, 0.06em));
    color: var(--ui-modal-section-title-color, #{$color-muted});
  }

  &__icon {
    display: inline-grid;
    flex: none;
    width: 24px;
    height: 24px;
    place-items: center;
    border-radius: 7px;
    background: var(--ui-modal-section-icon-bg, #{$color-accent-dim});
    color: var(--ui-modal-section-icon-color, #{$color-accent});
  }

  &__meta {
    font-size: 11px;
    color: $color-muted;
    font-variant-numeric: tabular-nums;
  }
}
</style>
