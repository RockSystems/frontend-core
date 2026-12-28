// Скільки місця дати кожній колонці. Чиста арифметика: ні DOM, ні стану — ті самі
// заміри й та сама ширина картки завжди дають ті самі колонки. Правила — docs/tables.md.

import type { ColumnKind } from './tableColumnKind'

/** Замір однієї колонки (columnRuler): від ширини картки він не залежить. */
export interface ColumnMeasure {
  key: string
  kind: ColumnKind
  /** Найширше значення колонки разом із заголовком, в один рядок. */
  natural: number
  /** Сам заголовок: вужче текстову колонку не стискаємо — він завжди цілий. */
  header: number
  /** У колонці плашки (TableChips): вона не вужча за найширшу з них. */
  hasChips: boolean
}

/** Текстова колонка не вужча за це (чи за свій текст, якщо він коротший); стискається нижче лише тоді, коли так таблиця вміщується без прокрутки. */
const TEXT_MIN_WIDTH = 160
/** Різниця, якої не видно: дробові пікселі різних замірів. */
const EPSILON = 0.5

/** Межа стиснення: заголовок цілий, плашка теж. */
const floorOf = (column: ColumnMeasure): number =>
  column.hasChips ? column.natural : Math.min(column.natural, column.header)

/** Скільки колонці треба, щоб нічого не зіпсувати: значенню — усе, тексту — його мінімум. */
const needOf = (column: ColumnMeasure): number =>
  column.kind === 'text' ? Math.max(floorOf(column), Math.min(column.natural, TEXT_MIN_WIDTH)) : column.natural

const sumOf = (values: number[]): number => values.reduce((sum, value) => sum + value, 0)

/**
 * Розподілити `space`: кожній колонці її мінімум, далі — до природної ширини, а що
 * лишилось — пропорційно їй.
 */
function distribute(columns: ColumnMeasure[], space: number): number[] {
  const mins = columns.map(needOf)
  const growth = columns.map((column, index) => Math.max(column.natural - mins[index], 0))
  const growthSum = sumOf(growth)
  const naturalSum = sumOf(columns.map(column => column.natural))
  const free = space - sumOf(mins)
  const toNatural = Math.min(free, growthSum)
  const rest = free - toNatural

  return columns.map((column, index) => mins[index]
    + (growthSum ? toNatural * growth[index] / growthSum : 0)
    + (naturalSum ? rest * column.natural / naturalSum : 0))
}

/** Текстові колонки ділять між собою все, що лишили решта. */
function planTexts(texts: ColumnMeasure[], space: number): number[] {
  const mins = texts.map(needOf)
  const floors = texts.map(floorOf)
  if (space > sumOf(mins)) return distribute(texts, space)
  // Не влазить навіть до межі — таблиця вже прокручується вбік, і стискати текст до
  // заголовка нічого не рятує, лише ріже імена («Ш…»): лишаємо мінімум.
  if (space <= sumOf(floors)) return mins
  // Трохи не влазить — стискаються між мінімумом і межею, без прокрутки вбік.
  const share = (space - sumOf(floors)) / (sumOf(mins) - sumOf(floors) || 1)

  return texts.map((_, index) => floors[index] + (mins[index] - floors[index]) * share)
}

export const ColumnPlan = {
  /**
   * Автоматичні ширини. Значення й кнопки — за вмістом, вільне місце — текстовим
   * колонкам; немає текстових — значенням. Не влазить — прокрутка вбік.
   */
  widths(columns: ColumnMeasure[], available: number): number[] {
    const texts = columns.filter(column => column.kind === 'text')
    const flexible = texts.length ? texts : columns.filter(column => column.kind === 'value')
    const space = available - sumOf(columns.filter(column => !flexible.includes(column)).map(column => column.natural))
    const planned = texts.length
      ? planTexts(texts, space)
      : space > sumOf(flexible.map(column => column.natural)) ? distribute(flexible, space) : flexible.map(column => column.natural)

    return columns.map((column) => {
      const index = flexible.indexOf(column)
      return index < 0 ? column.natural : planned[index]
    })
  },

  /**
   * Нові дані в тих самих колонках. Усе влазить — колонки не рухаються, хоч значення
   * й стали коротшими. Не влазить — ширшають, і вже не звужуються: туди-сюди їх
   * ганяла б кожна зміна періоду.
   */
  grow(known: ColumnMeasure[], fresh: ColumnMeasure[], available: number): ColumnMeasure[] {
    const widths = ColumnPlan.widths(known, available)
    const isEnough = fresh.every((column, index) =>
      needOf(column) <= Math.max(widths[index], needOf(known[index])) + EPSILON)
    return isEnough ? known : ColumnPlan.widest(known, fresh)
  },

  /** Обидва заміри разом: кожній колонці — більше з двох. */
  widest: (columns: ColumnMeasure[], other: ColumnMeasure[]): ColumnMeasure[] =>
    columns.map((column, index) => ({
      ...column,
      natural: Math.max(column.natural, other[index].natural),
      header: Math.max(column.header, other[index].header),
      hasChips: column.hasChips || other[index].hasChips,
    })),
}
