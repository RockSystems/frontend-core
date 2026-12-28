// Тиждень починається з понеділка в усьому ядрі: у пресетах періоду, у календарі й у звітах.
//
// `startOf('week')` у dayjs бере початок тижня з глобальної локалі. Проєкт може її не ставити, і
// тоді «Цей тиждень» ішов від неділі до суботи, а в неділю показував наступний. Тому тут — від
// номера дня, який від локалі не залежить; самі `startOf('week')` і `endOf('week')` забороняє лінт.

import dayjs, { type Dayjs } from 'dayjs'

export class WeekHelper {
  /** Перший день тижня: 0 — неділя, 1 — понеділок. */
  static readonly STARTS_ON = 1 as const

  /** Понеділок того тижня, на який припадає дата. */
  static start(date: Dayjs | string): Dayjs {
    const day = dayjs(date).startOf('day')

    return day.subtract((day.day() - WeekHelper.STARTS_ON + 7) % 7, 'day')
  }

  /** Неділя того самого тижня. */
  static end(date: Dayjs | string): Dayjs {
    return WeekHelper.start(date).add(6, 'day').endOf('day')
  }
}
