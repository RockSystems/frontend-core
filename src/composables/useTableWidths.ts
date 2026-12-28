// Ширини колонок — одне правило на всі таблиці: віртуальні (useVirtualTable кличе це сам)
// і звичайні (звіт однією порцією, таблиця в картці). Таблиця правил — docs/tables.md.
//
// Три кроки, і кожен окремо:
//   замір (columnRuler)  — скільки місця треба вмісту; лише коли прийшли інші дані чи колонки;
//   розподіл (columnPlan) — скільки дати кожній колонці в цій картці; чиста арифметика;
//   показ (тут)          — ширини на комірки шапки, `t--frozen` (table-layout: fixed).
//
// Таблиця ніколи не «розморожується»: старі ширини діють, доки не готові нові. Тому інше
// вікно, вид чи повтор після помилки нічого не міряють, а лише ділять відоме наново.

import { useMutationObserver, useResizeObserver } from '@vueuse/core'
import { computed, onScopeDispose, provide, ref, watch, type Ref } from 'vue'
import { ColumnPlan, type ColumnMeasure } from '../components/tables/columnPlan'
import { ColumnRuler } from '../components/tables/columnRuler'
import { TABLE_WIDTHS_KEY } from '../components/tables/tableCard.context'
import { TableWidthsState } from '../components/tables/tableWidths'
import { useColumnResize } from './useColumnResize'
import { useCutCells } from './useCutCells'

type TableRow = { id: string }

/** Самі дані рядка: обгортки таблиці (TanStack) нові на кожну порцію, а дані — ті самі. */
const dataOf = (row: TableRow): unknown => ('original' in row ? row.original : row)

