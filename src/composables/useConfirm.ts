// Підтвердження дії модалкою: `if (!(await confirm({ … }))) return`.
// Закрили хрестиком чи Esc — це «ні», а не undefined.

import { hasInjectionContext, inject } from 'vue'
import { ModalContextKey, type ModalService } from '../plugins/modals.plugin'

export interface ConfirmOptions {
  /** Питання: «Видалити платіж?» */
  title: string
  /** Наслідки, якщо вони неочевидні. Абзаци — через порожній рядок. */
  text?: string
  /** Слово дії на кнопці: «Видалити», «Зняти». За замовчуванням «Так». */
  confirmText?: string
  /** Незворотна дія — червона кнопка. */
  isDanger?: boolean
}

/**
 * Сервіс модалок дає проєкт: у кого він через inject, у кого модулем. Ключ `confirm` у реєстрі — ConfirmModal.
 *
 * Викликане в setup вікна, питання належить йому: вікно закрилось (збереглось, поки питали) —
 * зникає й питання, відповідь «ні».
 */
export function useConfirm(modals: ModalService<any>) {
  const owner = hasInjectionContext() ? inject(ModalContextKey, null) : null

  return async (options: ConfirmOptions): Promise<boolean> => {
    const { modal, wait } = modals.show('confirm', { props: options })
    owner?.questions.push(modal)
    return (await wait) === true
  }
}
