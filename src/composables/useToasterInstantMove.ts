import { onBeforeUnmount, onMounted, type Ref } from 'vue'

const TOAST = '[data-sonner-toast]'
const SHIFT = '--ui-toast-shift'

/**
 * Тости під закритим підʼїжджають на його місце одразу, а не через пів секунди.
 *
 * vue-sonner зсуває стопку лише тоді, коли викреслить висоту закритого тоста зі свого списку, а
 * це стається через ~450 мс після кліку (200 мс на відліт + ще 250 мс). Увесь цей час нижні тости
 * стоять, і рух здається повільним. Тут, щойно тост позначено закритим (`data-removed`), тостам
 * під ним ставимо `--ui-toast-shift`: мінус його висота й проміжок. styles/toast.scss додає зсув до
 * позиції розгорнутої стопки, тож вони рушають одразу. Коли sonner сам зменшить їм `--offset`,
 * зсув зменшуємо на ту саму величину — позиція не смикається.
 */
export function useToasterInstantMove(root: Ref<HTMLElement | null>, gap: Ref<number> | number): void {
  /** Останній відомий `--offset` тоста, на якому зараз є зсув. */
  const offsets = new WeakMap<HTMLElement, number>()
  let observer: MutationObserver | undefined

  const gapPx = (): number => (typeof gap === 'number' ? gap : gap.value)
  const offsetOf = (toast: HTMLElement): number => Number.parseFloat(toast.style.getPropertyValue('--offset')) || 0
  const shiftOf = (toast: HTMLElement): number => Number.parseFloat(toast.style.getPropertyValue(SHIFT)) || 0

  function setShift(toast: HTMLElement, shift: number): void {
    if (shift < 0) {
      toast.style.setProperty(SHIFT, `${shift}px`)
      offsets.set(toast, offsetOf(toast))
    } else {
      toast.style.removeProperty(SHIFT)
      offsets.delete(toast)
    }
  }

  /** Тост закрили: усі, що в стопці після нього, піднімаються на його висоту й проміжок. */
  function onRemoved(removed: HTMLElement): void {
    if (removed.dataset.expanded !== 'true') return
    const step = removed.getBoundingClientRect().height + gapPx()
    let sibling = removed.nextElementSibling
    for (; sibling; sibling = sibling.nextElementSibling) {
      if (!(sibling instanceof HTMLElement) || !sibling.matches(TOAST) || sibling.dataset.removed === 'true') continue
      setShift(sibling, shiftOf(sibling) - step)
    }
  }

  /** sonner переписав `--offset`: зменшився — він сам підняв тост, тож наш зсув на стільки ж менший. */
  function onStyle(toast: HTMLElement): void {
    const before = offsets.get(toast)
    if (before === undefined) return
    const now = offsetOf(toast)
    if (now === before) return
    if (now < before) setShift(toast, Math.min(0, shiftOf(toast) + (before - now)))
    else offsets.set(toast, now)
  }

  onMounted(() => {
    if (!root.value || typeof MutationObserver === 'undefined') return
    observer = new MutationObserver((records) => {
      for (const record of records) {
        const toast = record.target
        if (!(toast instanceof HTMLElement) || !toast.matches(TOAST)) continue
        if (record.attributeName === 'data-removed' && toast.dataset.removed === 'true') onRemoved(toast)
        else if (record.attributeName === 'style') onStyle(toast)
      }
    })
    observer.observe(root.value, { subtree: true, attributes: true, attributeFilter: ['data-removed', 'style'] })
  })

  onBeforeUnmount(() => observer?.disconnect())
}
