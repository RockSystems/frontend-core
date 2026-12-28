<script setup lang="ts">
// Картка навколо таблиці: рамка, область скролу, порожній стан, місце під пейджер.
// Скролиться саме картка, а не сторінка, тому шапка таблиці лишається видимою.
//
// Порожньо й помилка — з дією поруч: «Скинути фільтри» і «Повторити». Без неї
// людина шукала кнопку скидання вгорі й оновлювала всю сторінку.

import { SharedConfig } from '../../config'
import { CircleAlert, FoldHorizontal, FunnelX, Inbox, RotateCcw, RotateCw, SearchX, UnfoldHorizontal } from '@lucide/vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { computed, inject, onMounted, onUpdated, provide, ref, useTemplateRef } from 'vue'
import UiButton from './UiButton.vue'
import UiIconButton from './UiIconButton.vue'
import type { ResettableFilters } from '../../composables/useServerList'
import { TABLE_CARD_KEY, TABLE_WIDTHS_KEY } from '../tables/tableCard.context'
import { TableViewState } from '../tables/tableView'

withDefaults(defineProps<{
  isEmpty: boolean
  emptyText: string
  /**
   * Запит впав. Окремо від `isEmpty`: порожньо — подивились і не знайшли,
   * помилка — не подивились. Одним рядком на двох таблиця брехала б про фільтри.
   */
  isError?: boolean
  errorText?: string
  /** Стор списку (`store`): звідси «Скинути фільтри» й «Повторити». */
  list?: {
    filters?: ResettableFilters
    data: { isLoading: boolean; refetch?: () => void }
  }
  /** Картка по висоті контенту замість «на весь екран зі своїм скролом». */
  isFitContent?: boolean
}>(), {
  isFitContent: false,
  isError: false,
  errorText: () => SharedConfig.get().labels.tableLoadFailed,
})

// Кнопка виду — у таблиці з другими рядками колонок: її шапка реєструється сама.
const subRowsCount = ref(0)
provide(TABLE_CARD_KEY, {
  registerSubRows: () => {
    subRowsCount.value++
    return () => { subRowsCount.value-- }
  },
})

const hasViewSwitch = computed(() => subRowsCount.value > 0)
const viewLabels = SharedConfig.get().labels.tableView
// Підпис — на що кнопка перемкне.
const viewSwitchLabel = computed(() => TableViewState.isWide.value ? viewLabels?.toStacked : viewLabels?.toWide)

// Скинути ширини — значок у правому куті шапки, лише коли є що скидати, і, як
// межі колонок, видно, коли курсор над шапкою. Кут прилипає до області
// прокрутки, а не до таблиці: широку не треба гортати до кінця.
const widths = inject(TABLE_WIDTHS_KEY, null)
const widthsResetLabel = SharedConfig.get().labels.columnWidthsReset
// Наведено на значок — межі змінених колонок світяться (table.scss).
const isWidthsPreview = ref(false)

// Широка таблиця, що прокручується вбік: тінь біля краю, за яким ще є колонки (ручка
// `--ui-table-edge`), — інакше не видно, що «Рентабельність» сховалась праворуч. Лише поки є куди гортати.
const scrollEl = useTemplateRef<HTMLElement>('scroll')
const edges = ref({ left: false, right: false })
// Пишемо лише зміну: новий обʼєкт на кожен замір перемальовує картку, а перемальовка
// (onUpdated) міряє знову — нескінченний цикл оновлень.
function setEdges(left: boolean, right: boolean): void {
  if (edges.value.left !== left || edges.value.right !== right) edges.value = { left, right }
}
function measureEdges(): void {
  const el = scrollEl.value
  if (!el) {
    setEdges(false, false)
    return
  }
  const max = el.scrollWidth - el.clientWidth
  setEdges(el.scrollLeft > 1, el.scrollLeft < max - 1)
}
useEventListener(scrollEl, 'scroll', measureEdges, { passive: true })
useResizeObserver(scrollEl, () => {
  measureEdges()
  measureInsets()
})
// Ширина таблиці змінюється з даними (прийшли рядки, змінились колонки) — розмір області ні.
const tableEl = ref<HTMLElement | null>(null)
useResizeObserver(tableEl, () => {
  measureEdges()
  measureInsets()
})
// Закріплені колонки (sticky, як «Водій» і «Години» в табелі): тінь — на їхній межі, а не на
// краю картки, — бо ховаються колонки саме під ними. Міряємо по рядку шапки. Знизу тінь
// закінчується над горизонтальною смугою прокрутки, а не лягає на неї.
const edgeInsets = ref({ left: 0, right: 0, bottom: 0 })
// Місце під смугу прокрутки є завжди (див. __scroll); поки смуги немає, продовжуємо там шапку.
const gutter = ref({ width: 0, height: 0 })
function measureInsets(): void {
  const el = scrollEl.value
  const row = el?.querySelector('thead tr') ?? el?.querySelector('tr')
  let left = 0
  let right = 0
  const bottom = el ? el.offsetHeight - el.clientHeight : 0
  if (el && row) {
    const box = el.getBoundingClientRect()
    for (const cell of Array.from(row.children) as HTMLElement[]) {
      const style = getComputedStyle(cell)
      if (style.position !== 'sticky') continue
      const rect = cell.getBoundingClientRect()
      if (style.left !== 'auto') left = Math.max(left, rect.right - box.left)
      if (style.right !== 'auto') right = Math.max(right, box.right - rect.left)
    }
  }
  const isGutterEmpty = el !== null && row != null && el.scrollHeight <= el.clientHeight
  const width = isGutterEmpty ? el.offsetWidth - el.clientWidth : 0
  const height = width && row ? row.getBoundingClientRect().height : 0
  if (gutter.value.width !== width || gutter.value.height !== height) gutter.value = { width, height }

  const prev = edgeInsets.value
  if (prev.left !== left || prev.right !== right || prev.bottom !== bottom) edgeInsets.value = { left, right, bottom }
}
// Лише знайти таблицю: міряють спостерігачі розмірів вище. Замір після кожного рендера
// перечитував стилі всієї шапки на кожному кроці прокрутки віртуальної таблиці.
function trackTable(): void {
  const table = scrollEl.value?.querySelector('table') ?? null
  if (table !== tableEl.value) tableEl.value = table
}
onMounted(trackTable)
onUpdated(trackTable)
</script>

