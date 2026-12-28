import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createColumnHelper } from '@tanstack/vue-table'
import { createApp, h, ref } from 'vue'
import MultiSortHeader from '../../src/components/tables/MultiSortHeader.vue'
import TableChips from '../../src/components/tables/TableChips.vue'
import { ColumnRuler } from '../../src/components/tables/columnRuler'
import { columnTitleOf } from '../../src/components/tables/tableText'
import { TableViewState } from '../../src/components/tables/tableView'
import UiCard from '../../src/components/ui/UiCard.vue'
import UiBadge from '../../src/components/ui/UiBadge.vue'
import { COLUMNS, expectSame, mountTable, total, trips, type Stand, type Trip } from './tableStand'

// Правила — docs/tables.md: одна таблиця на всі системи, кожен рядок має тест тут.
// Ширини — справжні, з браузера: у jsdom вони нулі, і саме тому ламались непомітно.

let stand: Stand
beforeEach(() => localStorage.clear())
afterEach(() => stand?.destroy())

const ch = createColumnHelper<Trip>()
const drag = (column: string, by: number) => stand.drag(column, by)

describe.each([['звичайна', false], ['віртуальна', true]])('%s таблиця', (_name, isVirtual) => {
  it('розкриті рядки ширин не міняють — ні самі, ні після зміни періоду', async () => {
    stand = await mountTable({ isVirtual })
    const before = stand.widths()

    await stand.expand('t0', 't1', 't2')
    expectSame(stand.widths(), before)

    stand.state.rows = trips(12, { prefix: 'other' })
    await stand.settle()
    await stand.expand('other0', 'other1')
    stand.state.rows = trips(12, { prefix: 'third' })
    await stand.expand('third0', 'third1')
    stand.state.rows = trips(12)
    await stand.expand('t0', 't1')

    expectSame(stand.widths(), before)
  })

  it('розкритий рядок, через який зʼявилась прокрутка, колонок не рухає', async () => {
    // Остання колонка — праворуч: саме її значення смуга посунула б.
    stand = await mountTable({ isVirtual, rows: trips(3), columns: [COLUMNS[0], COLUMNS[3], COLUMNS[1]] })
    const before = stand.widths()
    const sum = () => {
      const range = document.createRange()
      range.selectNodeContents(stand.table().querySelector('.t__row')!.lastElementChild!)
      return range.getBoundingClientRect().right
    }
    const right = sum()
    // Рядки — до самого краю картки: порожньої смужки праворуч немає.
    expect(stand.table().getBoundingClientRect().right).toBeCloseTo(stand.scroll().getBoundingClientRect().right, 0)
    expect(stand.scroll().scrollHeight).toBeLessThanOrEqual(stand.scroll().clientHeight)

    // Дивимось після кожного намальованого кадру, а не лише в кінці.
    const seen: number[] = []
    stand.state.expanded = { t0: true, t1: true, t2: true }
    for (let i = 0; i < 6; i++) {
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)))
      seen.push(sum())
    }
    for (const position of seen) expect(position).toBeCloseTo(right, 0)

    expect(stand.scroll().scrollHeight).toBeGreaterThan(stand.scroll().clientHeight)
    expect(stand.scroll().offsetWidth - stand.scroll().clientWidth).toBeGreaterThan(5)
    expect(stand.scroll().scrollWidth).toBe(stand.scroll().clientWidth)
    expectSame(stand.widths(), before)
    expect(sum()).toBeCloseTo(right, 0)
  })

  it('смуги зебри тримаються своїх записів при прокрутці й розкритті', async () => {
    stand = await mountTable({ isVirtual, rows: trips(80) })
    const stripes = () => Object.fromEntries([...stand.table().querySelectorAll<HTMLElement>('tr[data-stripe]')]
      .map(row => [row.querySelectorAll('.t__cell')[1].textContent! + row.querySelector('.t__cell')!.textContent, row.dataset.stripe]))
    const before = stripes()

    await stand.expand('t1')
    stand.scroll().scrollTop = 260
    await stand.settle()
    for (const [id, stripe] of Object.entries(stripes())) if (id in before) expect(stripe, id).toBe(before[id])
  })

  it('інший розмір вікна з розкритими рядками: ширини за карткою, прокрутка на місці', async () => {
    stand = await mountTable({ isVirtual, rows: trips(60) })
    const before = stand.widths()
    await stand.expand('t20', 't21', 't22')
    stand.scroll().scrollTop = 700
    await stand.settle()
    const top = stand.scroll().scrollTop

    await stand.setCardWidth(820)
    expect(Math.abs(stand.scroll().scrollTop - top)).toBeLessThan(3)
    expect(total(stand.widths())).toBeLessThan(821)
    expect(total(stand.widths())).toBeGreaterThan(790)

    await stand.setCardWidth(1000)
    expectSame(stand.widths(), before)
    expect(Math.abs(stand.scroll().scrollTop - top)).toBeLessThan(3)
  })

  it('ширші суми іншого періоду не ріжуться, а вужчі колонок не звужують', async () => {
    stand = await mountTable({ isVirtual })
    const narrow = stand.widths()

    // Рядки ті самі, лише суми довші: перший рядок вибірки не змінився.
    stand.state.rows = trips(12, { scale: 1_000_000 })
    await stand.settle()
    const wide = stand.widths()
    expect(stand.cutValues()).toEqual([])
    expect(wide[2]).toBeGreaterThan(narrow[2])

    stand.state.rows = trips(12)
    await stand.settle()
    expectSame(stand.widths(), wide)
  })

  it('сортування ширин не міняє: стрілка в заголовку місця не займає', async () => {
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.accessor(row => row.id, { id: 'number', header: 'Дуже довга назва колонки', enableSorting: true }),
      ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
    ]
    stand = await mountTable({ isVirtual, columns })
    const before = stand.widths()

    // Одне сортування — стрілка, два — ще й номер.
    for (const sorting of [[{ id: 'number', desc: true }], [{ id: 'driver', desc: true }, { id: 'number', desc: false }]]) {
      stand.state.sorting = sorting
      stand.state.rows = [...stand.state.rows].reverse()
      await stand.settle()

      expectSame(stand.widths(), before)
      expect(stand.cutValues()).toEqual([])
    }
  })

  it('сховали колонку чи змінили вид, змінили період, повернули: суми цілі', async () => {
    stand = await mountTable({ isVirtual, rows: trips(60) })
    stand.state.columns = COLUMNS.filter((_, index) => index !== 2)
    await stand.settle()
    stand.state.rows = trips(60, { prefix: 'x', scale: 1_000_000 })
    await stand.settle()
    stand.state.columns = COLUMNS
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('більші суми влізли в широку картку, а картка звузилась: нічого не ріжеться', async () => {
    const values = COLUMNS.filter((_, index) => index !== 3)
    stand = await mountTable({ isVirtual, width: 1100, columns: values })
    const wide = stand.widths()
    stand.state.rows = trips(12, { prefix: 'x', scale: 1e10 })
    await stand.settle()
    expectSame(stand.widths(), wide)

    await stand.setCardWidth(590)
    expect(stand.cutValues()).toEqual([])
    const narrow = stand.widths()
    stand.destroy()

    stand = await mountTable({ isVirtual, width: 590, columns: values, rows: trips(12, { prefix: 'x', scale: 1e10 }) })
    expect(Math.abs(narrow[2] - stand.widths()[2])).toBeLessThan(1)
  })

  it('пошук лишив один рядок, показали колонку, пошук прибрали: значення цілі', async () => {
    const rows = trips(12).map((row, index) => (index ? { ...row, status: 'Чекає на підтвердження' } : row))
    stand = await mountTable({ isVirtual, rows, columns: COLUMNS.filter((_, index) => index !== 2) })
    stand.state.rows = rows.slice(0, 1)
    await stand.settle()
    stand.state.columns = COLUMNS
    await stand.settle()
    stand.state.rows = rows
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('короткий список: доданий унизу рядок теж міряємо', async () => {
    stand = await mountTable({ isVirtual, rows: trips(3) })
    stand.state.rows = [...stand.state.rows, { ...trips(1, { prefix: 'new' })[0], sum: '1 000 000 000 000,00 ₴' }]
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('перше відкриття під час фонового запиту: далі колонки лише ширшають', async () => {
    stand = await mountTable({ isVirtual, isFetching: true, rows: trips(12, { scale: 1000 }) })
    const before = stand.widths()
    stand.state.isFetching = false
    stand.state.rows = trips(12, { prefix: 'other' })
    await stand.settle()

    expectSame(stand.widths(), before)
  })

  it('шрифт, що довантажився посеред роботи, колонок не звужує', async () => {
    stand = await mountTable({ isVirtual, rows: trips(12, { scale: 1000 }) })
    const before = stand.widths()

    let loaded = () => {}
    const fonts = { status: 'loading', ready: new Promise<void>((resolve) => { loaded = resolve }) }
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
    try {
      stand.state.rows = trips(12, { prefix: 'other' })
      await stand.settle()
      fonts.status = 'loaded'
      loaded()
      await stand.settle()
    } finally {
      delete (document as { fonts?: unknown }).fonts
    }

    expectSame(stand.widths(), before)
  })

  it('таблицю ховали й показали: місце під прокрутку не губиться', async () => {
    stand = await mountTable({ isVirtual, rows: trips(60) })
    stand.state.isShown = false
    await stand.settle()
    stand.state.isShown = true
    await stand.settle()
    stand.state.rows = trips(3)
    await stand.settle()
    const before = stand.widths()
    expect(parseFloat(stand.table().style.getPropertyValue('--t-tail'))).toBeGreaterThan(5)

    await stand.expand('t0', 't1', 't2')
    expectSame(stand.widths(), before)
  })

  it('підсумок, що прийшов у сховану таблицю, після показу цілий', async () => {
    stand = await mountTable({ isVirtual })
    stand.state.isShown = false
    await stand.settle()
    stand.state.total = '9 999 999 999 999 284 000,00 ₴'
    await stand.settle()
    stand.state.isShown = true
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('порція, зібрана з нових обʼєктів, — ті самі дані', async () => {
    stand = await mountTable({ isVirtual, rows: trips(60) })
    const before = stand.widths()

    stand.state.rows = [...stand.state.rows, ...trips(60, { prefix: 'next' })].map(row => ({ ...row }))
    await stand.settle()

    expectSame(stand.widths(), before)
  })

  it('підсумки, що прийшли пізніше за рядки, не ріжуться', async () => {
    stand = await mountTable({ isVirtual })
    stand.state.total = '—'
    await stand.settle()
    const before = stand.widths()

    stand.state.total = '9 999 999 999 999 284 000,00 ₴'
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
    expectSame(stand.widths().toSpliced(2, 1).toSpliced(3, 1), before.toSpliced(2, 1).toSpliced(3, 1))
  })

  it('інший заголовок тієї самої колонки цілий', async () => {
    stand = await mountTable({ isVirtual })
    stand.state.columns = COLUMNS.map((column, index) => (index === 2 ? { ...column, header: 'Яка посада у відпустку' } : column))
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('відкрита в прихованій вкладці — після показу як звичайна', async () => {
    stand = await mountTable({ isVirtual })
    const before = stand.widths()
    stand.destroy()

    stand = await mountTable({ isVirtual, isShown: false })
    stand.state.isShown = true
    await stand.settle()

    expectSame(stand.widths(), before)
  })

  it('після помилки запиту й «Повторити» колонки ті самі', async () => {
    stand = await mountTable({ isVirtual })
    const before = stand.widths()

    stand.state.isError = true
    await stand.settle()
    stand.state.isError = false
    await stand.settle()

    expectSame(stand.widths(), before)
    expect(getComputedStyle(stand.table()).tableLayout).toBe('fixed')
  })

  it('нова колонка стає на місце, решта значень цілі', async () => {
    stand = await mountTable({ isVirtual, columns: COLUMNS.filter((_, index) => index !== 2) })

    stand.state.columns = COLUMNS
    await stand.settle()
    const added = stand.widths()
    expect(stand.cutValues()).toEqual([])
    expect(Math.abs(total(added) - total(stand.widths()))).toBeLessThan(1)
    stand.destroy()

    stand = await mountTable({ isVirtual })
    expectSame(added, stand.widths())
  })

  it('скелетон не задає ширин: міряємо, щойно прийшли рядки', async () => {
    stand = await mountTable({ isVirtual })
    const before = stand.widths()
    stand.destroy()

    stand = await mountTable({ isVirtual, isLoading: true })
    stand.state.isLoading = false
    await stand.settle()

    expectSame(stand.widths(), before)
  })
})

describe('віртуальна таблиця', () => {
  it('інша вкладка з іншими колонками: ширини за своїми рядками, а не за старими', async () => {
    const other = COLUMNS.filter((_, index) => index !== 2)
    stand = await mountTable({ isVirtual: true, columns: other })
    const expected = stand.widths()
    stand.destroy()

    stand = await mountTable({ isVirtual: true, rows: trips(12, { prefix: 'wide' }).map(row => ({ ...row, driver: row.driver.repeat(3) })) })
    stand.state.isFetching = true
    stand.state.sorting = [{ id: 'sum', desc: true }]
    stand.state.columns = other
    await stand.settle()
    expect(stand.widths()).toHaveLength(4)
    stand.state.isFetching = false
    stand.state.rows = trips(12)
    await stand.settle()

    expectSame(stand.widths(), expected)
  })

  it('повернулись на знайому вкладку: чужі рядки, поки йде відповідь, її колонок не розширюють', async () => {
    const queue = COLUMNS.filter((_, index) => index !== 2)
    stand = await mountTable({ isVirtual: true, columns: queue })
    const own = stand.widths()
    const go = async (columns: typeof COLUMNS, rows: Trip[], desc: boolean) => {
      stand.state.isFetching = true
      stand.state.sorting = [{ id: 'sum', desc }]
      stand.state.columns = columns
      await stand.settle()
      stand.state.rows = rows
      stand.state.isFetching = false
      await stand.settle()
    }
    await go(COLUMNS, trips(12, { prefix: 'h', scale: 1e12 }), true)
    await go(queue, trips(12), false)

    expectSame(stand.widths(), own)
  })

  it('пішли з вкладки, не дочекавшись, і повернулись пізніше: ширини за її рядками', async () => {
    const tab = COLUMNS.filter((_, index) => index !== 2)
    stand = await mountTable({ isVirtual: true, columns: tab })
    const own = stand.widths()
    stand.destroy()

    stand = await mountTable({ isVirtual: true, rows: trips(12, { prefix: 'h', scale: 1e12 }) })
    const load = async (columns: typeof COLUMNS, rows: Trip[] | null) => {
      stand.state.isFetching = true
      stand.state.sorting = [{ id: 'sum', desc: columns === tab }]
      stand.state.columns = columns
      await stand.settle()
      if (rows) stand.state.rows = rows
      if (rows) stand.state.isFetching = false
      await stand.settle()
    }
    await load(tab, null)
    await load(COLUMNS, trips(12, { prefix: 'i', scale: 1e12 }))
    await load(COLUMNS, trips(12, { prefix: 'j', scale: 1e12 }))
    await load(tab, trips(12))

    expectSame(stand.widths(), own)
  })

  it('нова вкладка, коли в старій прокрутили вниз: ширини за своїми рядками', async () => {
    const queue = COLUMNS.filter((_, index) => index !== 2)
    stand = await mountTable({ isVirtual: true, columns: queue, rows: trips(200) })
    const own = stand.widths()
    stand.destroy()

    stand = await mountTable({ isVirtual: true, rows: trips(200, { prefix: 'h', scale: 1e12 }) })
    stand.scroll().scrollTop = 4000
    await stand.settle()
    stand.state.isFetching = true
    stand.state.sorting = [{ id: 'sum', desc: true }]
    stand.state.columns = queue
    await stand.settle()
    stand.state.rows = trips(200)
    stand.state.isFetching = false
    await stand.settle()

    expectSame(stand.widths(), own)
  })

  it('колонку показали під час фонового перечитування: суми цілі одразу', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(60) })
    stand.state.columns = COLUMNS.filter((_, index) => index !== 2)
    await stand.settle()
    stand.state.rows = trips(60, { prefix: 'x', scale: 1e9 })
    await stand.settle()
    stand.state.isFetching = true
    await stand.settle()
    stand.state.columns = COLUMNS
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('колонку показали під час фонового запиту, відповідь та сама: далі колонки лише ширшають', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(12, { scale: 1000 }), columns: COLUMNS.filter((_, index) => index !== 1) })
    stand.state.isFetching = true
    await stand.settle()
    stand.state.columns = COLUMNS
    await stand.settle()
    const before = stand.widths()
    stand.state.isFetching = false
    await stand.settle()
    stand.state.rows = trips(12, { prefix: 'cached' })
    await stand.settle()

    expectSame(stand.widths(), before)
  })

  it('наступна порція рядків колонок не рухає', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(60) })
    const before = stand.widths()

    stand.state.rows = [...stand.state.rows, ...trips(60, { prefix: 'next', scale: 1_000_000 })]
    await stand.settle()
    stand.scroll().scrollTop = 99_999
    await stand.settle()

    expectSame(stand.widths(), before)
  })

  it('поки йшов запит, прокрутили старі рядки: нові — з початку, цілі, без зайвих рядків', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(200) })
    stand.state.sorting = [{ id: 'sum', desc: true }]
    stand.state.isFetching = true
    await stand.settle()
    stand.scroll().scrollTop = 4000
    await stand.settle()
    stand.state.rows = trips(200, { prefix: 'big', scale: 1_000_000 })
    stand.state.isFetching = false
    await stand.settle()

    expect(stand.scroll().scrollTop).toBe(0)
    expect(stand.cutValues()).toEqual([])
    expect(stand.drawn()).toBeLessThan(35)
  })

  it('відповідь — ті самі рядки: правка потім не кидає нагору й не малює зайвого', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(200) })
    stand.state.sorting = [{ id: 'sum', desc: true }]
    stand.state.isFetching = true
    await stand.settle()
    stand.state.isFetching = false
    await stand.settle()
    stand.scroll().scrollTop = 4000
    await stand.settle()
    const top = stand.scroll().scrollTop
    stand.state.rows = stand.state.rows.map((row, index) => (index === 3 ? { ...row, status: 'Скасовано' } : row))
    await stand.settle()

    expect(stand.scroll().scrollTop).toBe(top)
    expect(stand.drawn()).toBeLessThan(35)
  })

  it('перші рядки змінились, поки були внизу: нагорі вони цілі', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(200) })
    stand.scroll().scrollTop = 4000
    await stand.settle()
    stand.state.rows = trips(200, { scale: 1_000_000 })
    await stand.settle()
    stand.scroll().scrollTop = 0
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
    expect(stand.drawn()).toBeLessThan(35)
  })

  it('колонку показали, коли були внизу: нагорі значення цілі', async () => {
    const rows = trips(200).map((row, index) => (index < 30 ? { ...row, sum: '1 000 000 000 000,00 ₴' } : row))
    stand = await mountTable({ isVirtual: true, rows, columns: COLUMNS.filter((_, index) => index !== 1) })
    stand.scroll().scrollTop = 4000
    await stand.settle()
    stand.state.columns = COLUMNS
    await stand.settle()
    stand.scroll().scrollTop = 0
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('інша вибірка з кешу, коли прокрутили вниз: ширини за її першими рядками', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(200) })
    stand.scroll().scrollTop = 4000
    await stand.settle()

    stand.state.sorting = [{ id: 'sum', desc: true }]
    stand.state.rows = trips(200, { prefix: 'big', scale: 1_000_000 })
    await stand.settle()

    expect(stand.scroll().scrollTop).toBe(0)
    expect(stand.cutValues()).toEqual([])
  })

  it('правка рядка, коли прокрутили вниз, колонок не рухає', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(100).map((row, index) => (index > 60 ? { ...row, sum: '1 000 000 000 000,00 ₴' } : row)) })
    const before = stand.widths()
    stand.scroll().scrollTop = 2600
    await stand.settle()

    stand.state.rows = stand.state.rows.map((row, index) => (index === 3 ? { ...row, status: 'Скасовано' } : row))
    await stand.settle()

    expectSame(stand.widths(), before)
  })

  it('після заміру малює лише видимі рядки з невеликим запасом', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(200) })
    expect(stand.drawn()).toBeLessThan(35)
  })

  it('шапка з груп колонок: ширини за браузером, запас рядків лишається', async () => {
    stand = await mountTable({ isVirtual: true, rows: trips(200), columns: [{ id: 'group', header: 'Рейс', columns: COLUMNS }] })
    expect(getComputedStyle(stand.table()).tableLayout).toBe('auto')
    expect(stand.drawn()).toBeGreaterThan(45)
  })
})

