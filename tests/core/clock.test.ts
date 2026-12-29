import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import dayjs from 'dayjs'
import { SharedConfig } from '../../src/config'
import { ClockHelper } from '../../src/helpers/clock.helper'
import { DateHelper } from '../../src/helpers/date.helper'
import { PeriodHelper, type Period } from '../../src/helpers/period.helper'
import { PeriodPresetsHelper } from '../../src/helpers/periodPresets.helper'

const KYIV = 'Europe/Kiev'
const OWN_ZONE = process.env.TZ

// Behind Kyiv, ahead of it, on the edges of the map, with midnight skipped by the clock change.
const BROWSERS = ['America/Los_Angeles', 'Asia/Tokyo', 'UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Africa/Cairo', KYIV]

function browserIn(zone: string): void {
  process.env.TZ = zone
}

function configure(timeZone?: string): void {
  SharedConfig.configure({ labels: {}, timeZone } as never)
}

const at = (iso: string): void => { vi.setSystemTime(new Date(iso)) }
const days = (period: Period): string => `${period.from}..${period.to}`

// Two moments a minute apart, 23:59:30 and 00:00:30 in Kyiv, and what every preset has to give there.
const EDGES = [
  {
    name: 'a day inside a week',
    before: '2026-07-15T20:59:30Z', after: '2026-07-15T21:00:30Z',
    old: { today: '2026-07-15', yesterday: '2026-07-14', week: '2026-07-13..2026-07-19', month: '2026-07-01..2026-07-31', quarter: '2026-07-01..2026-09-30', year: '2026-01-01..2026-12-31', last7: '2026-07-09..2026-07-15' },
    next: { today: '2026-07-16', yesterday: '2026-07-15', week: '2026-07-13..2026-07-19', month: '2026-07-01..2026-07-31', quarter: '2026-07-01..2026-09-30', year: '2026-01-01..2026-12-31', last7: '2026-07-10..2026-07-16' },
  },
  {
    name: 'a week, Sunday to Monday',
    before: '2026-12-13T21:59:30Z', after: '2026-12-13T22:00:30Z',
    old: { today: '2026-12-13', yesterday: '2026-12-12', week: '2026-12-07..2026-12-13', month: '2026-12-01..2026-12-31', quarter: '2026-10-01..2026-12-31', year: '2026-01-01..2026-12-31', last7: '2026-12-07..2026-12-13' },
    next: { today: '2026-12-14', yesterday: '2026-12-13', week: '2026-12-14..2026-12-20', month: '2026-12-01..2026-12-31', quarter: '2026-10-01..2026-12-31', year: '2026-01-01..2026-12-31', last7: '2026-12-08..2026-12-14' },
  },
  {
    name: 'a month, February to March',
    before: '2027-02-28T21:59:30Z', after: '2027-02-28T22:00:30Z',
    old: { today: '2027-02-28', yesterday: '2027-02-27', week: '2027-02-22..2027-02-28', month: '2027-02-01..2027-02-28', quarter: '2027-01-01..2027-03-31', year: '2027-01-01..2027-12-31', last7: '2027-02-22..2027-02-28' },
    next: { today: '2027-03-01', yesterday: '2027-02-28', week: '2027-03-01..2027-03-07', month: '2027-03-01..2027-03-31', quarter: '2027-01-01..2027-03-31', year: '2027-01-01..2027-12-31', last7: '2027-02-23..2027-03-01' },
  },
  {
    name: 'a year',
    before: '2026-12-31T21:59:30Z', after: '2026-12-31T22:00:30Z',
    old: { today: '2026-12-31', yesterday: '2026-12-30', week: '2026-12-28..2027-01-03', month: '2026-12-01..2026-12-31', quarter: '2026-10-01..2026-12-31', year: '2026-01-01..2026-12-31', last7: '2026-12-25..2026-12-31' },
    next: { today: '2027-01-01', yesterday: '2026-12-31', week: '2026-12-28..2027-01-03', month: '2027-01-01..2027-01-31', quarter: '2027-01-01..2027-03-31', year: '2027-01-01..2027-12-31', last7: '2026-12-26..2027-01-01' },
  },
  {
    // Kyiv is still on UTC+2 at this midnight and moves to UTC+3 at 03:00 of the new day.
    name: 'the day the clocks go forward',
    before: '2026-03-28T21:59:30Z', after: '2026-03-28T22:00:30Z',
    old: { today: '2026-03-28', yesterday: '2026-03-27', week: '2026-03-23..2026-03-29', month: '2026-03-01..2026-03-31', quarter: '2026-01-01..2026-03-31', year: '2026-01-01..2026-12-31', last7: '2026-03-22..2026-03-28' },
    next: { today: '2026-03-29', yesterday: '2026-03-28', week: '2026-03-23..2026-03-29', month: '2026-03-01..2026-03-31', quarter: '2026-01-01..2026-03-31', year: '2026-01-01..2026-12-31', last7: '2026-03-23..2026-03-29' },
  },
  {
    // The day started on UTC+3 and ends on UTC+2.
    name: 'the day the clocks go back, at its end',
    before: '2026-10-25T21:59:30Z', after: '2026-10-25T22:00:30Z',
    old: { today: '2026-10-25', yesterday: '2026-10-24', week: '2026-10-19..2026-10-25', month: '2026-10-01..2026-10-31', quarter: '2026-10-01..2026-12-31', year: '2026-01-01..2026-12-31', last7: '2026-10-19..2026-10-25' },
    next: { today: '2026-10-26', yesterday: '2026-10-25', week: '2026-10-26..2026-11-01', month: '2026-10-01..2026-10-31', quarter: '2026-10-01..2026-12-31', year: '2026-01-01..2026-12-31', last7: '2026-10-20..2026-10-26' },
  },
]