<template>
  <section
    class="ui-table-card"
    :class="{ 'ui-table-card--fit': isFitContent, 't-widths-preview': isWidthsPreview && widths?.hasOwn.value }"
  >
    <div v-if="isError" class="ui-table-card__state ui-table-card__state--error" role="alert">
      <CircleAlert :size="20" class="ui-table-card__icon" />
      <p class="ui-table-card__text">{{ errorText }}</p>
      <UiButton
        v-if="list?.data.refetch"
        size="sm"
        :is-loading="list.data.isLoading"
        @click="list.data.refetch()"
      >
        <RotateCw :size="14" />
        {{ SharedConfig.get().labels.retry }}
      </UiButton>
    </div>

    <div v-else-if="isEmpty" class="ui-table-card__state">
      <component :is="list?.filters?.isFiltered ? SearchX : Inbox" :size="20" class="ui-table-card__icon" />
      <p class="ui-table-card__text">{{ emptyText }}</p>
      <UiButton v-if="list?.filters?.isFiltered" size="sm" variant="ghost" @click="list.filters.reset()">
        <FunnelX :size="14" />
        {{ SharedConfig.get().labels.resetFilters }}
      </UiButton>
    </div>

    <div v-else class="ui-table-card__body">
    <span
      class="ui-table-card__edge ui-table-card__edge--left"
      :class="{ 'is-shown': edges.left }"
      :style="{ left: `${edgeInsets.left}px`, bottom: `${edgeInsets.bottom}px` }"
      aria-hidden="true"
    />
    <span
      class="ui-table-card__edge ui-table-card__edge--right"
      :class="{ 'is-shown': edges.right }"
      :style="{ right: `${edgeInsets.right}px`, bottom: `${edgeInsets.bottom}px` }"
      aria-hidden="true"
    />
    <span
      v-if="gutter.width"
      class="ui-table-card__gutter"
      :style="{ width: `${gutter.width}px`, height: `${gutter.height}px` }"
      aria-hidden="true"
    />
    <div ref="scroll" class="ui-table-card__scroll">
      <div v-if="widths?.hasOwn.value" class="ui-table-card__corner">
        <UiIconButton
          class="ui-table-card__cap"
          variant="ghost"
          tone="muted"
          :aria-label="widthsResetLabel"
          :title="widthsResetLabel"
          @click="isWidthsPreview = false; widths.reset()"
          @pointerenter="isWidthsPreview = true"
          @pointerleave="isWidthsPreview = false"
          @focus="isWidthsPreview = true"
          @blur="isWidthsPreview = false"
        >
          <RotateCcw :size="12" />
        </UiIconButton>
      </div>
      <slot />
    </div>
    </div>

    <!-- Кнопка — у смузі підвалу праворуч, з тією ж рамкою й фоном: лінія
         підвалу йде суцільна, а лічильник чи пейджер лишаються ліворуч. -->
    <div v-if="hasViewSwitch && !isEmpty && !isError" class="ui-table-card__bottom">
      <div class="ui-table-card__footer"><slot name="footer" /></div>
      <div class="ui-table-card__view">
        <UiIconButton
          variant="ghost"
          tone="muted"
          :aria-label="viewSwitchLabel"
          :title="viewSwitchLabel"
          @click="TableViewState.toggle()"
        >
          <component :is="TableViewState.isWide.value ? FoldHorizontal : UnfoldHorizontal" :size="16" />
        </UiIconButton>
      </div>
    </div>
    <slot v-else-if="!isEmpty && !isError" name="footer" />
  </section>
