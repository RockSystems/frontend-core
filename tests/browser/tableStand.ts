// Стенд таблиці для браузерних тестів: справжні компоненти й стилі ядра, а дані, вид,
// ширину картки й розкриття тест міняє сам — як людина на сторінці.

import {
  createColumnHelper, getCoreRowModel, getExpandedRowModel, useVueTable,
  type ColumnDef, type ExpandedState, type SortingState,
} from '@tanstack/vue-table'
import { expect } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive, shallowRef, useTemplateRef, type App } from 'vue'
import TableBodyRow from '../../src/components/tables/TableBodyRow.vue'
import TableExpandRow from '../../src/components/tables/TableExpandRow.vue'
import TableFooterRow from '../../src/components/tables/TableFooterRow.vue'
import TableHeaderRow from '../../src/components/tables/TableHeaderRow.vue'
import TableSkeletonRows from '../../src/components/tables/TableSkeletonRows.vue'
import TableVirtualPad from '../../src/components/tables/TableVirtualPad.vue'
import UiTableCard from '../../src/components/ui/UiTableCard.vue'
import { useTableWidths } from '../../src/composables/useTableWidths'
import { useVirtualTable } from '../../src/composables/useVirtualTable'
import { SharedConfig } from '../../src/config'
import '../../src/styles/table.scss'

export interface Trip {
  id: string
  driver: string
  sum: string
  status: string
  route: string
}

const NAMES = ['Іваненко Петро', 'Коваленко Олександр Михайлович', 'Бондар Іван', 'Шевченко Анастасія']

