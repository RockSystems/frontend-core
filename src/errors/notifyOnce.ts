// Тост помилки з ключем: однакова відмова — один тост, а не стос. Закритий тост ще мить
// зникає, і новий із тим самим ключем оновив би його та зник разом із ним: «Зберегти» вдруге
// лишало б людину без жодного тексту. Тоді даємо новий ключ.

import { SharedConfig } from '../config'

export interface NotifyErrorOptions {
  /** Ключ: однакові відмови склеюються в один тост. */
  id: string
  isSessionExpired: boolean
}

const CLOSING_TOAST = '[data-sonner-toast][data-removed="true"]'

/** Ключ, під яким відмова показана востаннє. */
const shownAs = new Map<string, string>()
let repeats = 0

function isClosing(text: string): boolean {
  return [...globalThis.document?.querySelectorAll(CLOSING_TOAST) ?? []].some(toast => toast.textContent?.includes(text))
}

export function notifyOnce(text: string, options: NotifyErrorOptions): void {
  if (isClosing(text)) shownAs.set(options.id, `${options.id}#${++repeats}`)

  SharedConfig.get().notifyError(text, { ...options, id: shownAs.get(options.id) ?? options.id })
}
