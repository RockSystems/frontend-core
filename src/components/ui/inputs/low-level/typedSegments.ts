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

/** Число в сегменті; `null` — порожній. */
function numberIn(root: HTMLElement | null, part: string): number | null {
  const segment = segmentsOf(root).find(({ dataset }) => (dataset.rekaDateFieldSegment ?? dataset.rekaTimeFieldSegment) === part)

  return segment && isTyped(segment) ? Number(textOf(segment)) : null
}

/** Набрано хоч щось із дня, місяця й року; час поруч не рахуємо. */
export function hasTypedDate(root: HTMLElement | null): boolean {
  return ['year', 'month', 'day'].some(part => numberIn(root, part) !== null)
}

/** День, місяць і рік, набрані повністю, хоч час поруч ще порожній. */
export function typedDate(root: HTMLElement | null): { year: number, month: number, day: number } | null {
  const [year, month, day] = ['year', 'month', 'day'].map(part => numberIn(root, part) ?? 0)

  return year >= 1000 && month && day ? { year, month, day } : null
}

export function typedTime(root: HTMLElement | null): { hour: number | null, minute: number | null } {
  return { hour: numberIn(root, 'hour'), minute: numberIn(root, 'minute') }
}
