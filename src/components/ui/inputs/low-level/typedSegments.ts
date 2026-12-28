// Що людина бачить у сегментах поля дати чи часу. Набране поле (reka-ui) тримає в собі й віддає
// лише повну дату, тож про недописану дізнаємось із самих сегментів.

const segmentsOf = (root: HTMLElement | null): HTMLElement[] =>
  [...root?.querySelectorAll<HTMLElement>('.ui-date__segment') ?? []]

/** Порожній сегмент reka позначає `data-placeholder` («дд»). */
const isTyped = (segment: HTMLElement): boolean => !segment.hasAttribute('data-placeholder')

const textOf = (segment: HTMLElement): string => segment.textContent?.trim() ?? ''

const isYear = (segment: HTMLElement): boolean => segment.dataset.rekaDateFieldSegment === 'year'

/** Чи набрано хоч один сегмент поля дати чи часу («12.мм.рррр»). */
export function hasTypedSegment(root: HTMLElement | null): boolean {
  return segmentsOf(root).some(isTyped)
}

/**
 * Набрано не до кінця: частина сегментів порожня або рік коротший за чотири цифри («30.06.27»).
 * Століття не вгадуємо: 27 — це і термін дії, і рік народження.
 */
export function isHalfTyped(root: HTMLElement | null): boolean {
  const segments = segmentsOf(root)

  return segments.some(isTyped)
    && segments.some(segment => !isTyped(segment) || (isYear(segment) && textOf(segment).length < 4))
}

/** День, місяць і рік, набрані повністю, хоч час поруч ще порожній. */
export function typedDate(root: HTMLElement | null): { year: number, month: number, day: number } | null {
  const numberOf = (part: string): number => {
    const segment = segmentsOf(root).find(item => item.dataset.rekaDateFieldSegment === part)
    return segment && isTyped(segment) ? Number(textOf(segment)) : 0
  }
  const date = { year: numberOf('year'), month: numberOf('month'), day: numberOf('day') }

  return date.year >= 1000 && date.month && date.day ? date : null
}
