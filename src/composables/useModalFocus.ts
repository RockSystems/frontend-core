// Фокус у модалці: заходить у вікно, Tab ходить по колу всередині, після закриття повертається
// туди, звідки відкрили. Без цього фокус лишався на кнопці під вікном: другий Enter відкривав
// ще одну модалку, а Tab вів по сторінці, яку закрито фоном.

import { useEventListener } from '@vueuse/core'
import { onBeforeUnmount, onMounted, type Ref } from 'vue'

const MODAL = '.modal-block'
/** Дропдауни й календарі живуть поза вікном і ведуть фокус самі (reka-ui). Підказка там же, але фокусу не бере. */
const POPPER = '[data-reka-popper-content-wrapper]'
const FOCUSABLE = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  'summary',
  '[contenteditable="true"]',
  '[tabindex]',
].map(selector => `${selector}:not([tabindex="-1"])`).join(',')

/** `root` — `.modal-block` з `tabindex="-1"`: на ньому фокус, коли у вікні нема поля з `autofocus`. */
export function useModalFocus(root: Readonly<Ref<HTMLElement | null>>): void {
  let opener: HTMLElement | null = null

  const isTop = (): boolean => root.value !== null && [...document.querySelectorAll(MODAL)].at(-1) === root.value

  onMounted(() => {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // Після ModalCard: той у цьому ж кадрі ставить фокус на поле з `autofocus`.
    requestAnimationFrame(() => {
      if (isTop() && !root.value?.contains(document.activeElement)) root.value?.focus({ preventScroll: true })
    })
  })

  onBeforeUnmount(() => {
    const active = document.activeElement
    // Фокус уже деінде (відкрили наступне вікно, пішли на іншу сторінку) — не відбираємо.
    if (active && active !== document.body && !root.value?.contains(active)) return
    if (opener?.isConnected) opener.focus({ preventScroll: true })
  })

  useEventListener(() => globalThis.document, 'keydown', (event: KeyboardEvent) => {
    const el = root.value
    if (event.key !== 'Tab' || event.defaultPrevented || !el || !isTop()) return

    const active = document.activeElement
    if (active?.closest(POPPER)) return

    const isInside = el.contains(active)
    // Чужий діалог поверх (не модалка ядра) тримає фокус сам.
    if (!isInside && active?.closest('[role="dialog"], [role="alertdialog"]')) return

    const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => item.getClientRects().length > 0)
    const edge = event.shiftKey ? items[0] : items.at(-1)
    if (items.length && isInside && active !== edge && active !== el) return

    event.preventDefault()
    const next = event.shiftKey ? items.at(-1) : items[0]
    ;(next ?? el).focus()
  })
}
