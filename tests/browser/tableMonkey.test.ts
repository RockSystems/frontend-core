import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { COLUMNS, expectSame, mountTable, total, trips, type Stand } from './tableStand'

let stand: Stand
beforeEach(() => localStorage.clear())
afterEach(() => stand.destroy())

// Випадкові дії в будь-якому порядку: правила мають триматись завжди, а не лише у відомих випадках.
describe('обезʼянка', () => {
  /** Псевдовипадкові числа із зерном: впало — той самий порядок дій повторюється. */
  function random(seed: number) {
    let state = seed
    return () => {
      state = (state + 0x6D2B79F5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
    }
  }

  /** Набори колонок: сховали одну, без текстової, усі. */
  const SETS = [COLUMNS, COLUMNS.filter((_, index) => index !== 1), COLUMNS.filter((_, index) => index !== 3)]

  // Багато коротких прогонів, а не кілька довгих: після кількох великих сум колонки вже
  // найширші, і далі ламатись нема чому.
  it.each(Array.from({ length: 24 }, (_, index) => [index + 1, index % 2 === 1] as const))('зерно %i', async (seed, isVirtual) => {
    const next = random(seed * 7919)
    const pick = <T>(items: T[]): T => items[Math.floor(next() * items.length)]
    const period = () => trips(pick([5, 12, 40, 90]), { prefix: pick(['a', 'b', 't']), scale: pick([1, 1, 1e5, 1e8, 1e12]) })
    let width = pick([700, 1000, 1140])
    stand = await mountTable({ isVirtual, rows: trips(pick([12, 90])), columns: pick(SETS), width })
    stand.state.total = '—'
    await stand.settle()
    /** Найширше, що вже було, — за набором колонок. */
    const reached = new Map<number, number>()

    const actions: Record<string, () => unknown> = {
      expand: () => stand.expand(...stand.state.rows.filter(() => next() < 0.1).map(row => row.id)),
      period: () => { stand.state.rows = period() },
      refresh: () => { stand.state.rows = stand.state.rows.map(row => ({ ...row })) },
      edit: () => { stand.state.rows = stand.state.rows.map((row, index) => (index === 1 ? { ...row, status: pick(['Скасовано', 'Чекає на підтвердження']) } : row)) },
      more: () => { stand.state.rows = [...stand.state.rows, ...trips(20, { prefix: `m${stand.state.rows.length}-` })] },
      sort: () => {
        stand.state.sorting = pick([[], [{ id: 'sum', desc: true }], [{ id: 'status', desc: false }]])
        stand.state.rows = [...stand.state.rows].reverse()
      },
      columns: () => { stand.state.columns = pick(SETS) },
      total: () => { stand.state.total = pick(['—', '1 284 000,00 ₴', '987 654 321 284 000 000,00 ₴']) },
      // Інша вкладка: колонки вже нові, відповідь ще йде, а людина тим часом гортає.
      tab: async () => {
        stand.state.isFetching = true
        stand.state.sorting = [{ id: pick(['sum', 'status', 'driver']), desc: next() < 0.5 }]
        stand.state.columns = pick(SETS)
        await stand.settle()
        stand.scroll().scrollTop = next() * 2000
        await stand.settle()
        stand.state.rows = period()
        stand.state.isFetching = false
      },
      resize: () => stand.setCardWidth(width = pick([480, 700, 1000, 1140])),
      scroll: () => { stand.scroll().scrollTop = next() * 2000 },
      top: () => { stand.scroll().scrollTop = 0 },
      fail: async () => { stand.state.isError = true; await stand.settle(); stand.state.isError = false },
      hide: async () => { stand.state.isShown = false; await stand.settle(); stand.state.isShown = true },
      empty: async () => { const rows = stand.state.rows; stand.state.rows = []; await stand.settle(); stand.state.rows = rows },
    }

    const log: string[] = []
    for (let step = 0; step < 14; step++) {
      const name = pick(Object.keys(actions))
      log.push(name)
      const before = stand.widths()
      const cardBefore = width
      const columnsBefore = stand.state.columns
      await actions[name]()
      await stand.settle()
      const after = stand.widths()
      const set = SETS.indexOf(stand.state.columns)
      const story = `${log.slice(-8).join(' → ')}, картка ${width}: ${before} → ${after}`

      expect(getComputedStyle(stand.table()).tableLayout, story).toBe('fixed')
      expect(total(after), story).toBeLessThan(2000)
      // Таблиця, що влазить, — рівно в картку: ні порожнечі, ні прокрутки вбік.
      if (total(after) < stand.scroll().clientWidth + 1) {
        expect(stand.scroll().scrollWidth, story).toBe(stand.scroll().clientWidth)
        expect(stand.table().getBoundingClientRect().width, story).toBeGreaterThan(stand.scroll().clientWidth - 1)
      }
      // Нагорі, де рядки заміряно, не ріжеться жодне значення; зайвих рядків ніхто не малює.
      if (stand.scroll().scrollTop === 0) expect(stand.cutValues(), story).toEqual([])
      if (isVirtual) expect(stand.drawn(), story).toBeLessThan(45)
      // Рухати колонки можуть лише інші дані, інший набір колонок чи інша ширина картки.
      const isSameTable = columnsBefore === stand.state.columns && cardBefore === width
      if (isSameTable && ['expand', 'scroll', 'top', 'fail', 'hide', 'resize', 'columns'].includes(name) && name !== 'top') expectSame(after, before)
      // Значення лише ширшають (без текстової колонки вони ще й ділять вільне місце картки).
      if (set !== 2 && name !== 'tab') {
        const values = total(after.slice(1, -1))
        expect(values, story).toBeGreaterThan((reached.get(set) ?? 0) - 1)
        reached.set(set, values)
      } else if (name === 'tab') reached.delete(set)
    }
  })
})