describe('ширини, підтягнуті руками', () => {
  it('рухають лише свою колонку, і після зміни періоду чи F5 усе як було', async () => {
    stand = await mountTable({ widthsKey: 'manual' })
    const before = stand.widths()

    await drag('driver', -60)
    const dragged = stand.widths()
    expect(dragged[1]).toBe(Math.round(before[1] - 60))
    expectSame(dragged.toSpliced(1, 1), before.toSpliced(1, 1))

    stand.state.rows = trips(12, { prefix: 'other' })
    await stand.settle()
    expectSame(stand.widths(), dragged)
    stand.destroy()

    stand = await mountTable({ widthsKey: 'manual' })
    expectSame(stand.widths(), dragged)
  })

  it.each([[6, 'без смуги прокрутки'], [60, 'зі смугою']])('межа останньої колонки йде рівно за мишею: %i рядків, %s', async (count) => {
    stand = await mountTable({ widthsKey: `last-${count}`, rows: trips(count) })
    const real = () => stand.table().tHead!.rows[0].cells[4].getBoundingClientRect().width
    let expected = real()
    for (const by of [-200, -5, -5, 30]) {
      await drag('route', by)
      expected += by
      expect(Math.abs(real() - expected)).toBeLessThan(2)
    }
  })

  it('межа колонки, якій ширини ще не дали, нічого не зберігає', async () => {
    stand = await mountTable({ widthsKey: 'unborn' })
    stand.state.isLoading = true
    stand.state.columns = [...COLUMNS, ch.display({ id: 'late', header: 'Нова', cell: () => '' })]
    await stand.settle()
    await drag('late', 40)

    expect(localStorage.getItem('frontend-core:column-widths:unborn')).toBeNull()
  })

  it('подвійний клік по межі повертає колонку, решта на місці', async () => {
    stand = await mountTable({ widthsKey: 'reset' })
    const before = stand.widths()
    await drag('driver', 80)

    stand.table().querySelector('th[data-col="driver"] .t__resize')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await stand.settle()

    expectSame(stand.widths(), before)
  })
})

