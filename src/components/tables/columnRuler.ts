// Лінійка колонок: міряє, скільки місця треба вмісту. Живу таблицю не чіпає — міряє
// невидиму копію її шапки, рядків і підсумків, яка живе лише мить самого заміру.
//
// Раніше на мить заміру перемальовували саму таблицю, і в замір потрапляло все, що в ній
// було: розкритий рядок із вкладеною таблицею розтягував колонки на сотні тисяч пікселів,
// скелетон чи порожня комірка — стискали, а прокрутка стрибала.

import type { ColumnMeasure } from './columnPlan'
import type { ColumnKind } from './tableColumnKind'

/** Службова комірка без колонки (кнопка розкриття): за позицією. */
const keyOf = (cell: HTMLTableCellElement): string => cell.dataset.col ?? `#${cell.cellIndex}`

function kindOf(cell: HTMLTableCellElement): ColumnKind {
  // Кнопка розкриття — рівно за вмістом, як і кнопки рядка: вільне місце їй ні до чого.
  if (cell.classList.contains('t__th--toggle')) return 'actions'
  const kind = cell.dataset.kind
  return kind === 'text' || kind === 'actions' ? kind : 'value'
}

export interface RulerScope {
  /** Міряти лише перші N рядків віртуальної таблиці: які намальовані зараз — залежить від прокрутки. */
  sampleSize?: number
  /** Лише ці комірки: у них змінився вміст (підсумок чи підпис прийшов пізніше за рядки). */
  cells?: ReadonlySet<Element>
}

/** Номер рядка віртуальної таблиці: `data-index` — на рядку чи на його tbody. */
const indexOf = (row: HTMLTableRowElement): number =>
  Number(row.dataset.index ?? row.parentElement?.dataset.index ?? 0)

/**
 * Рядок, що щось каже про колонки. Спільна на кілька колонок комірка (розкритий рядок,
 * розпірка) про жодну з них нічого не каже, скелетон — теж.
 */
function isMeasurable(row: HTMLTableRowElement, columns: number, sampleSize = Infinity): boolean {
  const cells = [...row.cells]
  return cells.reduce((sum, cell) => sum + cell.colSpan, 0) === columns
    && cells.some(cell => cell.colSpan === 1)
    && !row.classList.contains('t__row--skeleton')
    && indexOf(row) < sampleSize
}

/** Копія рядка для заміру; комірка, яку не міряємо (підсумок «Усього: 128» на кілька колонок), — порожня. */
function copyRow(row: HTMLTableRowElement, cells?: ReadonlySet<Element>): HTMLTableRowElement {
  const copy = row.cloneNode(false) as HTMLTableRowElement
  for (const cell of row.cells) copy.append(cell.cloneNode(cell.colSpan === 1 && cells?.has(cell) !== false))
  return copy
}

function buildRuler(table: HTMLTableElement, header: HTMLTableRowElement, scope: RulerScope): HTMLTableElement {
  const ruler = table.cloneNode(false) as HTMLTableElement
  ruler.classList.remove('t--frozen', 't--resizable')
  ruler.classList.add('t--measuring')
  ruler.removeAttribute('id')
  ruler.removeAttribute('style')

  for (const section of table.children) {
    if (!(section instanceof HTMLTableSectionElement)) continue
    const copy = section.cloneNode(false) as HTMLTableSectionElement
    for (const row of section.rows) {
      const isHeader = row === header
      if (!isHeader && !isMeasurable(row, header.cells.length, scope.sampleSize)) continue
      if (!isHeader && scope.cells && ![...row.cells].some(cell => scope.cells!.has(cell))) continue
      copy.append(copyRow(row, scope.cells))
    }
    ruler.append(copy)
  }

  // Копія на мить стає частиною сторінки: з тим самим `name` вибраний варіант у ній зняв би
  // вибір зі справжнього.
  for (const field of ruler.querySelectorAll('[name], [id]')) {
    field.removeAttribute('name')
    field.removeAttribute('id')
  }
  // Плашки, сховані за «ще N», теж міряємо: сховала їх стара ширина колонки.
  for (const chip of ruler.querySelectorAll('.t-chips__item--hidden')) chip.classList.remove('t-chips__item--hidden')
  for (const more of ruler.querySelectorAll('.t-chips__more')) more.remove()

  return ruler
}

export const ColumnRuler = {
  /** Рядок шапки, за яким стоять колонки. */
  header(table: HTMLTableElement): HTMLTableRowElement | null {
    return table.tHead?.rows.length === 1 && table.tHead.rows[0].cells.length ? table.tHead.rows[0] : null
  },

  /**
   * Шапка з кількох рядків (групи колонок): ширини бере перший рядок, а там об'єднані
   * комірки. Таку таблицю лишаємо браузеру.
   */
  isGrouped: (table: HTMLTableElement): boolean => (table.tHead?.rows.length ?? 0) > 1,

  /**
   * Комірка цієї таблиці, у якій стався `node`; `null` — не в комірці однієї колонки
   * (розкритий рядок, розпірка, сам рядок).
   */
  cellOf(table: HTMLTableElement, node: Node): HTMLTableCellElement | null {
    let cell = (node instanceof Element ? node : node.parentElement)?.closest<HTMLTableCellElement>('td, th') ?? null
    while (cell && cell.closest('table') !== table) cell = cell.parentElement?.closest<HTMLTableCellElement>('td, th') ?? null
    return cell?.colSpan === 1 ? cell : null
  },

  /** Набір колонок: інший вид таблиці чи нова колонка — інший підпис. */
  signature: (header: HTMLTableRowElement): string => [...header.cells].map(keyOf).join('|'),

  /** Чи намальовано хоч один рядок даних: по скелетону й самій шапці ширин не дізнатись. */
  hasRows: (table: HTMLTableElement, header: HTMLTableRowElement, sampleSize?: number): boolean =>
    [...table.tBodies].some(body => [...body.rows].some(row => isMeasurable(row, header.cells.length, sampleSize))),

  measure(table: HTMLTableElement, header: HTMLTableRowElement, scope: RulerScope = {}): ColumnMeasure[] {
    const ruler = buildRuler(table, header, scope)

    // Поруч із таблицею, щоб діяли ті самі стилі проєкту.
    table.after(ruler)
    try {
      // Вікно, що відкривається, ще збільшується (transform), і заміри з екрана менші за справжні.
      const scale = ruler.getBoundingClientRect().width / parseFloat(getComputedStyle(ruler).width) || 1
      const widthOf = (element: Element): number => element.getBoundingClientRect().width / scale

      const columns = [...ruler.tHead!.rows[0].cells].map((cell, index): ColumnMeasure => {
        const label = cell.firstElementChild
        const style = getComputedStyle(cell)
        return {
          key: keyOf(header.cells[index]),
          kind: kindOf(cell),
          natural: 0,
          header: label
            ? widthOf(label) + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
            : widthOf(cell),
          hasChips: false,
        }
      })
      for (const row of ruler.rows) {
        let index = 0
        for (const cell of row.cells) {
          if (cell.colSpan === 1) {
            columns[index].natural = Math.max(columns[index].natural, widthOf(cell))
            columns[index].hasChips ||= cell.querySelector('.t-chips') !== null
          }
          index += cell.colSpan
        }
      }

      return columns
    } finally {
      ruler.remove()
    }
  },
}
