import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { expectSame, mountTable, total, trips, type Stand } from './tableStand'

let stand: Stand
beforeEach(() => localStorage.clear())
afterEach(() => stand.destroy())

// Випадкові дії в будь-якому порядку: правила мають триматись завжди, а не лише у відомих випадках.
describe('обезʼянка', () => {
  /** Псевдовипадкові числа із зерном: впало — той самий порядок дій повторюється. */
  function random(seed: number) {
    let state = seed
    return () => {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
      return state / 2_147_483_648
    }
  }

  it.each([[1, false], [2, true], [3, false], [4, true]])('зерно %i', async (seed, isVirtual) => {
    const next = random(seed)
    const pick = <T>(items: T[]): T => items[Math.floor(next() * items.length)]
    stand = await mountTable({ isVirtual, rows: trips(40) })
    let width = 1000
    let natural = 0

    const actions: Record<string, () => unknown> = {
      expand: () => stand.expand(...stand.state.rows.filter(() => next() < 0.1).map(row => row.id)),
      period: () => { stand.state.rows = trips(pick([5, 12, 40, 80]), { prefix: pick(['a', 'b', 't']), scale: pick([1, 1, 100, 10_000]) }) },
      refresh: () => { stand.state.rows = stand.state.rows.map(row => ({ ...row })) },
      more: () => { stand.state.rows = [...stand.state.rows, ...trips(20, { prefix: `m${stand.state.rows.length}-` })] },
      sort: () => {
        stand.state.sorting = pick([[], [{ id: 'sum', desc: true }], [{ id: 'status', desc: false }]])
        stand.state.rows = [...stand.state.rows].reverse()
      },
      resize: () => stand.setCardWidth(width = pick([700, 900, 1000, 1140])),
      scroll: () => { stand.scroll().scrollTop = next() * 2000 },
      fail: async () => { stand.state.isError = true; await stand.settle(); stand.state.isError = false },
      hide: async () => { stand.state.isShown = false; await stand.settle(); stand.state.isShown = true },
      empty: async () => { const rows = stand.state.rows; stand.state.rows = []; await stand.settle(); stand.state.rows = rows },
    }

    const log: string[] = []
    for (let step = 0; step < 60; step++) {
      const name = pick(Object.keys(actions))
      log.push(name)
      const before = stand.widths()
      const cardBefore = width
      await actions[name]()
      await stand.settle()
      const after = stand.widths()
      const story = `${log.slice(-6).join(' → ')}: ${before} → ${after}`

      expect(getComputedStyle(stand.table()).tableLayout, story).toBe('fixed')
      expect(Math.abs(stand.table().getBoundingClientRect().width - total(after)), story).toBeLessThan(1)
      expect(total(after), story).toBeLessThan(2000)
      // Рухати колонки можуть лише інші дані та інша ширина картки.
      const canMove = ['period', 'refresh', 'more', 'sort', 'empty'].includes(name) || cardBefore !== width
      if (!canMove) expectSame(after, before)
      // Значення лише ширшають.
      expect(after[1] + after[2] + after[3], story).toBeGreaterThan(natural - 0.5)
      natural = after[1] + after[2] + after[3]
    }
  })
})
