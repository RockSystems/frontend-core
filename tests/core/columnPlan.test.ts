import { describe, expect, it } from 'vitest'
import { ColumnPlan, type ColumnMeasure } from '../../src/components/tables/columnPlan'

const column = (key: string, natural: number, extra: Partial<ColumnMeasure> = {}): ColumnMeasure =>
  ({ key, kind: 'value', natural, header: 50, hasChips: false, ...extra })
const text = (key: string, natural: number, extra: Partial<ColumnMeasure> = {}) => column(key, natural, { kind: 'text', ...extra })
const total = (widths: number[]) => Math.round(widths.reduce((sum, width) => sum + width, 0) * 100) / 100

describe('column plan', () => {
  it('gives free space to text columns, values keep their own width', () => {
    expect(ColumnPlan.widths([column('sum', 120), text('note', 300), column('edit', 40, { kind: 'actions' })], 1000))
      .toEqual([120, 840, 40])
  })

  it('without text columns stretches values, never the buttons', () => {
    const widths = ColumnPlan.widths([column('name', 200), column('sum', 100), column('edit', 40, { kind: 'actions' })], 640)

    expect(widths).toEqual([400, 200, 40])
  })

  it('squeezes text down to its header before the table has to scroll', () => {
    const [sum, note] = ColumnPlan.widths([column('sum', 200), text('note', 900)], 300)

    expect(sum).toBe(200)
    expect(note).toBe(100)
  })

  it('once it scrolls anyway, keeps text readable', () => {
    expect(ColumnPlan.widths([column('sum', 400), text('note', 900), text('id', 60)], 300)).toEqual([400, 160, 60])
  })

  it('never cuts a chip', () => {
    expect(ColumnPlan.widths([column('sum', 400), text('parks', 220, { hasChips: true })], 300)).toEqual([400, 220])
  })

  it('fills the card exactly for any mix of columns', () => {
    for (let seed = 1; seed < 200; seed++) {
      const columns = Array.from({ length: seed % 9 + 2 }, (_, index) =>
        column(`c${index}`, 40 + (seed * 37 + index * 91) % 300, { kind: (['value', 'text', 'actions'] as const)[(seed + index) % 3] }))
      const natural = columns.reduce((sum, item) => sum + item.natural, 0)
      if (columns.every(item => item.kind === 'actions')) continue

      expect(total(ColumnPlan.widths(columns, natural + 500)), `seed ${seed}`).toBe(natural + 500)
    }
  })
})

describe('column growth', () => {
  const known = [column('sum', 100), text('note', 300)]

  it('leaves the columns alone while everything fits, even when values got shorter', () => {
    expect(ColumnPlan.grow(known, [column('sum', 60), text('note', 900)], 1000)).toBe(known)
  })

  it('widens the column that is short of space and nothing else', () => {
    const grown = ColumnPlan.grow(known, [column('sum', 140), text('note', 100)], 1000)

    expect(grown.map(item => item.natural)).toEqual([140, 300])
    expect(ColumnPlan.widths(grown, 1000)).toEqual([140, 860])
  })

  it('does not repeat itself: the same data asks for nothing more', () => {
    const fresh = [column('sum', 140), text('note', 100)]
    const grown = ColumnPlan.grow(known, fresh, 1000)

    expect(ColumnPlan.grow(grown, fresh, 1000)).toBe(grown)
    expect(ColumnPlan.grow(grown, fresh, 200)).toBe(grown)
  })
})
