<script setup lang="ts">
// Ряд KPI-плашок над таблицею. Що показувати — вирішує фіча (своя computed
// cards), кіт відповідає лише за вигляд і скелетон.

import { useResizeObserver } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'
import type { UiKpiCardItem } from './uiKpi.types'

const props = withDefaults(defineProps<{
  cards: UiKpiCardItem[]
  /** lg — коли карток 3–4 і є місце на великі цифри; md — коли їх багато. */
  size?: 'md' | 'lg'
}>(), { size: 'md' })

// Рівні ряди (ручка `--ui-kpi-balance: 1`): стільки колонок, щоб ряди вийшли порівну, —
// 8 карток стають 4 + 4, а не 6 + 2 з дірою. Найменша ширина картки та сама, що в CSS нижче.
// Без ручки — auto-fit, як було.
const MIN_WIDTH = { md: 200, lg: 220 } as const
const root = useTemplateRef<HTMLElement>('root')
const columns = ref<number | null>(null)
const maxWidth = ref<string | null>(null)

function balance(): void {
  const el = root.value
  if (!el) return
  const style = getComputedStyle(el)
  if (style.getPropertyValue('--ui-kpi-balance').trim() !== '1' || !props.cards.length) {
    columns.value = null
    return
  }
  const gap = Number.parseFloat(style.columnGap) || 0
  const fit = Math.max(1, Math.floor((el.clientWidth + gap) / (MIN_WIDTH[props.size] + gap)))
  const rows = Math.ceil(props.cards.length / fit)
  columns.value = Math.ceil(props.cards.length / rows)
  // Карток менше, ніж влазить у ряд: не розтягуємо їх на всю ширину (дві плитки по пів
  // екрана — порожнеча), а обмежуємо ручкою `--ui-kpi-max`. Без ручки — як було.
  const max = style.getPropertyValue('--ui-kpi-max').trim()
  maxWidth.value = max && rows === 1 && props.cards.length < fit ? max : null
}

useResizeObserver(root, balance)
watch(() => [props.cards.length, props.size], balance)

const gridStyle = computed(() =>
  columns.value
    ? {
        gridTemplateColumns: `repeat(${columns.value}, minmax(0, ${maxWidth.value ?? '1fr'}))`,
      }
    : undefined,
)
</script>

<template>
  <section ref="root" class="ui-kpi" :class="`ui-kpi--${size}`" :style="gridStyle">
    <article v-for="card in cards" :key="card.key" class="ui-kpi__card" :data-pastel="card.pastel">
      <div class="ui-kpi__icon" :class="card.tone && `ui-kpi__icon--${card.tone}`">
        <component :is="card.icon" :size="18" />
      </div>
      <div class="ui-kpi__body">
        <span v-if="card.value === null" class="ui-kpi__skeleton" />
        <div v-else class="ui-kpi__value" :class="card.tone && `ui-kpi__value--${card.tone}`">
          {{ card.value }}
        </div>
        <div class="ui-kpi__label" :title="card.labelHint">
          {{ card.label }}
          <!-- Приписка — у рядку підпису, не біля числа: там вона з'їдала місце
               суми, і замість частки лишалось «…». -->
          <!-- Крапка з припискою одним шматком: при переносі вона не лишається
               в кінці рядка без значення. -->
          <span v-if="card.note" class="ui-kpi__note-group">·&nbsp;<span class="ui-kpi__note">{{ card.note }}</span></span>
          <!-- Для позначок біля підпису (напр. «комісія попередня»). -->
          <slot name="suffix" :card="card" />
        </div>
      </div>
    </article>
  </section>
</template>

