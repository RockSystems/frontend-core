// Віртуалізація серверної таблиці з підвантаженням порцій (`useServerInfiniteList`):
// у DOM лише видимі рядки, наступна порція — коли дійшли до кінця завантаженого.
//
// Таблиця рендерить сама: `items` — які рядки малювати, `padTop` / `padBottom` —
// висота розпірок над і під ними (TableVirtualPad), `measure` — на корінь рядка,
// щоб висоту брати справжню, а не оцінку. Ширини колонок — useTableWidths.

import { useVirtualizer } from '@tanstack/vue-virtual'
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useTableWidths } from './useTableWidths'
/** Те, що потрібно від стора нескінченного списку. */
export interface InfiniteListStore {
  data: {
    isLoading: boolean
    /** Вибірку перечитують: на екрані поки що старі рядки. */
    isRefreshing?: boolean
    /** Завантажено не все; не задано — невідомо. */
    hasMore?: boolean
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
/** Як часто нагадуємо списку, що його кінець на екрані. */
const ASK_AGAIN_MS = 1000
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
  // Доки кінець на екрані, просимо й далі: після збою список бере порцію не одразу, а з паузою
  // (useInfiniteRows), і коли саме — вирішує він.
  let askTimer: ReturnType<typeof setTimeout> | undefined
  function askMore(): void {
    clearTimeout(askTimer)
    const lastIndex = items.value.at(-1)?.index
    if (list.data.isLoading || lastIndex === undefined || lastIndex < options.rows().length - PREFETCH_ROWS) return

    list.data.loadMore()
    if (list.data.hasMore !== false) askTimer = setTimeout(askMore, ASK_AGAIN_MS)
  }
  watch([() => items.value.at(-1)?.index, () => list.data.isLoading], askMore)
  onUnmounted(() => clearTimeout(askTimer))

  // Інша вибірка (фільтр, пошук, сортування) — з першого рядка, а не з місця в старій. І коли
  // прийде відповідь: поки чекали, могли прокрутити старі рядки.
  const isNewSelection = ref(false)
  const isFetching = () => list.data.isRefreshing ?? list.data.isLoading
  watch(() => list.params, () => {
    isNewSelection.value = true
    virtualizer.value.scrollToOffset(0)
    // Запиту не буде: ці рядки вже є.
    void nextTick(() => { if (!isFetching()) isNewSelection.value = false })
  }, { deep: true })

  // Ширини колонок — спільне правило всіх таблиць (useTableWidths).
  const { isMeasured } = useTableWidths({
    table: options.table,
    rows: options.rows,
    widthsKey: options.widthsKey,
    isLoading: () => isNewSelection.value && list.data.isRefreshing === true,
    sample: { size: WARM_OVERSCAN, state: sampleState },
    onNewData: () => {
      if (isNewSelection.value) virtualizer.value.scrollToOffset(0)
      isNewSelection.value = false
    },
  })
  watch(isMeasured, (measured) => { isWidthsWarm.value = measured }, { immediate: true })
  // Відповідь — ті самі рядки: далі це знову звичайна робота з ними.
  watch(isFetching, (fetching) => { if (!fetching) void nextTick(() => { isNewSelection.value = false }) })

  /** Чи на екрані перші рядки: `data-index` — на рядку чи на його tbody (рядок із розкриттям — свій tbody). */
  function sampleState(): 'drawn' | 'coming' | 'away' {
    const indexes = [...options.table.value?.tBodies ?? []]
      .flatMap((body): HTMLElement[] => (body.dataset.index === undefined ? [...body.rows] : [body]))
      .flatMap(element => (element.dataset.index === undefined ? [] : [Number(element.dataset.index)]))
    if (!indexes.length) return 'coming'
    if (Math.min(...indexes) > 0) return 'away'
    return indexes.filter(index => index < WARM_OVERSCAN).length >= Math.min(WARM_OVERSCAN, options.rows().length) ? 'drawn' : 'coming'
  }

  return { items, padTop, padBottom, measure }
}