function snapshot() {
  return {
    today: ClockHelper.today(),
    yesterday: PeriodHelper.yesterday().from,
    week: days(PeriodHelper.currentWeek()),
    month: days(PeriodHelper.currentMonth()),
    quarter: days(PeriodHelper.currentQuarter()),
    year: days(PeriodHelper.currentYear()),
    last7: days(PeriodHelper.lastNDays(7)),
  }
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }) })
afterEach(() => {
  vi.useRealTimers()
  browserIn(OWN_ZONE ?? '')
  if (OWN_ZONE === undefined) delete process.env.TZ
})
afterAll(() => configure())

describe('today in the project zone', () => {
  for (const browser of BROWSERS) {
    describe(`browser in ${browser}`, () => {
      beforeEach(() => {
        browserIn(browser)
        configure(KYIV)
      })

      it('really runs in that zone', () => {
        at('2026-07-15T12:00:00Z')
        const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: browser, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
        expect(new Date().getHours()).toBe(hour)
      })

      for (const edge of EDGES) {
        it(`turns ${edge.name} at midnight in Kyiv`, () => {
          at(edge.before)
          expect(snapshot()).toEqual(edge.old)
          at(edge.after)
          expect(snapshot()).toEqual(edge.next)
        })
      }

      it('previous periods are counted from the same day', () => {
        at('2026-12-31T22:00:30Z')
        expect(days(PeriodHelper.prevWeek())).toBe('2026-12-21..2026-12-27')
        expect(days(PeriodHelper.prevMonth())).toBe('2026-12-01..2026-12-31')
        expect(days(PeriodHelper.prevQuarter())).toBe('2026-10-01..2026-12-31')
        expect(days(PeriodHelper.prevYear())).toBe('2026-01-01..2026-12-31')
        expect(days(PeriodHelper.lastNWeeks(2))).toBe('2026-12-21..2027-01-03')
      })

      it('a preset chosen yesterday moves to the new day', () => {
        at('2026-12-31T22:00:30Z')
        expect(PeriodPresetsHelper.onToday({ from: '2026-12-31', to: '2026-12-31', preset: 'today' })).toMatchObject({ from: '2027-01-01', to: '2027-01-01' })
      })

      it('gives the hour of the project, on both sides of the clock change', () => {
        at('2026-03-29T00:59:00Z')
        expect(ClockHelper.now().format('DD HH:mm')).toBe('29 02:59')
        at('2026-10-25T00:30:00Z')
        expect(ClockHelper.now().format('DD HH:mm')).toBe('25 03:30')
        at('2026-10-25T01:30:00Z')
        expect(ClockHelper.now().format('DD HH:mm')).toBe('25 03:30')
      })

      it('days since a moment are counted on the project calendar', () => {
        at('2026-07-15T21:30:00Z')
        // 00:10 of today and 23:50 of yesterday in Kyiv.
        expect(DateHelper.daysSince('2026-07-15T21:10:00.000000Z')).toBe(0)
        expect(DateHelper.daysSince('2026-07-15T20:50:00Z')).toBe(1)
        expect(DateHelper.daysSince('2026-07-16T00:10:00+03:00')).toBe(0)
        expect(DateHelper.daysSince(new Date('2026-07-15T20:50:00Z'))).toBe(1)
        expect(DateHelper.daysSince(Date.parse('2026-07-15T21:10:00Z'))).toBe(0)
      })

      it('shows moments in the project zone, whatever form they come in', () => {
        // 00:10 of the 16th in Kyiv.
        for (const moment of ['2026-07-15T21:10:00.000000Z', '2026-07-15T21:10:00Z', '2026-07-16T00:10:00+03:00', '2026-07-15 17:10:00-04', Date.parse('2026-07-15T21:10:00Z'), new Date('2026-07-15T21:10:00Z')]) {
          expect(DateHelper.format(moment)).toBe('16.07.2026')
          expect(DateHelper.formatDateTime(moment)).toBe('16.07.2026 00:10')
        }
        expect(DateHelper.format('2026-12-31T22:00:00Z')).toBe('01.01.2027')
        expect(DateHelper.toJSONDate('2026-12-31T22:00:00Z')).toBe('2027-01-01')
      })

      it('shows every hour of a clock change day, in Kyiv and in the browser zone', () => {
        const kyiv = new Intl.DateTimeFormat('sv-SE', { timeZone: KYIV, dateStyle: 'short', timeStyle: 'short' })
        // Kyiv in spring and autumn, Los Angeles in spring, Cairo in spring.
        for (const start of ['2026-03-28T20:30:00Z', '2026-10-24T20:30:00Z', '2026-03-07T20:30:00Z', '2026-04-23T12:30:00Z']) {
          for (let hour = 0; hour < 30; hour++) {
            const moment = new Date(Date.parse(start) + hour * 3_600_000)
            const [date, time] = kyiv.format(moment).split(' ')
            expect(DateHelper.formatDateTime(moment.toISOString())).toBe(`${date.split('-').reverse().join('.')} ${time}`)
          }
        }
      })

      it('leaves dates without a zone as they are written', () => {
        expect(DateHelper.format('2026-07-16')).toBe('16.07.2026')
        expect(DateHelper.format('2026-01-01')).toBe('01.01.2026')
        expect(DateHelper.formatDateTime('2026-07-16 00:10:00')).toBe('16.07.2026 00:10')
        expect(DateHelper.formatDateTime('2026-07-16T23:50')).toBe('16.07.2026 23:50')
        expect(DateHelper.toJSONDate('2026-07-16')).toBe('2026-07-16')
        expect(DateHelper.format(ClockHelper.at('2026-07-15T21:10:00Z'))).toBe('16.07.2026')
        for (const nothing of [null, undefined, '', 'сміття', new Date(NaN)]) expect(DateHelper.format(nothing)).toBe('—')
      })

      it('a day chosen in a date field stays that day', () => {
        const chosen = dayjs('2026-07-16').toDate()
        expect(DateHelper.toJSONDate(chosen)).toBe('2026-07-16')
        expect(DateHelper.toJSONDate(dayjs(chosen).endOf('day').toDate())).toBe('2026-07-16')
      })

      it('days since a plain date take the date as it is written', () => {
        at('2026-07-15T21:30:00Z')
        expect(DateHelper.daysSince('2026-07-16')).toBe(0)
        expect(DateHelper.daysSince('2026-07-15')).toBe(1)
        expect(DateHelper.daysSince('2026-07-15 23:50:00')).toBe(1)
        expect(DateHelper.daysSince('2026-03-01')).toBe(137)
        expect(DateHelper.daysSince(ClockHelper.now())).toBe(0)
        expect(DateHelper.daysSince('сміття')).toBeNull()
      })
    })
  }
})

describe('without the setting', () => {
  it('everything stays on browser time', () => {
    browserIn('America/Los_Angeles')
    configure()
    at('2026-12-31T22:00:30Z')
    expect(ClockHelper.today()).toBe('2026-12-31')
    expect(ClockHelper.now().valueOf()).toBe(dayjs().valueOf())
    expect(days(PeriodHelper.currentYear())).toBe('2026-01-01..2026-12-31')
    expect(DateHelper.daysSince('2026-12-31T07:59:00Z')).toBe(1)
    expect(DateHelper.daysSince('2026-12-31T08:01:00Z')).toBe(0)
    expect(DateHelper.formatDateTime('2026-12-31T22:00:30Z')).toBe('31.12.2026 14:00')
    expect(DateHelper.formatDateTime(Date.parse('2026-12-31T22:00:30Z'))).toBe('31.12.2026 14:00')
    expect(DateHelper.toJSONDate('2027-01-01T07:00:00Z')).toBe('2026-12-31')
  })

  it('works before configure()', async () => {
    vi.resetModules()
    const { ClockHelper: fresh } = await import('../../src/helpers/clock.helper')
    at('2026-07-15T12:00:00Z')
    expect(fresh.today()).toBe('2026-07-15')
  })
})