<style scoped lang="scss">
.ui-kpi {
  display: grid;
  gap: var(--ui-kpi-grid-gap, 8px);
  // auto-fit + minmax = рівно стільки колонок, скільки влазить. Медіазапити
  // під кожну кількість карток не потрібні. 200px — щоб «100 000 000,00 ₴»
  // вміщалась повним шрифтом.
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));

  &__card {
    display: flex;
    align-items: var(--ui-kpi-align, center);
    gap: var(--ui-kpi-gap, 10px);
    padding: var(--ui-kpi-padding, 10px 12px);
    background: var(--ui-card-bg, #{$color-surface});
    border: var(--ui-card-border, 1px solid #{$color-border});
    border-radius: var(--ui-kpi-radius, 10px);
    box-shadow: var(--ui-kpi-shadow, var(--ui-card-shadow, 0 1px 3px rgba(0, 0, 0, 0.03)));
  }

  &__icon {
    width: var(--ui-kpi-icon-size, 32px);
    height: var(--ui-kpi-icon-size, 32px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--ui-kpi-icon-radius, 8px);
    background: var(--ui-kpi-icon-bg, #{$color-accent-dim});
    box-shadow: var(--ui-kpi-icon-shadow, none);
    color: var(--ui-kpi-icon-color, #{$color-accent-ink});
    flex-shrink: 0;

    &--positive { background: color-mix(in srgb, $color-green 12%, transparent); color: $color-green-ink; }
    &--negative { background: color-mix(in srgb, $color-danger 12%, transparent); color: $color-danger; }
    &--muted    { background: $color-page-bg; color: $color-muted; }
  }

  &__body {
    // Довгий підпис переноситься, а числа сусідніх карток лишаються в одну лінію. Підпис над
    // числом (`column-reverse`) — тіло на всю висоту картки й притиснуте донизу
    // (`--ui-kpi-body-align: stretch`, `--ui-kpi-body-justify: flex-start`): підпис у два рядки
    // інакше опускав число нижче, ніж у сусідів.
    align-self: var(--ui-kpi-body-align, flex-start);
    justify-content: var(--ui-kpi-body-justify, normal);
    display: flex;
    flex-direction: var(--ui-kpi-body-direction, column);
    gap: var(--ui-kpi-body-gap, 2px);
    flex: 1;
    min-width: 0;
    // Шрифт числа рахується від ширини картки (cqi), а не від самого числа.
    container-type: inline-size;
  }

  &__value {
    // Велика сума у вузькій картці не обрізається, а дрібнішає: при 11.5cqi
    // «999 999 999,99 ₴» якраз займає всю ширину. Ширша картка — звичайні 16px.
    font-size: var(--ui-kpi-value-size, min(16px, 11.5cqi));
    font-weight: var(--ui-kpi-value-weight, 700);
    color: $color-text;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    &--positive { color: $color-green-ink; }
    &--negative { color: $color-danger; }
    &--muted    { color: $color-muted; }
  }

  // Приписка (частка) у рядку підпису: кольором тексту, щоб читалась як
  // значення, а не як продовження підпису.
  &__note {
    font-weight: 600;
    color: $color-text;
  }

  &__note-group {
    white-space: nowrap;
  }

  // Довгий підпис з припискою переноситься цілими шматками, а не обрізається.
  &__label {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 4px;
    font-size: var(--ui-kpi-label-size, 11px);
    color: $color-muted;
  }

  &__skeleton {
    width: 70px;
    height: 16px;
    border-radius: 4px;
    background: linear-gradient(90deg, $color-border 0%, $color-page-bg 50%, $color-border 100%);
    background-size: 200% 100%;
    animation: ui-kpi-shimmer 1.4s linear infinite;
  }

  &--lg {
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--ui-kpi-grid-gap, 12px);

    .ui-kpi__card { gap: var(--ui-kpi-gap, 12px); padding: var(--ui-kpi-padding, 14px 16px); border-radius: var(--ui-kpi-radius, 12px); }
    .ui-kpi__icon { width: var(--ui-kpi-icon-size, 36px); height: var(--ui-kpi-icon-size, 36px); border-radius: var(--ui-kpi-icon-radius, 10px); }
    .ui-kpi__body { gap: var(--ui-kpi-body-gap, 4px); }
    .ui-kpi__value { font-size: var(--ui-kpi-value-size, min(22px, 11.5cqi)); line-height: 1.1; }
    .ui-kpi__label { font-size: var(--ui-kpi-label-size, 12px); }
    .ui-kpi__skeleton { width: 72px; height: 22px; border-radius: 6px; }
  }
}

@keyframes ui-kpi-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .ui-kpi__skeleton { animation: none; }
}
</style>
