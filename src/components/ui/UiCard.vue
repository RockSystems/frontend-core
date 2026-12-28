<script setup lang="ts">
// Картка-секція: рамка, заголовок з іконкою й лічильником, місце під дію
// праворуч і порожній стан.
//
// Та сама розмітка з тими самими 25 рядками SCSS була скопійована в пʼяти
// картках картки водія — зміна відступу вимагала обходу всіх пʼяти, і вони
// вже почали розходитись (десь був icon у заголовку, десь ні).

import type { Component } from 'vue'
import UiCount from './UiCount.vue'

withDefaults(defineProps<{
  title: string
  icon?: Component
  /** Лічильник біля заголовка. 0 не малюємо — «нуль» каже порожній стан. */
  count?: number
  isEmpty?: boolean
  emptyText?: string
  /** Прибрати падінги вмісту — коли всередині своя сітка на всю ширину. */
  isFlush?: boolean
  /**
   * Обʼєм: звичайна; піднята — головна плашка, що має виділятися; вдавлена — підкладка
   * під групу полів чи вторинну інформацію. Вигляд — ручки `--ui-card-raised-*`, `--ui-card-inset-*`.
   */
  variant?: 'default' | 'raised' | 'inset'
}>(), { isEmpty: false, isFlush: false, variant: 'default' })
</script>

<template>
  <section class="ui-card" :class="variant !== 'default' && `ui-card--${variant}`">
    <h2 class="ui-card__title">
      <span v-if="icon" class="ui-card__icon"><component :is="icon" :size="15" /></span>
      <span class="ui-card__label">{{ title }}</span>
      <UiCount v-if="count" :value="count" />

      <span class="ui-card__action"><slot name="action" /></span>
    </h2>

    <p v-if="isEmpty" class="ui-card__empty">{{ emptyText }}</p>
    <div v-else class="ui-card__body" :class="{ 'ui-card__body--flush': isFlush }">
      <slot />
    </div>
  </section>
</template>

<style scoped lang="scss">
.ui-card {
  display: flex;
  flex-direction: column;
  // У сітці чи флексі сторінки картка стискається до ширини колонки, а не тримає ширину
  // вмісту: інакше таблиця із замороженими ширинами (useTableWidths) розпирала картку, та
  // не вужчала разом з вікном — і замір наново не спрацьовував. Прокрутка вбік зʼявлялась
  // при вільному місці в таблиці.
  min-width: 0;
  gap: var(--ui-card-gap, 12px);
  padding: var(--ui-card-padding, 16px);
  background: var(--ui-card-bg, #{$color-surface});
  border: var(--ui-card-border, 1px solid #{$color-border});
  border-radius: var(--ui-card-radius, 12px);
  box-shadow: var(--ui-card-shadow, 0 1px 3px rgba(0, 0, 0, 0.03));

  &--raised {
    box-shadow: var(--ui-card-raised-shadow, var(--ui-card-shadow, 0 1px 3px rgba(0, 0, 0, 0.03)));
  }

  &--inset {
    background: var(--ui-card-inset-bg, #{$color-page-bg});
    box-shadow: var(--ui-card-inset-shadow, none);
  }

  // Дії не вилазять за край: не влізли поруч із назвою — переносяться рядком нижче.
  &__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-height: var(--ui-card-title-height, 0px);
    // h2 без браузерних полів: у проєкті без скидання стилів заголовок інакше відʼїжджав від верху картки.
    margin: 0;
    font-size: var(--ui-card-title-size, var(--ui-caption-size, 12px));
    font-weight: var(--ui-card-title-weight, var(--ui-caption-weight, 600));
    text-transform: var(--ui-caption-transform, uppercase);
    letter-spacing: var(--ui-caption-spacing, 0.06em);
    color: var(--ui-card-title-color, #{$color-muted});
  }

  // Іконка заголовка; ручками — підкладка (`--ui-card-icon-bg`, розмір, радіус).
  &__icon {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--ui-card-icon-size, auto);
    height: var(--ui-card-icon-size, auto);
    border-radius: var(--ui-card-icon-radius, 0);
    background: var(--ui-card-icon-bg, transparent);
    box-shadow: var(--ui-card-icon-shadow, none);
    color: var(--ui-card-icon-color, inherit);
  }

  // Дія притиснута до правого краю заголовка. Порожній span нічого не займає,
  // тому окремий v-if не потрібен.
  // Назва: `--ui-card-title-wrap: nowrap` — одним рядком (на дуже вузькій картці трикрапка),
  // дії тоді переносяться під неї. Без ручки назва переноситься, як раніше.
  &__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: var(--ui-card-title-wrap, normal);
  }

  &__action {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;

    // Таблиця просто в картці ширша за неї — прокручується всередині, а не вилазить за край.
    // Лише тоді: з прокруткою шапка липне до картки, а не до сторінки.
    &:has(> .t--wide) { overflow-x: auto; }

    &--flush { gap: 0; }
  }

  &__empty {
    margin: 0;
    padding: 4px 0;
    font-size: 13px;
    color: $color-muted;
  }
}
</style>
