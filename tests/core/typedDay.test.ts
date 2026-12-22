import { CalendarDate } from '@internationalized/date'
import { describe, expect, it } from 'vitest'
import { TypedDay } from '../../src/helpers/typedDay.helper'

const typed = (...keys: string[]) => {
  const day = new TypedDay()
  keys.forEach(key => day.digit(key))
  return day
}
const apply = (day: TypedDay, year: number, month: number, shown: number) =>
  day.apply(new CalendarDate(year, month, shown)).toString()

describe('TypedDay', () => {
  it('keeps the typed 31 over a short month until the new month is typed', () => {
    const day = typed('3', '1')
    expect(apply(day, 2026, 6, 1)).toBe('2026-06-30')
    expect(apply(day, 2026, 12, 30)).toBe('2026-12-31')
  })

  it('keeps 29 February until the leap year is typed', () => {
    const day = typed('2', '9')
    expect(apply(day, 2027, 2, 28)).toBe('2027-02-28')
    expect(apply(day, 2028, 2, 28)).toBe('2028-02-29')
  })

  it('does not touch other days or a day changed another way', () => {
    expect(apply(typed('3'), 2026, 6, 3)).toBe('2026-06-03')
    expect(apply(typed('1', '5'), 2026, 6, 15)).toBe('2026-06-15')
    const day = typed('3', '1')
    day.reset()
    expect(apply(day, 2026, 7, 5)).toBe('2026-07-05')
  })

  it('waits for the second digit after 3 in any month', () => {
    expect(typed('3').isUnfinished).toBe(true)
    expect(typed('3', '1').isUnfinished).toBe(false)
    expect(typed('0', '3').isUnfinished).toBe(false)
    expect(typed('2').isUnfinished).toBe(false)
  })

  it('continues the day after Backspace', () => {
    const day = typed('3', '0')
    day.backspace('30')
    day.digit('1')
    expect(apply(day, 2026, 6, 1)).toBe('2026-06-30')
    day.backspace('05')
    day.digit('9')
    expect(apply(day, 2026, 6, 9)).toBe('2026-06-09')
  })
})