describe('кнопка «скинути ширину»', () => {
  it.each([[0, 0], [-20, 20], [-200, 200]])('не накриває межу останньої колонки: звузили на %i', async (by, blank) => {
    stand = await mountTable({ widthsKey: `cap-edge${by}` })
    await drag('driver', 20)
    // Колонку «Водій» розширили на 20 — остання має віддати стільки ж, щоб таблиця стала рівно в картку.
    await drag('route', by - 20)
    expect(Math.abs(stand.scroll().clientWidth - stand.table().offsetWidth - blank)).toBeLessThan(3)

    const cap = document.querySelector<HTMLElement>('.ui-table-card__cap')!
    // Так плашка поводиться, коли курсор над шапкою.
    cap.style.pointerEvents = 'auto'
    const head = stand.table().tHead!.getBoundingClientRect()
    const at = (x: number) => document.elementFromPoint(x, head.top + 12)
    expect(at(head.right - 3)?.className).toBe('t__resize')
    expect(cap.getBoundingClientRect().right).toBeLessThanOrEqual(stand.scroll().getBoundingClientRect().right - 8)
  })

  it('повертає всі колонки, і внизу списку теж', async () => {
    const rows = trips(200).map((row, index) => (index > 100 ? { ...row, sum: '1 000 000 000 000,00 ₴' } : row))
    stand = await mountTable({ isVirtual: true, rows, widthsKey: 'cap' })
    const before = stand.widths()
    await drag('driver', 60)
    await drag('status', -20)
    stand.scroll().scrollTop = 4000
    await stand.settle()

    document.querySelector<HTMLElement>('.ui-table-card__cap')!.click()
    await stand.settle()

    expectSame(stand.widths(), before)
  })
})

