// Єдине місце, де вікна закривають з клавіатури й кнопкою «Назад» браузера.
// Правила й таблиця станів — docs/modals.md, кожна клітинка має тест.
//
// Чи можна закрити саме вікно, вирішує `close()` у modals.plugin: там незбережене,
// питання й заборона на час запиту. Тут лише — що зверху й кому належить Esc.

import { useEventListener } from '@vueuse/core'
import { onBeforeUnmount } from 'vue'
import { TableTextState } from '../components/tables/tableText'
import type { UntypedModalService } from '../plugins/modals.plugin'

const POPPER = '[data-reka-popper-content-wrapper]'
/** Саме відкритий список, календар чи поповер: у підказки інший стан, а закритий ще зникає з анімацією. */
const OPEN_POPPER = `${POPPER} > [data-state="open"]`

/** Чи відкрито щось поверх верхнього вікна: такий Esc закриває лише його. */
function hasOpenPopper(top: HTMLElement | null): boolean {
  return [...document.querySelectorAll<HTMLElement>(OPEN_POPPER)].some((popper) => {
    const trigger = popper.id ? document.querySelector(`[aria-controls="${CSS.escape(popper.id)}"]`) : null
    // Відкрили зі сторінки під вікном — вікно вище, воно й закривається.
    const isBelow = top !== null && trigger !== null && !top.contains(trigger) && !trigger.closest(POPPER)
    return !isBelow
  })
}

export function useModalDismiss(service: UntypedModalService): void {
  const topModal = () => service.stack.value.at(-1)
  const window = globalThis.window

  onBeforeUnmount(() => {
    if (import.meta.env?.DEV && service.stack.value.length) {
      console.warn('[frontend-core] GlobalModals was unmounted together with the page while windows are open: their input is lost. '
        + 'Mount it next to the app, not inside a page layout, see docs/modals.md.')
    }
  })

  // Дивимось до всіх: список закриває себе на цей самий Esc, і потім уже не дізнатись, що він був.
  let isPopperOpen = false
  useEventListener(window, 'keydown', (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    const id = topModal()?.id
    isPopperOpen = hasOpenPopper(id === undefined ? null : document.getElementById(id))
  }, { capture: true })

  // `defaultPrevented` не дивимось навмисно: поля дати скасовують кожну клавішу, нічого з Esc не роблячи,
  // і вікно не закривалось. Хто справді обробив Esc сам (правка в рядку), спиняє подію: `@keydown.esc.stop`.
  useEventListener(window, 'keydown', (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    // Затиснутий Esc закрив би всі вікна підряд; isComposing — Esc скасовує набір в IME.
    if (event.repeat || event.isComposing || isPopperOpen) return

    if (TableTextState.current.value) {
      event.preventDefault()
      TableTextState.close()
      return
    }

    const top = topModal()
    if (!top) return
    // Щоб той самий Esc не закрив іще й діалог чи бічну панель під вікном.
    event.preventDefault()
    void top.close()
  })

  // «Назад» уже змінив сторінку під вікном: закриваємо згори вниз, як Esc, доки якесь не лишиться
  // (незбережене й відповідь «ні», іде запит). Введене не губиться. Про закриття вже питають —
  // лишаємо питання: воно саме про це, а без нього форма висіла б над чужою сторінкою.
  let isLeaving = false
  useEventListener(window, 'popstate', async () => {
    TableTextState.close()
    if (isLeaving || service.stack.value.some(modal => modal.isAsking)) return
    isLeaving = true
    try {
      for (let top = topModal(); top; top = topModal()) {
        await top.close()
        if (service.stack.value.includes(top)) return
      }
    } finally {
      isLeaving = false
    }
  })
}
