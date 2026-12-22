// День, набраний у полі дати цифрами. Поле (reka-ui) звіряє його з місяцем, який ще стоїть у
// полі: поверх 30.06 набирають 31.12, а «31» у червні немає — лишалось «1», і дата мовчки
// ставала 01.12. Так само 29.02 губилось, поки не набрано високосний рік. Тож набраний день
// пам'ятаємо, доки людина в полі, і повертаємо, щойно місяць і рік його вміщують.

import type { DateValue } from '@internationalized/date'

/** Лише ці дні є не в кожному місяці. */
const FIRST_SHORT_DAY = 29
const LAST_DAY = 31

export class TypedDay {
  private digits = ''

  /** Почали набирати день спочатку або змінили його інакше: стрілками, календарем. */
  reset(): void {
    this.digits = ''
  }

  digit(key: string): void {
    this.digits = this.digits.length < 2 ? this.digits + key : key
  }

  /** Набрано лише «3»: далі ще може бути 30 чи 31. */
  get isUnfinished(): boolean {
    return this.digits === '3'
  }

  /** Стерли останню цифру: `shown` — день, що стоїть у полі. */
  backspace(shown: string): void {
    this.digits = String(Number.parseInt(shown) || '').slice(0, -1)
  }

  /** Набрано 29, 30 чи 31. */
  get isMonthEnd(): boolean {
    const day = Number(this.digits)
    return day >= FIRST_SHORT_DAY && day <= LAST_DAY
  }

  /** Дата з набраним днем; у коротшому місяці — його останній день. */
  apply<T extends DateValue>(date: T): T {
    if (!this.isMonthEnd) return date
    return date.set({ day: Math.min(Number(this.digits), date.calendar.getDaysInMonth(date)) }) as T
  }
}
