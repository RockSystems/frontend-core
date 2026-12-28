import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createColumnHelper } from '@tanstack/vue-table'
import { createApp, h, ref } from 'vue'
import MultiSortHeader from '../../src/components/tables/MultiSortHeader.vue'
import TableChips from '../../src/components/tables/TableChips.vue'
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
/** Межа колонки: тягнемо, як мишею. */
async function drag(column: string, by: number): Promise<void> {
  const handle = stand.table().querySelector<HTMLElement>(`:scope > thead th[data-col="${column}"] .t__resize`)!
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
}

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
    stand = await mountTable({ isVirtual, rows: trips(3) })
    const before = stand.widths()
    expect(stand.scroll().scrollHeight).toBeLessThanOrEqual(stand.scroll().clientHeight)

    await stand.expand('t0', 't1', 't2')
    expect(stand.scroll().scrollHeight).toBeGreaterThan(stand.scroll().clientHeight)
    expectSame(stand.widths(), before)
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

  it('наступна порція рядків колонок не рухає', async () => {
    stand = await mountTable({ isVirtual, rows: trips(60) })
    const before = stand.widths()

    stand.state.rows = [...stand.state.rows, ...trips(60, { prefix: 'next', scale: 1_000_000 })]
    await stand.settle()
    stand.scroll().scrollTop = 99_999
    await stand.settle()

    expectSame(stand.widths(), before)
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
    stand.state.columns = other
    await stand.settle()
    expect(stand.widths()).toHaveLength(4)
    stand.state.isFetching = false
    stand.state.rows = trips(12)
    await stand.settle()

    expectSame(stand.widths(), expected)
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

  it('подвійний клік по межі повертає колонку, решта на місці', async () => {
    stand = await mountTable({ widthsKey: 'reset' })
    const before = stand.widths()
    await drag('driver', 80)

    stand.table().querySelector('th[data-col="driver"] .t__resize')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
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
  it('ширша за картку прокручується всередині неї', async () => {
    const card = document.createElement('div')
    card.style.width = '330px'
    document.body.append(card)
    const app = createApp(() => h(UiCard, { title: 'Документи' }, () => h('table', { class: 't', style: 'width: 500px' }, h('tbody', h('tr', h('td', 'x'))))))
    app.mount(card)

    const body = card.querySelector('.ui-card__body')!
    expect(body.scrollWidth).toBe(500)
    expect(body.clientWidth).toBeLessThan(330)
    app.unmount()
    card.remove()
  })
})