describe('ширини з акаунта', () => {
  it('прийшли після заміру — лягають на свої колонки', async () => {
    const account = ref<Record<string, number> | null>(null)
    stand = await mountTable({ widthsKey: 'account', config: { columnWidths: { get: () => account.value, set: () => {} } } })
    const before = stand.widths()

    account.value = { status: 150 }
    await stand.settle()

    expectSame(stand.widths(), before.map((width, index) => (index === 3 ? 150 : width)))
  })
})

describe('вид таблиці', () => {
  it('туди й назад — ті самі колонки', async () => {
    const columns = [
      ch.accessor('driver', { header: 'Водій', meta: { sub: { id: 'phone', header: 'Телефон', isSortable: false, cell: () => '+380 67 123 45 67' } } }),
      ch.accessor('sum', { header: 'Сума', meta: { align: 'right' } }),
      ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
    ]
    stand = await mountTable({ columns, isVirtual: true })
    const wide = stand.widths()
    expect(wide).toHaveLength(5)

    TableViewState.set('stacked')
    await stand.settle()
    expect(stand.widths()).toHaveLength(4)
    expect(stand.cutValues()).toEqual([])

    TableViewState.set('wide')
    await stand.settle()
    expectSame(stand.widths(), wide)
  })
})

describe('колонки на частку пікселя ширші за картку', () => {
  it.each(['Поточне авто', 'Поточне авто водія', 'Авто', 'Поточний причіп'])('останній заголовок цілий, прокрутки вбік немає: %s', async (last) => {
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.accessor('sum', { header: 'Сума' }),
      ch.accessor(() => '', { id: 'car', header: last }),
    ]
    stand = await mountTable({ columns, width: 300, isVirtual: true })
    const need = total(ColumnRuler.measure(stand.table(), ColumnRuler.header(stand.table())!).map(column => column.natural))
    const bar = stand.scroll().offsetWidth - stand.scroll().clientWidth || 10
    // Рамка картки — по пікселю з боків.
    await stand.setCardWidth(Math.floor(need) + bar + 2)

    const cell = stand.table().tHead!.rows[0].cells[3]
    const label = cell.firstElementChild!.getBoundingClientRect()
    const style = getComputedStyle(cell)
    const room = cell.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    expect(room, `${need}`).toBeGreaterThan(label.width - 0.05)
    expect(stand.scroll().scrollWidth).toBe(stand.scroll().clientWidth)
  })
})

