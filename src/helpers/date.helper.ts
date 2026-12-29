import dayjs, { Dayjs } from 'dayjs'
import { ClockHelper } from './clock.helper'

// number = миллисекунды эпохи (как new Date(n) / dayjs(n)). Секунды Unix сюда
// не годятся — для них DateTimeCell с source='unix'.
type DateInput = Dayjs | Date | string | number | null | undefined;

export class DateHelper {
  static readonly DEFAULT_DATE_FORMAT = 'YYYY-MM-DD';

    static readonly DISPLAY_DATE_FORMAT = 'DD.MM.YYYY';
    static readonly DISPLAY_DATE_TIME_FORMAT = 'DD.MM.YYYY HH:mm';

    /**
     * Дата для отображения: "23.01.2026".
     */
    static format(val?: DateInput, placeholder = '—'): string {
        return DateHelper.display(val, DateHelper.DISPLAY_DATE_FORMAT, placeholder);
    }

    /**
     * Дата + время для отображения: "23.01.2026 14:30".
     */
    static formatDateTime(val?: DateInput, placeholder = '—'): string {
        return DateHelper.display(val, DateHelper.DISPLAY_DATE_TIME_FORMAT, placeholder);
    }

    /**
     * Битая дата даёт placeholder, а не "Invalid Date" в интерфейсе.
     * Moments are shown in the project's zone (`SharedConfig.timeZone`), plain dates as they are written.
     */
    private static display(val: DateInput, format: string, placeholder: string): string {
        if (!val) return placeholder;
        return dayjs(val).isValid() ? ClockHelper.format(val, format) : placeholder;
    }

    /**
     * Скільки календарних днів минуло від дати до сьогодні: у день дати — 0,
     * наступного дня — 1, незалежно від години. Порожня чи бита дата — null.
     */
    static daysSince(val: DateInput): number | null {
        if (!val) return null;
        const parsed = ClockHelper.at(val);
        return parsed.isValid() ? ClockHelper.now().startOf('day').diff(parsed.startOf('day'), 'day') : null;
    }

    /**
     * Преобразует дату в строку формата YYYY-MM-DD
     * для HTML-инпутов (type="date") или для форм, отправки на сервер.
     * A `Date` gives its browser day: date fields build it from the chosen day, and moving it to another
     * zone would shift the choice. Pass a server moment as its ISO string and today as `ClockHelper.today()`.
     *
     * @param date - Дата для преобразования.
     * @returns Строка "2026-01-23"; пустая или битая дата — "".
     */
    static toJSONDate(date: DateInput): string {
      return DateHelper.display(date instanceof Date ? dayjs(date) : date, DateHelper.DEFAULT_DATE_FORMAT, '');
    }

    /** Рядок — справжня дата "2026-01-23" (як дає <input type="date">), а не "2026-02-31". */
    static isJSONDate(value: string): boolean {
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && dayjs(value).format(DateHelper.DEFAULT_DATE_FORMAT) === value;
    }
}