/** Рядки «місяця»: id ті самі в кожному, а суми залежать від `scale` — як звіт по тих самих зчепках. */
export function trips(count: number, options: { scale?: number, prefix?: string } = {}): Trip[] {
  const { scale = 1, prefix = 't' } = options
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}${index}`,
    driver: NAMES[index % NAMES.length],
    sum: `${((index % 7 + 1) * 1234.5 * scale).toFixed(2)} ₴`,
    status: index % 3 ? 'В дорозі' : 'Завершено',
    route: 'Київ - Варшава - Берлін - Прага - Краків - Львів - Київ',
  }))
}

const ch = createColumnHelper<Trip>()
export const COLUMNS: ColumnDef<Trip, any>[] = [
  ch.accessor('driver', { header: 'Водій', footer: 'Відряджень: 128 · показано 100' }),
  ch.accessor('sum', { header: 'Сума', meta: { align: 'right' }, footer: ({ table }) => (table.options.meta as { total: string }).total }),
  ch.accessor('status', { header: 'Статус', enableSorting: true }),
  ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
]

/** Рейси всередині розкритого рядка: вкладена таблиця з колонками у відсотках, як у звіті. */
const Details = defineComponent(() => () => h('div', { class: 'details' }, [
  h('table', { class: 't details__table', style: 'table-layout: fixed; width: calc(100% - 68px)' }, [
    h('colgroup', [9, 23, 17, 14, 11, 11].map(percent => h('col', { style: `width: ${percent}%` })).concat(h('col'))),
    h('tbody', Array.from({ length: 4 }, () => h('tr', { class: 't__row' }, Array.from({ length: 7 }, () =>
      h('td', { class: 't__td' }, h('div', { class: 't__cell nested' }, 'Довга назва міста завантаження й розвантаження')))))),
  ]),
]))

export interface Stand {
  state: {
    rows: Trip[]
    columns: ColumnDef<Trip, any>[]
    sorting: SortingState
    expanded: ExpandedState
    isLoading: boolean
    isShown: boolean
    isError: boolean
    /** Запит віртуальної таблиці ще йде, на екрані старі рядки. */
    isFetching: boolean
    /** Підсумок під сумою: окремий запит, приходить пізніше за рядки. */
    total: string
  }
  card: HTMLElement
  /** Дати таблиці все домалювати: оновлення Vue, спостерігачі розмірів, відкладений перерахунок. */
  settle(): Promise<void>
  table(): HTMLTableElement
  scroll(): HTMLElement
  /** Ширини колонок на екрані, округлені до десятих; остання — без місця під смугу прокрутки. */
  widths(): number[]
  /** Скільки рядків намальовано. */
  drawn(): number
  /** Комірки даних, чий вміст не влазить у колонку (текстові колонки ріжуться за правилом). */
  cutValues(): string[]
  /** Потягнути межу колонки, як мишею. */
  drag(column: string, by: number): Promise<void>
  setCardWidth(px: number): Promise<void>
  expand(...ids: string[]): Promise<void>
  destroy(): void
}

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))

export async function mountTable(options: {
  rows?: Trip[]
  columns?: ColumnDef<Trip, any>[]
  width?: number
  isVirtual?: boolean
  widthsKey?: string
  config?: object
  isLoading?: boolean
  isShown?: boolean
  isFetching?: boolean
  canExpand?: boolean
} = {}): Promise<Stand> {
  SharedConfig.configure({ labels: {}, ...options.config } as never)
  const canExpand = options.canExpand ?? true
  const state = reactive({
    rows: shallowRef(options.rows ?? trips(12)),
    columns: shallowRef(options.columns ?? COLUMNS),
    sorting: [] as SortingState,
    expanded: {} as ExpandedState,
    isLoading: options.isLoading ?? false,
    isShown: options.isShown ?? true,
    isError: false,
    isFetching: options.isFetching ?? false,
    total: '1 284 000,00 ₴',
  }) as Stand['state']

  const TableUnderTest = defineComponent(() => {
    const tableEl = useTemplateRef<HTMLTableElement>('tableEl')
    const table = useVueTable<Trip>({
      get data() { return state.rows },
      get columns() { return state.columns },
      state: {
        get sorting() { return state.sorting },
        get expanded() { return state.expanded },
      },
      get meta() { return { total: state.total } },
      getRowId: row => row.id,
      getRowCanExpand: () => canExpand,
      manualSorting: true,
      getCoreRowModel: getCoreRowModel(),
      getExpandedRowModel: getExpandedRowModel(),
      onSortingChange: (updater) => { state.sorting = typeof updater === 'function' ? updater(state.sorting) : updater },
    })
    const rows = () => table.getRowModel().rows
    const virtual = options.isVirtual
      ? useVirtualTable({
          table: tableEl,
          rows,
          list: { data: { get isLoading() { return state.isFetching }, get isRefreshing() { return state.isFetching }, loadMore() {}, setShown() {} }, get params() { return state.sorting } },
          estimateSize: 36,
          widthsKey: options.widthsKey,
        })
      : null
    if (!virtual) useTableWidths({ table: tableEl, rows, widthsKey: options.widthsKey })

    const bodyRow = (row: ReturnType<typeof rows>[number]) => [
      h(TableBodyRow as never, { row }),
      h(TableExpandRow as never, { row }, { default: () => h(Details) }),
    ]
    const body = () => {
      if (state.isLoading) {
        return h('tbody', h(TableSkeletonRows as never, { columns: table.getVisibleLeafColumns(), rowsCount: 5, hasLeadingCell: canExpand }))
      }
      if (!virtual) return h('tbody', rows().flatMap(bodyRow))
      const colspan = table.getVisibleLeafColumns().length + 1
      return [
        h('tbody', { key: 'top' }, h(TableVirtualPad, { height: virtual.padTop.value, colspan })),
        ...virtual.items.value.map(item => h('tbody', { key: item.key as string, ref: virtual.measure as never, 'data-index': item.index }, bodyRow(rows()[item.index]))),
        h('tbody', { key: 'bottom' }, h(TableVirtualPad, { height: virtual.padBottom.value, colspan })),
      ]
    }

    return () => h(UiTableCard, { isEmpty: !state.isLoading && !state.rows.length, isError: state.isError, emptyText: '-', errorText: '-' }, () =>
      h('table', { ref: 'tableEl', class: 't under-test' }, [
        h('thead', table.getHeaderGroups().map(headerGroup => h(TableHeaderRow as never, { headerGroup, hasLeadingCell: canExpand, isMultiSort: true }))),
        body(),
        state.isLoading ? null : h('tfoot', table.getFooterGroups().map(footerGroup => h(TableFooterRow as never, { footerGroup, hasLeadingCell: canExpand }))),
      ]))
  })

  const host = document.createElement('div')
  host.style.cssText = `width: ${options.width ?? 1000}px; height: 420px; display: flex; font: 14px Arial, sans-serif;`
  document.body.append(host)
  const app: App = createApp(() => h('div', { style: `flex: 1; min-width: 0; display: ${state.isShown ? 'flex' : 'none'}` }, h(TableUnderTest)))
  app.mount(host)

  const table = () => host.querySelector<HTMLTableElement>('table.under-test')!
  const stand: Stand = {
    state,
    card: host,
    async settle() {
      for (let i = 0; i < 4; i++) {
        await nextTick()
        await frame()
      }
    },
    table,
    scroll: () => table().parentElement!,
    widths: () => {
      const tail = parseFloat(table().style.getPropertyValue('--t-tail')) || 0
      const cells = [...table().tHead!.rows[0].cells]
      return cells.map((cell, index) => Math.round((cell.getBoundingClientRect().width - (index === cells.length - 1 ? tail : 0)) * 10) / 10)
    },
    drawn: () => table().querySelectorAll('tr[data-stripe]').length,
    cutValues: () => [...table().querySelectorAll<HTMLElement>(':scope > tbody > tr:not(.t__row--details) > .t__td:not([data-kind="text"]) > .t__cell, :scope > tfoot .t__td, :scope > thead .t__th')]
      .filter(cell => cell.scrollWidth > cell.clientWidth + 1)
      .map(cell => cell.innerText),
    async drag(column, by) {
      const handle = table().querySelector<HTMLElement>(`:scope > thead th[data-col="${column}"] .t__resize`)!
      handle.setPointerCapture = () => {}
      handle.hasPointerCapture = () => false
      const x = handle.getBoundingClientRect().right
      const fire = (type: string, clientX: number) =>
        handle.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX }))
      fire('pointerdown', x)
      fire('pointermove', x + by / 2)
      fire('pointermove', x + by)
      fire('pointerup', x + by)
      await stand.settle()
    },
    async setCardWidth(px) {
      host.style.width = `${px}px`
      await stand.settle()
    },
    async expand(...ids) {
      state.expanded = Object.fromEntries(ids.map(id => [id, true]))
      await stand.settle()
    },
    destroy() {
      app.unmount()
      host.remove()
    },
  }
  await stand.settle()
  return stand
}

/** Ті самі ширини: десята пікселя — похибка дробових сум, її не видно. */
export function expectSame(widths: number[], expected: number[]): void {
  expect(widths).toHaveLength(expected.length)
  const moved = widths.filter((width, index) => Math.abs(width - expected[index]) > 0.2)
  expect(moved, `${widths} замість ${expected}`).toEqual([])
}
export const total = (widths: number[]) => widths.reduce((sum, width) => sum + width, 0)