describe('замір', () => {
  it('колонка з плашками — за найширшою плашкою, і сховані за «ще N» теж рахуються', async () => {
    const parks = ['Forta', 'Rock Fleet Київ', 'Дуже довга назва автопарку', 'Uklon', 'Bolt', 'Rock', 'Forta 2', 'Forta 3']
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.display({ id: 'parks', header: 'Парки', cell: () => h(TableChips, () => parks.map(name => h(UiBadge, { key: name }, () => name))) }),
      ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
    ]
    stand = await mountTable({ columns })
    const before = stand.widths()
    expect(before[2]).toBeLessThan(320)

    stand.state.rows = trips(12, { prefix: 'other' })
    await stand.settle()
    expectSame(stand.widths(), before)
  })

  it('у вікні, що ще відкривається з масштабом, той самий', async () => {
    stand = await mountTable()
    const before = stand.widths()
    stand.destroy()

    const style = document.createElement('style')
    style.textContent = '.ui-table-card { transform: scale(0.9); }'
    document.head.append(style)
    stand = await mountTable()
    style.remove()
    await stand.settle()

    expectSame(stand.widths(), before)
  })

  it('не чіпає полів у комірках: вибраний варіант лишається вибраним', async () => {
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.display({ id: 'pick', header: 'Вибір', cell: ({ row }) => h('input', { type: 'radio', name: 'pick', class: 'pick', checked: row.index === 3 }) }),
    ]
    stand = await mountTable({ columns })

    expect([...document.querySelectorAll<HTMLInputElement>('.pick')].map(input => input.checked).indexOf(true)).toBe(3)
  })

  it('кнопка рядка, що показує завантаження, колонок не рухає', async () => {
    const isBusy = ref(false)
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
      ch.display({ id: 'actions', header: '', cell: () => h('button', isBusy.value ? 'Зачекайте, йде перерахунок' : 'Ок') }),
    ]
    stand = await mountTable({ columns })
    const before = stand.widths()

    isBusy.value = true
    await stand.settle()
    expectSame(stand.widths(), before)
  })

  it('підписи, що прийшли пізніше в усі комірки колонки з кнопкою, цілі', async () => {
    const label = ref('…')
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.display({ id: 'city', header: 'Місто', cell: () => h('span', [label.value, h('button', '✎')]) }),
      ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
    ]
    stand = await mountTable({ columns })
    label.value = 'Камʼянець-Подільський'
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
  })

  it('вибір у списку-кнопці прямо в комірці колонок не рухає', async () => {
    const choice = ref('Обрати')
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.display({ id: 'position', header: 'Посада', cell: ({ row }) => h('button', { role: 'combobox' }, row.index === 2 ? choice.value : 'Обрати') }),
      ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
    ]
    stand = await mountTable({ columns })
    const before = stand.widths()

    choice.value = 'Інженер компʼютерної техніки'
    await stand.settle()
    expectSame(stand.widths(), before)
  })

  it('кілька сортувань в одній колонці її не розширюють', async () => {
    const parts = [{ id: 'sum', label: 'зібрано' }, { id: 'status', label: 'внесено' }]
    const columns = [
      ch.accessor('driver', { header: 'Водій' }),
      ch.accessor('sum', { header: 'Сума' }),
      ch.accessor('status', { header: 'Статус' }),
      ch.display({ id: 'cash', header: ({ table }) => h(MultiSortHeader, { label: 'Готівка', table, parts }), cell: () => '1' }),
      ch.accessor('route', { header: 'Маршрут', meta: { kind: 'text' } }),
    ]
    stand = await mountTable({ columns })
    const before = stand.widths()

    stand.state.sorting = [{ id: 'sum', desc: true }, { id: 'status', desc: false }]
    stand.state.rows = trips(12).reverse()
    await stand.settle()

    expect(stand.cutValues()).toEqual([])
    expectSame(stand.widths(), before)
  })

  it('не лишає слідів у картці', async () => {
    stand = await mountTable()

    expect(stand.scroll().querySelectorAll('table.under-test')).toHaveLength(1)
    expect(document.querySelectorAll('.t--measuring')).toHaveLength(0)
  })
})

