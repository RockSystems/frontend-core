// Віртуалізація серверної таблиці з підвантаженням порцій (`useServerInfiniteList`):
// у DOM лише видимі рядки, наступна порція — коли дійшли до кінця завантаженого.
//
// Таблиця рендерить сама: `items` — які рядки малювати, `padTop` / `padBottom` —
// висота розпірок над і під ними (TableVirtualPad), `measure` — на корінь рядка,
// щоб висоту брати справжню, а не оцінку. Ширини колонок — useTableWidths.

import { useVirtualizer } from '@tanstack/vue-virtual'
import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useTableWidths } from './useTableWidths'
/** Те, що потрібно від стора нескінченного списку. */
export interface InfiniteListStore {
  data: {
    isLoading: boolean
    /** Вибірку перечитують: на екрані поки що старі рядки. */
    isRefreshing?: boolean
    loadMore(): void
    setShown(isShown: boolean): void
  }
  /** Параметри вибірки: інші — прокрутка на початок. */
  params: unknown
}

/** Висота рядка до виміру — середня; точну дає measure. */
const DEFAULT_ESTIMATE = 64
/** За скільки рядків до кінця просимо наступну порцію: щоб не впиратися в порожнечу. */
const PREFETCH_ROWS = 30
/** Звичайний запас рядків над і під видимими. */
const OVERSCAN = 8
/** Запас для першого заміру ширин: з видимими виходить близько 50 рядків. */
const WARM_OVERSCAN = 40

export function useVirtualTable(options: {
  /** Таблиця; скролиться її батько — область прокрутки UiTableCard. */
  table: Readonly<Ref<HTMLTableElement | null>>
  /** Рядки в порядку показу; ключ — `id`. */
  rows: () => ReadonlyArray<{ id: string }>
  list: InfiniteListStore
  estimateSize?: number
  /**
   * Ключ таблиці для ширин колонок, змінених руками. З ним межі колонок у шапці
   * можна тягнути, а ширини памʼятаються (SharedConfig.columnWidths чи браузер);
   * без нього ширини лише автоматичні.
   */
  widthsKey?: string
}) {
  const { list } = options

  // Запит увімкнений, лише поки таблиця на екрані (див. useServerInfiniteList).
  onMounted(() => list.data.setShown(true))
  onUnmounted(() => list.data.setShown(false))

  // Елемент прокрутки читаємо в самому computed: картка перемальовує таблицю
  // (порожньо → дані), і без перерахунку опцій віртуалізатор слухав би прокрутку
  // вже неіснуючого елемента.
  const scrollEl = computed(() => options.table.value?.parentElement ?? null)
  // Ширини ще не заміряні — малюємо більше рядків, щоб найширші потрапили в перший замір.
  const isWidthsWarm = ref(false)
  const virtualizer = useVirtualizer(computed(() => {
    const element = scrollEl.value
    const rows = options.rows()

    return {
      count: rows.length,
      getScrollElement: () => element,
      estimateSize: () => options.estimateSize ?? DEFAULT_ESTIMATE,
      overscan: isWidthsWarm.value ? OVERSCAN : WARM_OVERSCAN,
      getItemKey: (index: number) => rows[index]?.id ?? index,
    }
  }))

  const items = computed(() => virtualizer.value.getVirtualItems())
  const padTop = computed(() => items.value[0]?.start ?? 0)
  const padBottom = computed(() => {
    const last = items.value.at(-1)
    return last ? virtualizer.value.getTotalSize() - last.end : 0
  })

  /** На корінь рядка (`:ref`): компонент чи елемент — висоту беремо справжню. */
  function measure(target: unknown): void {
    const node = target instanceof Element ? target : (target as { $el?: unknown } | null)?.$el
    if (node instanceof Element) virtualizer.value.measureElement(node)
  }

  // Дійшли до кінця завантаженого — наступна порція. І коли закінчився запит:
  // просьба посеред іншого ігнорується, а індекс уже не зміниться — список застряг би.
  watch([() => items.value.at(-1)?.index, () => list.data.isLoading], ([lastIndex, isLoading]) => {
    if (!isLoading && lastIndex !== undefined && lastIndex >= options.rows().length - PREFETCH_ROWS) list.data.loadMore()
  })

  // Інша вибірка (фільтр, пошук, сортування) — з першого рядка, а не з місця в старій.
  let isNewSelection = false
  watch(() => list.params, () => {
    isNewSelection = true
    virtualizer.value.scrollToOffset(0)
  }, { deep: true })

  // Ширини колонок — спільне правило всіх таблиць (useTableWidths). Віртуальній
  // міряти лише тоді, коли запас рядків уже намальований: інакше замір пішов би по видимих.
  const { isMeasured } = useTableWidths({
    table: options.table,
    rows: options.rows,
    widthsKey: options.widthsKey,
    sampleSize: WARM_OVERSCAN,
    isLoading: () => list.data.isRefreshing ?? false,
    // Нову вибірку міряємо лише з початку: відповідь із кешу приходить раніше, ніж
    // прокрутка туди доїде, і без перших рядків замір був би порожній.
    isReady: () => !isWidthsWarm.value && (!isNewSelection || !items.value[0]?.index) && drawnRows() >= items.value.length,
  })
  watch(isMeasured, (measured) => {
    isWidthsWarm.value = measured
    if (measured) isNewSelection = false
  }, { immediate: true })

  /** Намальовані рядки: `data-index` — на рядку чи на його tbody (рядок із розкриттям — свій tbody). */
  function drawnRows(): number {
    const bodies = [...options.table.value?.tBodies ?? []]
    return bodies.reduce((sum, body) =>
      sum + (body.dataset.index === undefined ? [...body.rows].filter(row => row.dataset.index !== undefined).length : 1), 0)
  }

  return { items, padTop, padBottom, measure }
}
