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
import { computed, nextTick, onScopeDispose, provide, ref, watch, type Ref } from 'vue'
import { ColumnPlan, type ColumnMeasure } from '../components/tables/columnPlan'
import { ColumnRuler } from '../components/tables/columnRuler'
import { TABLE_WIDTHS_KEY } from '../components/tables/tableCard.context'
import { TableWidthsState } from '../components/tables/tableWidths'
import { useColumnResize } from './useColumnResize'
import { useCutCells } from './useCutCells'

type TableRow = { id: string }

/** Заміри одного набору колонок. */
interface Fit {
  /** До чого колонки вже дійшли: назад не звужуються. */
  known: ColumnMeasure[]
  /** Скільки треба теперішнім даним. Чи вистачає `known`, залежить ще й від ширини картки. */
  latest: ColumnMeasure[]
  /** Яким даним цей замір (`version`). */
  version: number
  /** Дані ті самі, а міряти треба наново: довантажився шрифт, підпис прийшов у сховану таблицю. */
  isStale: boolean
  /** Чи були на екрані всі перші рядки: прокрутили вниз — їх там немає. */
  isComplete: boolean
  /** Міряли по чужих рядках (колонки вже нові, а відповідь ще йде): свої його замінять. */
  isGuess: boolean
}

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
  /** Чи чекаємо на іншу вибірку: на екрані поки що старі рядки. Фонове перечитування — не воно. */
  isLoading?: () => boolean
  /** Віртуальна таблиця малює не всі рядки: міряємо перші `size`. */
  sample?: {
    size: number
    /** Де вони: намальовані всі; ще малюються; таблицю прокрутили, і їх на екрані немає. */
    state: () => 'drawn' | 'coming' | 'away'
  }
  /** Прийшли інші дані (не дописана порція й не розкриття рядка). */
  onNewData?: () => void
}) {
  const scrollEl = computed(() => options.table.value?.parentElement ?? null)
  const savedWidths = computed(() => (options.widthsKey ? TableWidthsState.get(options.widthsKey) : {}))

  /** Теперішні дані заміряно; `false` — віртуальна таблиця малює запас рядків для заміру. */
  const isMeasured = ref(false)
  /** За набором колонок: повернулись до іншого виду — ширини ті самі. */
  const fits = new Map<string, Fit>()

  // === Замір ================================================================

  // Номер даних. Замір знає, яким даним він належить, тож застарілий не покажемо, де б він
  // не лежав: в іншому виді, у схованій вкладці, після прокрутки.
  let version = 0
  let measuredRows: unknown[] = []
  // Дописана порція, розкриття рядка, повторний рендер дають ті самі рядки від початку. У
  // короткій таблиці доданий унизу рядок — нові дані: у замірі його ще не було.
  watch(options.rows, (rows) => {
    const next = rows.slice(0, options.sample?.size).map(dataOf)
    if (!next.length) return
    const isSame = next.length <= measuredRows.length && next.every((row, index) => row === measuredRows[index])
    measuredRows = next
    if (isSame) return
    version++
    isMeasured.value = false
    options.onNewData?.()
  }, { immediate: true })

  /**
   * Місце для колонок — завжди без смуги прокрутки, навіть поки її немає: інакше розкритий
   * рядок чи нова порція показували б смугу, картка вужчала, і колонки ділились наново.
   * `tail` — скільки під неї лишилось порожнім.
   */
  function space(): { available: number; tail: number } {
    const parent = scrollEl.value
    if (!parent) return { available: 0, tail: 0 }
    // Без відступів: таблиця в картці (не в області прокрутки) стоїть усередині них.
    const style = getComputedStyle(parent)
    const inner = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    if (parent.dataset.scrollY === undefined) return { available: inner, tail: 0 }
    const bar = parent.offsetWidth - parent.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)
    const tail = bar > 0 ? 0 : barWidth(parent)
    return { available: inner - tail, tail }
  }

  /** Ширина смуги прокрутки цієї картки. Міряємо пробою: самої смуги зараз може не бути. */
  let bar = { scale: 0, width: 0 }
  function barWidth(parent: HTMLElement): number {
    // Масштаб сторінки міняє смугу: вона лишається тих самих екранних пікселів.
    if (bar.scale === globalThis.devicePixelRatio) return bar.width
    const probe = parent.cloneNode(false) as HTMLElement
    probe.style.cssText = 'position: absolute; visibility: hidden; width: 100px; height: 100px; border: 0; overflow-y: scroll;'
    parent.after(probe)
    const width = probe.offsetWidth - probe.clientWidth
    // У схованій картці проба без розмірів: такий нуль не запамʼятовуємо.
    if (probe.offsetWidth) bar = { scale: globalThis.devicePixelRatio, width }
    probe.remove()
    return width
  }

  /** Що показуємо: у ширшій картці вистачало відомого, а у вужчій новим даним може й не вистачити. */
  const shownBy = (fit: Fit): ColumnMeasure[] => ColumnPlan.grow(fit.known, fit.latest, space().available)

  const sampleState = () => options.sample?.state() ?? 'drawn'
  const isFresh = (fit: Fit | undefined): fit is Fit =>
    fit?.version === version && !fit.isStale && (fit.isComplete || sampleState() === 'away')

  /**
   * На екрані чужі рядки: колонки вже інші (вкладка), а відповідь для них ще йде. Ці самі
   * рядки ми вже міряли — з іншим набором колонок.
   */
  const isForeign = (fit: Fit | undefined): boolean =>
    options.isLoading?.() === true && fit?.version !== version
    && [...fits.values()].some(other => other !== fit && other.version === version)

  function measure(table: HTMLTableElement, header: HTMLTableRowElement, signature: string): void {
    const state = sampleState()
    // Скелетон чи запас рядків, що ще малюється: ширин по них не дізнатись.
    if (state === 'coming' || !options.rows().length || !ColumnRuler.hasRows(table, header)) return

    const fit = fits.get(signature)
    // Перші рядки, а не ті, до яких докрутили: колонки не мають залежати від прокрутки. Нічого
    // ще не знаємо, а перших на екрані немає — беремо ті, що є, а перші додамо, коли зʼявляться.
    const fresh = ColumnRuler.measure(table, header, state === 'drawn' || fit ? { sampleSize: options.sample?.size } : {})
    fits.set(signature, {
      known: fit && !fit.isGuess ? shownBy(fit) : fresh,
      latest: fresh,
      version,
      isStale: false,
      isComplete: state === 'drawn',
      // Ті самі рядки, міряні вдруге (докрутили до перших), чужими бути не перестали.
      isGuess: fit?.version === version ? fit.isGuess : isForeign(fit),
    })
    // Те, що змінилось досі, вже заміряно.
    observer.takeRecords()
    measureAfterFonts(fit === undefined && fits.size === 1)
  }

  // Вміст, що прийшов пізніше за рядки: підсумки окремим запитом, підпис замість id, інший
  // заголовок. Міряємо лише ці комірки; влазять — нічого не відбувається.
  function measureLate(table: HTMLTableElement, header: HTMLTableRowElement, records: MutationRecord[]): void {
    const cells = new Set<HTMLTableCellElement>()
    for (const { target } of records) {
      const cell = ColumnRuler.cellOf(table, target)
      if (cell && cell.dataset.kind !== 'actions') cells.add(cell)
    }
    // Кнопка чи поле в одній комірці змінились, бо людина з ними працює: від цього колонки не
    // рухаються. Змінились у багатьох комірках колонки разом — це прийшли підписи.
    const changed = new Map<number, number>()
    for (const cell of cells) changed.set(cell.cellIndex, (changed.get(cell.cellIndex) ?? 0) + 1)
    for (const cell of cells) {
      const isAlone = cell.tagName === 'TD' && changed.get(cell.cellIndex) === 1
      if (isAlone && cell.querySelector('button, input, select, textarea, [role="combobox"]')) cells.delete(cell)
    }
    const fit = fits.get(ColumnRuler.signature(header))
    if (!cells.size || !fit) return

    // Інші види цього вмісту ще не бачили.
    for (const other of fits.values()) if (other !== fit) other.isStale = true
    if (!isShown(table)) {
      fit.isStale = true
      return
    }
    fit.latest = ColumnPlan.widest(fit.latest, ColumnRuler.measure(table, header, { sampleSize: options.sample?.size, cells }))
    refresh()
  }

  // Шрифт таблиці ще вантажився — текст після нього інший завширшки. Перший замір робимо
  // наново, а далі, як і з іншими даними, колонки лише ширшають: шрифт для рідкісної літери
  // може довантажитись і посеред роботи.
  let isWaitingFonts = false
  function measureAfterFonts(isFirst: boolean): void {
    const fonts = globalThis.document?.fonts
    if (isWaitingFonts || fonts?.status !== 'loading') return
    isWaitingFonts = true
    const measured = version
    void fonts.ready.then(() => {
      isWaitingFonts = false
      if (isFirst && version === measured) fits.clear()
      else for (const fit of fits.values()) fit.isStale = true
      isMeasured.value = false
      refresh()
    })
  }

  // === Показ ================================================================

  /** Схована таблиця (вкладка, згорнутий блок) розмірів не має: чекаємо, поки покажуть. */
  const isShown = (table: HTMLTableElement): boolean =>
    !!scrollEl.value?.clientWidth && table.getClientRects().length > 0

  function refresh(canFill = true): void {
    const table = options.table.value
    const header = table && ColumnRuler.header(table)
    if (!header || resize.isDragging() || !isShown(table)) return

    const signature = ColumnRuler.signature(header)
    const before = fits.get(signature)
    // Знайома вкладка з чужими рядками: її ширини відомі, чекаємо на її відповідь.
    const isAwaiting = before !== undefined && isForeign(before)
    if (!isFresh(before) && !isAwaiting) measure(table, header, signature)
    // Застарілий замір лишається на екрані, доки не готовий новий.
    const fit = fits.get(signature)
    isMeasured.value = isAwaiting || isFresh(fit)
    if (fit) show(table, header, shownBy(fit), canFill)
  }

  // Запит закінчився. Нових рядків немає — отже, ці й були відповіддю: вони вже не чужі.
  watch(() => options.isLoading?.() ?? false, (isLoading) => {
    if (!isLoading) void nextTick(() => {
      const header = options.table.value && ColumnRuler.header(options.table.value)
      const fit = header && fits.get(ColumnRuler.signature(header))
      if (fit?.version === version) fit.isGuess = false
      refreshIfNeeded()
    })
  })

  let isFilling = false
  /** На скільки (менше пікселя) колонки ширші за картку, яку заповнюють. */
  let excess = 0

  // Своя ширина міняє лише свою колонку: автоматичні ширини решти від неї не залежать.
  // Тому після перетягування, зміни періоду й перезавантаження таблиця та сама.
  function show(table: HTMLTableElement, header: HTMLTableRowElement, columns: ColumnMeasure[], canFill = true): void {
    const { available, tail: free } = space()
    const widths = ColumnPlan.widths(columns, available)
      .map((width, index) => savedWidths.value[columns[index].key] ?? width)
    const sum = widths.reduce((total, width) => total + width, 0)
    // Таблиця рівно в картку: останню колонку дотягує сам браузер. Тоді, коли смуга
    // зʼявляється чи вікно вужчає, немає й кадру з прокруткою вбік.
    isFilling = canFill && Math.abs(sum - available) < 1
    // Дробові ширини значень бувають на частку пікселя ширші за цілу картку. Прокрутка вбік
    // заради неї ні до чого, а з останньої колонки її не забираємо: заголовок втратив би
    // літеру під «…». Віддає її відступ.
    excess = isFilling ? Math.max(sum - available, 0) : 0
    // Ширша за картку прокручується вбік, і місце під смугу їй ні до чого.
    const tail = sum <= available + 1 ? free - excess : 0

    // Дробні, як є: округлені вгору в сумі виходили ширші за картку на кілька
    // пікселів, і прокрутка вбік зʼявлялась навіть там, де все вміщалось.
    const last = widths.length - 1
    for (const [index, cell] of [...header.cells].entries()) {
      cell.style.boxSizing = 'border-box'
      cell.style.width = index < last ? `${widths[index]}px` : isFilling ? 'auto' : `${widths[index] + tail}px`
      // Колонки, підтягнуті руками: їх підсвічує наведення на «скинути».
      cell.toggleAttribute('data-own', columns[index].key in savedWidths.value)
    }
    // Інакше таблиця — рівно сума колонок: на 100% браузер розкидав би різницю по всіх
    // колонках, зокрема й по кнопках.
    table.style.width = isFilling ? '100%' : `${sum + tail}px`
    table.style.setProperty('--t-tail', `${tail}px`)
    table.classList.add('t--frozen')
    table.classList.toggle('t--resizable', options.widthsKey !== undefined)
    // Таблиця просто в UiCard тоді прокручується в ній самій.
    table.classList.toggle('t--wide', sum > available + 1)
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
    if (!header) return
    const signature = ColumnRuler.signature(header)
    if (isFresh(fits.get(signature)) && signature === shownSignature && table.classList.contains('t--frozen')) {
      if (records.length) measureLate(table, header, records)
      return
    }
    shownSignature = signature
    refresh()
  }
  const observer = useMutationObserver(options.table, refreshIfNeeded, { childList: true, characterData: true, subtree: true })
  watch([options.table, options.rows, isMeasured], () => refreshIfNeeded(), { flush: 'post' })

  // Картка стала іншої ширини (вікно, масштаб сторінки, бічне меню) чи її показали. Не в
  // самому спостерігачі, а в наступному кадрі: запис ширини посеред нього — помилка
  // «ResizeObserver loop» у консолі.
  let frame = 0
  useResizeObserver(scrollEl, () => {
    // Смуга прокрутки зʼявилась чи зникла — її місце міняємо одразу, до того як кадр намальовано.
    const table = options.table.value
    if (table && isFilling && isShown(table)) table.style.setProperty('--t-tail', `${space().tail - excess}px`)
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => refresh())
  })
  onScopeDispose(() => globalThis.cancelAnimationFrame?.(frame))

  // === Ширини руками ========================================================

  function setOwn(own: Record<string, number>): void {
    if (options.widthsKey) TableWidthsState.set(options.widthsKey, own)
  }

  const resize = useColumnResize({
    table: options.table,
    isEnabled: () => options.widthsKey !== undefined && options.table.value?.classList.contains('t--frozen') === true,
    onStart: () => refresh(false),
    onResize: (column, width) => setOwn({ ...savedWidths.value, [column]: width }),
    onAuto: (column) => {
      setOwn(Object.fromEntries(Object.entries(savedWidths.value).filter(([key]) => key !== column)))
    },
    onCancel: () => refresh(),
  })
  // Сюди ж приходять ширини з акаунта, якщо він відповів після заміру.
  watch(savedWidths, () => refresh())

  // Кнопка «скинути ширину» в UiTableCard. Без `widthsKey` — null: інакше
  // картка всередині такої таблиці взяла б ширини таблиці-предка.
  provide(TABLE_WIDTHS_KEY, options.widthsKey === undefined ? null : {
    hasOwn: computed(() => Object.keys(savedWidths.value).length > 0),
    reset: () => setOwn({}),
  })

  useCutCells(options.table)

  return { isMeasured }
}
