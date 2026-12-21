// Відмова сабміту на самій кнопці відправки: коротко в кнопці, повністю — підказкою над нею.
// Форма (`useAppForm`) дає місце, кнопка відправки (`UiButton type="submit"`) його показує.
// Немає кнопки, що слухає, чи проєкт не дав коротких текстів — лишається тост.

import type { InjectionKey, Ref, ShallowRef } from 'vue'

export interface FormFeedback {
  short: string
  full: string
  id: number
}

export interface FormFeedbackSlot {
  feedback: ShallowRef<FormFeedback | null>
  buttons: Ref<number>
}

export const FormFeedbackKey: InjectionKey<FormFeedbackSlot> = Symbol('formFeedback')
