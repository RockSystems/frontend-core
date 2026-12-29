// The only place in the core that knows what time it is.
//
// The servers count days in the project's time zone, while the browser takes the zone of its computer.
// Around midnight a manager abroad got "today", "yesterday" and "this week" shifted by a day. The zone
// comes from `SharedConfig.timeZone`; without it everything stays on browser time.
//
// `now()` is a wall clock: its year, month, day and hours are the project's, but as an instant it is
// not the present moment. Take dates and hours from it, never compare it with server timestamps. An hour
// that the browser's own zone skips on its clock change moves forward, so moments are written with `format`.

import { fromAbsolute, now } from '@internationalized/date'
import dayjs, { type Dayjs } from 'dayjs'
import { SharedConfig } from '../config'

const DAY = 'YYYY-MM-DD'

/** An ISO time with `Z` or an offset: a moment, whose calendar day depends on the zone. */
const MOMENT = /:\d{2}(?:\.\d+)?\s?(?:Z|[+-]\d{2}(?::?\d{2})?)$/i

type Wall = { year: number, month: number, day: number, hour: number, minute: number, second: number, millisecond: number }

function toWall(time: Wall): Dayjs {
  return dayjs(new Date(time.year, time.month - 1, time.day, time.hour, time.minute, time.second, time.millisecond))
}

type Value = Dayjs | Date | string | number

/** The project's calendar parts of a moment; `null` when there is no zone or the value is not a moment. */
function wallOf(value: Value): Wall | null {
  const zone = SharedConfig.timeZone()
  const isMoment = typeof value === 'number' || value instanceof Date || (typeof value === 'string' && MOMENT.test(value))
  if (!zone || !isMoment) return null

  const time = dayjs(value).valueOf()

  return Number.isNaN(time) ? null : fromAbsolute(time, zone)
}

export class ClockHelper {
  /** The project's wall clock. */
  static now(): Dayjs {
    const zone = SharedConfig.timeZone()

    // eslint-disable-next-line no-restricted-syntax -- the one place where it is allowed
    return zone ? toWall(now(zone)) : dayjs()
  }

  /** Today in the project, `YYYY-MM-DD`. */
  static today(): string {
    return ClockHelper.now().format(DAY)
  }

  /**
   * A value on the project's wall clock. Moments (`Date`, milliseconds, ISO with `Z` or an offset) are
   * moved to the project's zone. A plain date, a time without an offset and `Dayjs` stay as written.
   */
  static at(value: Value): Dayjs {
    const wall = wallOf(value)

    return wall ? toWall(wall) : dayjs(value)
  }

  /** The same value as text; the format takes only `YYYY`, `MM`, `DD`, `HH` and `mm`. */
  static format(value: Value, format: string): string {
    const wall = wallOf(value)
    if (!wall) return dayjs(value).format(format)

    const parts: Record<string, number> = { YYYY: wall.year, MM: wall.month, DD: wall.day, HH: wall.hour, mm: wall.minute }

    return format.replace(/YYYY|MM|DD|HH|mm/g, part => String(parts[part]).padStart(part.length, '0'))
  }
}
