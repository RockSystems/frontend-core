/** Сегменти полів дати й часу (reka-ui): «дд», «мм», «рррр», «гг», «хх». */
const SEGMENT_SELECTOR = '[data-reka-date-field-segment], [data-reka-time-field-segment]'

/**
 * Чи закриває цей Esc модалку. Повтор затиснутої клавіші й Esc, який уже хтось обробив, — ні.
 *
 * Сегмент дати чи часу виняток: reka робить `preventDefault` на кожну клавішу, крім Tab, хоча з
 * Esc нічого не робить. Через це з курсором у даті Esc вікна не закривав.
 */
export function isModalEscape(event: Pick<KeyboardEvent, 'repeat' | 'defaultPrevented' | 'target'>): boolean {
  if (event.repeat) return false
  if (!event.defaultPrevented) return true
  const target = event.target as Partial<Element> | null
  return Boolean(target?.closest?.(SEGMENT_SELECTOR))
}