</template>

<style scoped lang="scss">
.ui-table-card {
  // max-height обмежує картку висотою екрана, min-height: 0 дозволяє
  // flex-дитині стискатись нижче свого контенту — без нього картка
  // розпирала б сторінку, і скрол їхав би на body.
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: var(--ui-card-bg, #{$color-surface});
  border: var(--ui-card-border, 1px solid #{$color-border});
  border-radius: var(--ui-card-radius, 12px);
  box-shadow: var(--ui-card-shadow, none);
  overflow: hidden;

  &--fit {
    max-height: none;
    flex: none;
  }

  // Кут над шапкою: нульової висоти перед таблицею, прилипає до верху й лівого
  // краю області прокрутки й шириною в її видиму частину — без смуги прокрутки.
  &__corner {
    position: sticky;
    top: 0;
    left: 0;
    z-index: 3;
    height: 0;
  }

  // Плашка на всю висоту шапки (`--t-head-h` ставить useVirtualTable) кольору
  // шапки: заголовок під нею м'яко зникає, а не визирає обрізком. Лівий край —
  // перехід із прозорого, нижня межа продовжує лінію шапки.
  // Через __corner — сильніше за розміри й ховер самої UiIconButton.
  &__corner &__cap {
    position: absolute;
    top: 0;
    right: 0;
    width: 40px;
    height: var(--t-head-h, 36px);
    padding-left: 12px;
    border-bottom: 1px solid $color-border;
    border-radius: 0;
    background: linear-gradient(to right, transparent, var(--ui-table-head-bg, #{$color-page-bg}) 12px);
    opacity: 0;
    pointer-events: none;
    transition: opacity 120ms ease;

    &:hover:not(:disabled) { background: linear-gradient(to right, transparent, var(--ui-table-head-bg, #{$color-page-bg}) 12px); color: $color-accent-ink; }

    &:hover,
    &:focus-visible {
      opacity: 1;
      pointer-events: auto;
    }
  }

  &__scroll:has(thead:hover) &__corner &__cap {
    opacity: 1;
    pointer-events: auto;
  }

  &__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 40px 16px;
    text-align: center;
    color: $color-muted;

    &--error { color: $color-danger; }
  }

  &__icon { opacity: 0.7; }

  &__text {
    margin: 0;
    max-width: 420px;
    font-size: 14px;
  }

  // flex: 1 — область скролу забирає весь простір картки, що лишився від
  // пейджера; вона й скролиться, шапка та пейджер лишаються на місці.
  // Смуга прокрутки — тонка, без стрілок, як в інших прокрутках кита (scrollbarStyle):
  // системна зі стрілками на Windows виглядала чужою в картці.
  //
  // Місце під смугу — завжди: зʼявилась вона через розкритий рядок чи нову порцію — картка
  // всередині не вужчає, і колонки не рухаються.
  &__scroll {
    overflow: auto;
    flex: 1;
    scrollbar-gutter: stable;
    @include scrollbarStyle(8px);
  }

  // Картка по висоті вмісту вниз не прокручується — місце під смугу ні до чого.
  &--fit &__scroll { scrollbar-gutter: auto; }

  // Продовження шапки над порожнім місцем під смугу: ті самі ручки, що в заголовків.
  &__gutter {
    position: absolute;
    top: 0;
    right: 0;
    box-sizing: border-box;
    background: var(--ui-table-head-bg, #{$color-page-bg});
    border-bottom: var(--ui-table-head-border, 1px solid #{$color-border});
  }

  // Обгортка області прокрутки — опора для тіней країв; сама не прокручується.
  &__body {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }

  // Тінь біля краю, за яким ще є колонки. Без ручки `--ui-table-edge` її немає.
  &__edge {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 4;
    width: var(--ui-table-edge-width, 24px);
    background: var(--ui-table-edge, none);
    opacity: 0;
    pointer-events: none;
    transition: opacity 150ms ease;

    // Відступ від краю — ширина закріплених колонок (style з measureInsets), без них 0.
    &--left { left: 0; transform: scaleX(-1); }
    &--right { right: 0; }

    &.is-shown { opacity: 1; }
  }

  // Підвал лишається як був (зі своєю рамкою й фоном), поруч — клітинка
  // перемикача з тією ж рамкою: stretch тягне її на висоту підвалу.
  &__bottom {
    display: flex;
    align-items: stretch;
  }

  &__footer {
    flex: 1;
    min-width: 0;
  }

  &__view {
    display: flex;
    align-items: center;
    padding: 0 8px;
    border-top: 1px solid $color-border;
    background: $color-page-bg;
  }
}
</style>
