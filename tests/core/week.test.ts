import { CalendarDate } from '@internationalized/date'
import dayjs from 'dayjs'
import 'dayjs/locale/uk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CalendarRangeHelper } from '../../src/helpers/calendarRange.helper'
import { PeriodHelper } from '../../src/helpers/period.helper'
import { PeriodPresetsHelper } from '../../src/helpers/periodPresets.helper'

// Тиждень починається з понеділка незалежно від локалі dayjs: проєкт може її й не ставити,
// а календар поля періоду однаково малює тиждень з понеділка.
describe.each(['en', 'uk'])('тиждень у локалі %s', (locale) => {
  beforeEach(() => {
    dayjs.locale(locale)
    vi.useFakeTimers()
  })
  afterEach(() => {
    dayjs.locale('en')
    vi.useRealTimers()
  })

  it.each([
    ['понеділок', '2026-12-28'],
    ['середа', '2026-12-30'],
    ['неділя', '2027-01-03'],
  ])('пресети: сьогодні %s', (_day, today) => {
    vi.setSystemTime(new Date(`${today}T12:00:00`))
    const dates = (preset: Parameters<typeof PeriodPresetsHelper.resolve>[0]) => {
      const { from, to } = PeriodPresetsHelper.resolve(preset)
      return [from, to]
    }

    expect(dates('thisWeek')).toEqual(['2026-12-28', '2027-01-03'])
    expect(dates('prevWeek')).toEqual(['2026-12-21', '2026-12-27'])
    expect(dates('last2Weeks')).toEqual(['2026-12-21', '2027-01-03'])
    expect(dates('last4Weeks')).toEqual(['2026-12-07', '2027-01-03'])
  })

  it('упізнає цілий тиждень і гортає тижнями, через зміну часу теж', () => {
    const week = { from: '2026-12-21', to: '2026-12-27' }
    expect(PeriodHelper.unitOf(week)).toBe('week')
    expect(PeriodHelper.unitOf({ from: '2026-12-20', to: '2026-12-26' })).toBe('range')
    expect(PeriodHelper.shift(week, 1)).toEqual({ from: '2026-12-28', to: '2027-01-03' })
    expect(PeriodHelper.shift({ from: '2026-03-23', to: '2026-03-29' }, 1)).toEqual({ from: '2026-03-30', to: '2026-04-05' })
    expect(PeriodHelper.shift({ from: '2026-10-19', to: '2026-10-25' }, 1)).toEqual({ from: '2026-10-26', to: '2026-11-01' })
  })

  it('календар докручує вибір до тих самих тижнів', () => {
    const range = CalendarRangeHelper.snapToWeeks({ start: new CalendarDate(2026, 12, 27), end: new CalendarDate(2026, 12, 28) })
    expect(CalendarRangeHelper.toPeriod(range)).toEqual({ from: '2026-12-21', to: '2027-01-03' })
  })
})