export function useTableWidths(options: {
  /** Таблиця; скролиться її батько — область прокрутки UiTableCard чи картки. */
  table: Readonly<Ref<HTMLTableElement | null>>
  /** Рядки в порядку показу. Інші дані — перевіряємо, чи все влазить. */
  rows: () => ReadonlyArray<TableRow>
  /** @deprecated Не потрібне: інші дані ядро бачить по самих рядках. */
  selection?: () => unknown
  /**
   * Ключ таблиці для ширин колонок, змінених руками. З ним межі колонок у шапці
   * можна тягнути, а ширини памʼятаються (SharedConfig.columnWidths чи браузер);
   * без нього ширини лише автоматичні.
   */
  widthsKey?: string
  /** Чи вже намальовано все, по чому міряти (віртуальна — запас рядків). Без нього — так. */
  isReady?: () => boolean
  /** По скількох перших рядках міряємо (віртуальна малює не всі). Без нього — по всіх. */
  sampleSize?: number
  /** Чи ще йде запит: на екрані поки що старі рядки. */
  isLoading?: () => boolean
}) {
  const scrollEl = computed(() => options.table.value?.parentElement ?? null)
  const savedWidths = computed(() => (options.widthsKey ? TableWidthsState.get(options.widthsKey) : {}))

  /** Є відповідь, скільки місця треба цим даним; `false` — чекаємо на рядки. */
  const isMeasured = ref(false)
  /** Заміри за набором колонок: повернулись до іншого виду — ширини ті самі. */
  const known = new Map<string, ColumnMeasure[]>()
  /**
   * Замір по чужих рядках: колонки вже нові (інша вкладка), а відповідь ще йде. Перший
   * замір по своїх замінює його, а не розширює.
   */
  let provisional: string | null = null

  // === Замір ================================================================

  // Інші дані — замір. Дописана порція, розкриття рядка, повторний рендер дають ті самі
  // рядки від початку, і колонки не рухаються.
  let measuredRows: unknown[] = []
  watch(options.rows, (rows) => {
    const next = rows.slice(0, options.sampleSize).map(dataOf)
    if (!next.length) return
    const shared = Math.min(next.length, measuredRows.length)
    const isSame = shared > 0 && next.slice(0, shared).every((row, index) => row === measuredRows[index])
    measuredRows = isSame && measuredRows.length > next.length ? measuredRows : next
    if (!isSame) isMeasured.value = false
  }, { immediate: true })

  function availableWidth(): number {
    const parent = scrollEl.value
    if (!parent) return 0
    // Без відступів: таблиця в картці (не в області прокрутки) стоїть усередині них.
    const style = getComputedStyle(parent)
    return parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  }

  /** Заміряти, якщо є що й чим; інакше лишається те, що знали. */
  function measure(table: HTMLTableElement, header: HTMLTableRowElement, signature: string): void {
    if (!options.rows().length || options.isReady?.() === false) return
    const before = provisional === signature ? undefined : known.get(signature)
    if (!before && !ColumnRuler.hasRows(table, header)) return

    // Перші рядки віртуальної таблиці, а не ті, до яких докрутили: колонки не мають залежати від
    // прокрутки. Нічого ще не знаємо, а перших на екрані немає — тоді ті, що є.
    const isFromTop = before || ColumnRuler.hasRows(table, header, options.sampleSize)
    const fresh = ColumnRuler.measure(table, header, isFromTop ? { sampleSize: options.sampleSize } : {})
    known.set(signature, before ? ColumnPlan.grow(before, fresh, availableWidth()) : fresh)
    provisional = !before && options.isLoading?.() ? signature : null
    // Те, що змінилось досі, вже заміряно.
    observer.takeRecords()
    isMeasured.value = true
    measureAfterFonts()
  }

  // Вміст, що прийшов пізніше за рядки: підсумки окремим запитом, підпис замість id, інший
  // заголовок. Міряємо лише ці комірки; влазять — нічого не відбувається.
  function measureLate(table: HTMLTableElement, header: HTMLTableRowElement, records: MutationRecord[]): void {
    const cells = new Set<Element>()
    for (const { target } of records) {
      const cell = ColumnRuler.cellOf(table, target)
      // Кнопки й поля міняються, бо людина з ними працює: від цього колонки не рухаються.
      if (!cell || cell.dataset.kind === 'actions' || cell.querySelector('input, select, textarea')) continue
      cells.add(cell)
    }
    const signature = ColumnRuler.signature(header)
    const before = known.get(signature)
    if (!cells.size || !before) return

    const fresh = ColumnRuler.measure(table, header, { sampleSize: options.sampleSize, cells })
    const after = ColumnPlan.grow(before, fresh, availableWidth())
    if (after === before) return
    known.set(signature, after)
    refresh()
  }

  // Шрифт таблиці ще вантажився — текст після нього ширший, і суми різались на кілька
  // пікселів. Чекаємо лише на нього: інший шрифт, потрібний сторінці згодом, таблиці не чіпає.
  let isWaitingFonts = false
  function measureAfterFonts(): void {
    const fonts = globalThis.document?.fonts
    if (isWaitingFonts || fonts?.status !== 'loading') return
    isWaitingFonts = true
    void fonts.ready.then(() => {
      isWaitingFonts = false
      forget()
    })
  }

  /** Заміряти наново з чистого аркуша: старі заміри вже не про ці дані. */
  function forget(): void {
    known.clear()
    provisional = null
    isMeasured.value = false
    refresh()
  }

  // === Показ ================================================================

  function refresh(): void {
    const table = options.table.value
    const header = table && ColumnRuler.header(table)
    // Схована таблиця (вкладка, згорнутий блок) розмірів не має: чекаємо, поки покажуть.
    if (!header || resize.isDragging() || !scrollEl.value?.clientWidth || !table.getClientRects().length) return

    const signature = ColumnRuler.signature(header)
    if (!known.has(signature)) isMeasured.value = false
    if (!isMeasured.value) measure(table, header, signature)
    const columns = known.get(signature)
    if (columns) show(table, header, columns)
  }

  // Своя ширина міняє лише свою колонку: автоматичні ширини решти від неї не залежать.
  // Тому після перетягування, зміни періоду й перезавантаження таблиця та сама.
  function show(table: HTMLTableElement, header: HTMLTableRowElement, columns: ColumnMeasure[]): void {
    const widths = ColumnPlan.widths(columns, availableWidth())
      .map((width, index) => savedWidths.value[columns[index].key] ?? width)
    // Дробні, як є: округлені вгору в сумі виходили ширші за картку на кілька
    // пікселів, і прокрутка вбік зʼявлялась навіть там, де все вміщалось.
    for (const [index, cell] of [...header.cells].entries()) {
      cell.style.boxSizing = 'border-box'
      cell.style.width = `${widths[index]}px`
      // Колонки, підтягнуті руками: їх підсвічує наведення на «скинути».
      cell.toggleAttribute('data-own', columns[index].key in savedWidths.value)
    }
    // Таблиця — рівно сума колонок: на 100% браузер розкидав би різницю по всіх
    // колонках, зокрема й по кнопках.
    table.style.width = `${widths.reduce((sum, width) => sum + width, 0)}px`
    table.classList.add('t--frozen')
    table.classList.toggle('t--resizable', options.widthsKey !== undefined)
    // Висота шапки — плашці «скинути ширину» в куті (UiTableCard). Дробна, як є:
    // округлена зсувала нижню лінію плашки на пів пікселя від лінії шапки.
    scrollEl.value?.style.setProperty('--t-head-h', `${header.getBoundingClientRect().height}px`)
  }

  // === Коли =================================================================

  // Зміна в самій таблиці: намалювались рядки, додалась колонка, прийшла нова таблиця.
  // Дивимось на те, що на екрані, а не вгадуємо причину: кожна забута причина — це
  // таблиця без ширин. Нічого не змінилось для колонок — лише порівняли підпис.
  let shownSignature = ''
  function refreshIfNeeded(records: MutationRecord[] = []): void {
    const table = options.table.value
    if (!table) return
    const header = ColumnRuler.header(table)
    if (!header) {
      // Міряти нема чого й не буде: інакше віртуальна таблиця весь час малювала б запас рядків.
      if (ColumnRuler.isGrouped(table)) isMeasured.value = true
      return
    }
    const signature = ColumnRuler.signature(header)
    if (isMeasured.value && signature === shownSignature && table.classList.contains('t--frozen')) {
      if (records.length) measureLate(table, header, records)
      return
    }
    shownSignature = signature
    refresh()
  }
  const observer = useMutationObserver(options.table, refreshIfNeeded, { childList: true, characterData: true, subtree: true })
  watch([options.table, options.rows, isMeasured], () => refreshIfNeeded(), { flush: 'post', immediate: true })

  // Картка стала іншої ширини (вікно, масштаб сторінки, бічне меню) чи її показали. Не в
  // самому спостерігачі, а в наступному кадрі: запис ширини посеред нього — помилка
  // «ResizeObserver loop» у консолі.
  let frame = 0
  useResizeObserver(scrollEl, () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(refresh)
  })
  onScopeDispose(() => globalThis.cancelAnimationFrame?.(frame))

  // === Ширини руками ========================================================

  function setOwn(own: Record<string, number>): void {
    if (options.widthsKey) TableWidthsState.set(options.widthsKey, own)
  }

  const resize = useColumnResize({
    table: options.table,
    isEnabled: () => options.widthsKey !== undefined && isMeasured.value,
    onResize: (column, width) => setOwn({ ...savedWidths.value, [column]: width }),
    onAuto: (column) => {
      setOwn(Object.fromEntries(Object.entries(savedWidths.value).filter(([key]) => key !== column)))
    },
    onCancel: refresh,
  })
  // Сюди ж приходять ширини з акаунта, якщо він відповів після заміру.
  watch(savedWidths, refresh)

  // Кнопка «скинути ширину» в UiTableCard. Без `widthsKey` — null: інакше
  // картка всередині такої таблиці взяла б ширини таблиці-предка.
  provide(TABLE_WIDTHS_KEY, options.widthsKey === undefined ? null : {
    hasOwn: computed(() => Object.keys(savedWidths.value).length > 0),
    reset: () => {
      setOwn({})
      forget()
    },
  })

  useCutCells(options.table)

  return { isMeasured }
}
