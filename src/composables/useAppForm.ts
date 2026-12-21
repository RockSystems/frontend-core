// Форма проєкту: `useMyForm` + одна політика помилок сабміту.
//
// Колбек `handleSubmit` описує лише успішний шлях. Відмову бека віддаємо формі
// (422 → поля), а вікно лишається відкритим з набраним. Помилка поля — під полем,
// з фокусом і прокруткою до першого такого поля; помилка форми в цілому — тостом
// (`FormErrorScope`). Політика тут, а не try/catch у кожній модалці: там закрити
// вікно на помилці було одним рядком — і так губили введене.

import { getCurrentInstance, nextTick, provide, ref, shallowRef, watch } from 'vue'
import { useFieldArray } from 'vee-validate'
import type { z } from 'zod'
import { AppError } from '../api/errors'
import { useMyForm, type UseMyFormConfig } from './useMyForm'
import type { PathInto } from '../helpers/form.helper'
import { ActionCancelledError } from '../errors/actionCancelled'
import { ApiErrorHelper } from '../errors/apiError.helper'
import { FormErrorScope } from '../errors/formErrorScope'
import { FormFeedbackKey, type FormFeedbackSlot } from '../errors/formFeedback'
import { handleApiError } from '../errors/useHandleError'
import { ServerFieldErrors, valueAtPath } from '../errors/serverFieldErrors'

interface ErrorPaths {
  /** Поле бека → поле форми, лише для змістовних перейменувань (`payment_date` → «Дата»). */
  map?: Record<string, string>
  /** Поля форми, коли їх більше, ніж ключів схеми (рядки шкали `tiers[0].rate`). */
  fieldPaths?: readonly string[]
}

type AppFormConfig<T extends z.ZodTypeAny> = UseMyFormConfig<T> & {
  /** Рахується в момент помилки: шляхи можуть залежати від набраного. */
  errorPaths?: (fNames: PathInto<T>, values: z.infer<T>) => ErrorPaths
}

export function useAppForm<T extends z.ZodTypeAny>(schema: T, config: AppFormConfig<T>) {
  const { errorPaths, ...formConfig } = config
  const { handleSubmit: vvHandleSubmit, ...form } = useMyForm(schema, formConfig)

  // Відмова бека під полем живе, доки не змінять саме це поле (див. ServerFieldErrors):
  // перевірка сусіднього поля проганяє схему й інакше стирала б її.
  const serverErrors = new ServerFieldErrors((path) => valueAtPath(form.values, path))
  watch(form.errors, (errors) => serverErrors.restore(errors, form.setFieldError))

  // Кнопка відправки цієї форми показує відмову на собі (див. errors/formFeedback).
  const feedbackSlot: FormFeedbackSlot = { feedback: shallowRef(null), buttons: ref(0) }
  if (getCurrentInstance()) provide(FormFeedbackKey, feedbackSlot)

  function showOnButton(error: unknown): boolean {
    if (feedbackSlot.buttons.value === 0) return false
    const short = ApiErrorHelper.short(error)
    if (short === null) return false

    feedbackSlot.feedback.value = { short, full: ApiErrorHelper.message(error), id: (feedbackSlot.feedback.value?.id ?? 0) + 1 }

    return true
  }

  /**
   * Віддати помилку формі — для сабміту, що ловить її сам (повтор, плитки чеків).
   * `true` — уся відмова лягла в поля форми, тост не потрібен.
   */
  function showError(error: unknown): boolean {
    // Скасування (закрили діалог, без якого дію не виконати) — тихо стоїмо.
    if (error instanceof ActionCancelledError) return true
    // Не відповідь бека — баг у нашому коді: не ковтаємо, хай дійде до консолі.
    if (!(error instanceof AppError)) throw error

    const paths = errorPaths?.(form.fNames, form.values) ?? {}
    const fieldPaths = paths.fieldPaths ?? form.fieldPaths

    const setErrors = (fields: Record<string, string>) => {
      serverErrors.remember(fields)
      form.setErrors(fields)
    }
    ApiErrorHelper.applyToForm(error, { setErrors, fieldPaths }, paths.map)
    focusFirstError(submitted)

    return ApiErrorHelper.fitsForm(error, fieldPaths, paths.map)
  }

  /** Форма, яку відправили: на сторінці може бути ще одна нижче. */
  let submitted: HTMLFormElement | null = null

  function handleSubmit(fn: (values: z.infer<T>) => Promise<unknown>) {
    const run = vvHandleSubmit(
      (values) =>
        FormErrorScope.run(async (claim) => {
          try {
            await fn(values)
          } catch (error) {
            if (showError(error) || showOnButton(error)) claim(error)
            else handleApiError(error)
          }
        }),
      // Схема не пропустила — так само до першого поля з помилкою.
      () => focusFirstError(submitted),
    )

    // Повторний Enter, поки йде перший запит, не шле другий.
    return (event?: Event) => {
      if (form.isSubmitting.value) return Promise.resolve()
      submitted = event?.target instanceof Element ? event.target.closest('form') : null
      // Новий сабміт — відповідь бека нова: старі відмови не тримаємо.
      serverErrors.clear()
      feedbackSlot.feedback.value = null
      return run(event)
    }
  }

  return { ...form, handleSubmit, showError }
}

/**
 * До першого поля з помилкою: прокрутити до нього й поставити фокус — людина одразу бачить,
 * що виправити. Форму не знаємо (сабміт без події) — остання на сторінці: модалка поверх інших.
 * Помилку показує SmartField.
 */
function focusFirstError(submitted: HTMLFormElement | null): void {
  void nextTick(() => {
    const form = submitted?.isConnected ? submitted : [...document.querySelectorAll('form')].at(-1)
    const field = form?.querySelector('.ui-errors')?.closest('.smart-field, .segmented-control')
    if (!field) return

    field.scrollIntoView({ block: 'center', behavior: 'smooth' })
    field.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true })
  })
}

/** Повторюваний блок полів форми (інтервали дня, рядки чека). */
export function useAppFieldArray<TValue>(path: string) {
  return useFieldArray<TValue>(path)
}