describe('вікно повного тексту', () => {
  it('називає колонку й тоді, коли підсумок ліворуч займає кілька', async () => {
    const columns = [
      { ...COLUMNS[0], footer: 'Усього: 128' } as typeof COLUMNS[0],
      ch.accessor('status', { header: 'Статус' }),
      ch.accessor('sum', { header: 'Сума', footer: '1' }),
    ]
    stand = await mountTable({ columns })
    const cells = [...stand.table().querySelectorAll('tfoot td')]
    expect(cells).toHaveLength(3)

    expect(columnTitleOf(cells[2])).toBe('Сума')
  })
})

describe('вкладена таблиця в розкритому рядку', () => {
  it('живе за своїми правилами: переносить текст, меж колонок не показує', async () => {
    stand = await mountTable({ widthsKey: 'nested' })
    await stand.expand('t0')

    const cell = stand.table().querySelector<HTMLElement>('.nested')!
    expect(getComputedStyle(cell).whiteSpace).toBe('normal')
    expect(getComputedStyle(cell).overflow).toBe('visible')
  })
})

describe('таблиця просто в картці', () => {
  it.each([[false, 'visible'], [true, 'auto']])('ширша за картку (%s) — прокрутка всередині %s, інакше шапка липне до сторінки', async (isWide, overflow) => {
    const card = document.createElement('div')
    card.style.width = '330px'
    document.body.append(card)
    const app = createApp(() => h(UiCard, { title: 'Документи' }, () =>
      h('table', { class: ['t', { 't--wide': isWide }], style: `width: ${isWide ? 500 : 200}px` }, h('tbody', h('tr', h('td', 'x'))))))
    app.mount(card)

    const body = card.querySelector('.ui-card__body')!
    expect(getComputedStyle(body).overflowX).toBe(overflow)
    app.unmount()
    card.remove()
  })

  it('позначку ставить сама таблиця, коли не влазить', async () => {
    stand = await mountTable()
    expect(stand.table().classList.contains('t--wide')).toBe(false)
    await stand.setCardWidth(400)
    expect(stand.table().classList.contains('t--wide')).toBe(true)
  })
})
