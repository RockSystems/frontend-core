// Форма проєкту: `useMyForm` + одна політика помилок сабміту.
//
// Колбек `handleSubmit` описує лише успішний шлях. Відмову бека віддаємо формі
// (422 → поля), а вікно лишається відкритим з набраним. Помилка поля — під полем,
// з фокусом і прокруткою до першого такого поля; помилка форми в цілому і поля, якого на
// екрані немає, — на кнопці чи тостом. Відмова без жодного тексту — помилка ядра:
// таблиця правил у docs/forms.md. Політика тут, а не try/catch у кожній модалці: там закрити
// вікно на помилці було одним рядком — і так губили введене.

import axios from 'axios'
import { getCurrentInstance, nextTick, provide, ref, shallowRef, watch } from 'vue'
import { useFieldArray } from 'vee-validate'
import type { z } from 'zod'
import { AppError } from '../api/errors'
import { useMyForm, type UseMyFormConfig } from './useMyForm'
import { SharedConfig } from '../config'
import type { PathInto } from '../helpers/form.helper'
import { ActionCancelledError } from '../errors/actionCancelled'
import { ApiErrorHelper } from '../errors/apiError.helper'
import { FormErrorScope } from '../errors/formErrorScope'
import { FormFeedbackKey, type FormFeedbackSlot } from '../errors/formFeedback'
import { HiddenFieldPath } from '../errors/hiddenFieldPath'
import { notifyOnce } from '../errors/notifyOnce'
import { handleApiError, logUnexpected } from '../errors/useHandleError'
import { ServerFieldErrors, valueAtPath } from '../errors/serverFieldErrors'

interface ErrorPaths {
  /** Поле бека → поле форми, лише для змістовних перейменувань (`payment_date` → «Дата»). */
  map?: Record<string, string>
  /** Поля форми понад ключі схеми й ті, що на екрані (рядки шкали `tiers[0].rate`): доповнює їх, а не замінює. */
  fieldPaths?: readonly string[]
}

type AppFormConfig<T extends z.ZodTypeAny> = UseMyFormConfig<T> & {
  /** Рахується в момент помилки: шляхи можуть залежати від набраного. */
  errorPaths?: (fNames: PathInto<T>, values: z.infer<T>) => ErrorPaths
}

export function useAppForm<T extends z.ZodTypeAny>(schema: T, config: AppFormConfig<T>) {
  const { errorPaths, ...formConfig } = config
  const { handleSubmit: vvHandleSubmit, mountedFields, ...form } = useMyForm(schema, formConfig)

  // Відмова бека під полем живе, доки не змінять саме це поле (див. ServerFieldErrors):
  // перевірка сусіднього поля проганяє схему й інакше стирала б її.
  const serverErrors = new ServerFieldErrors((path) => valueAtPath(form.values, path))
  watch(form.errors, (errors) => serverErrors.restore(errors, form.setFieldError))

  // Кнопка відправки цієї форми показує відмову на собі (див. errors/formFeedback).
  const feedbackSlot: FormFeedbackSlot = { feedback: shallowRef(null), buttons: ref(0) }
  if (getCurrentInstance()) provide(FormFeedbackKey, feedbackSlot)

  function showOnButton(short: string | null | undefined, full: string): boolean {
    if (feedbackSlot.buttons.value === 0 || short == null) return false

    feedbackSlot.feedback.value = { short, full, id: (feedbackSlot.feedback.value?.id ?? 0) + 1 }

    return true
  }

  /**
   * Помилки, яких людина не бачить: поля на екрані немає і тексту у формі теж. Полям, які
   * проєкт назвав сам (`errorPaths.fieldPaths`), віримо, доки у формі видно хоч один текст; про
   * ключі схеми форма знає краще: списком їх передавали всі підряд, і схований лишався без тексту.
   */
  function unseen(errors: Record<string, string>): Record<string, string> {
    const root = currentForm(submitted) ?? document
    const entries = Object.entries(errors)
    const missing = entries.filter(([path, text]) => !mountedFields.has(path) && !mountedFields.isDrawn(text, root))
    if (!missing.length) return {}

    const trusted = (errorPaths?.(form.fNames, form.values).fieldPaths ?? []).filter(path => !form.fieldPaths.includes(path))
    const reported = missing.filter(([path]) => !trusted.includes(path))

    return Object.fromEntries(reported.length || missing.length < entries.length ? reported : missing)
  }

  /** Після відмови з помилками полів: курсор — до першої, а ті, яких не видно, — на кнопку чи тостом. */
  async function reveal(errors: Record<string, string>): Promise<void> {
    // Поле може зʼявитись саме через помилку (розкрилась вкладка, «Ще поля»).
    await nextTick()
    for (const [path, text] of Object.entries(errors)) {
      // Щойно змонтоване поле помилки, поставленої до нього, не знає.
      if (mountedFields.has(path)) form.setFieldError(path as never, text)
    }

    const hidden = unseen(errors)
    const text = [...new Set(Object.values(hidden))].join(' · ')
    if (text) {
      console.warn('[form] errors with no field on screen:', Object.keys(hidden))
      if (!showOnButton(SharedConfig.get().labels.submitFailed, text)) notifyOnce(text, { id: text, isSessionExpired: false })
    }

    await nextTick()
    focusFirstError(submitted)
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
    // Поля на екрані — разом із ключами схеми: рядок масиву (`items[0].title`) ключем схеми не є.
    const fieldPaths = [...new Set([
      ...form.fieldPaths, ...mountedFields.paths, ...paths.fieldPaths ?? [], ...Object.values(paths.map ?? {}),
    ])]
    const fitsForm = ApiErrorHelper.fitsForm(error, fieldPaths, paths.map)

    let refused: Record<string, string> = {}
    const setErrors = (fields: Record<string, string>) => {
      refused = fields
      serverErrors.remember(fields)
      form.setErrors(fields)
    }
    ApiErrorHelper.applyToForm(error, { setErrors, fieldPaths }, paths.map)

    // Відмову, що не вся лягла в поля, цілком показує той, хто нас викликав: удруге не кажемо. Курсор
    // однаково до першої помилки: під поле її міг поставити й сам сабміт (`setFieldError`).
    if (fitsForm) void reveal(refused)
    else void nextTick(() => focusFirstError(submitted))

    return fitsForm
  }

  /** Помилка колбеку: `true` — форма її показала. */
  function showFailure(error: unknown): boolean {
    isRefused = true
    logUnexpected(error)
    const isRefusal = error instanceof AppError || error instanceof ActionCancelledError

    return (isRefusal && showError(error)) || showOnButton(ApiErrorHelper.short(error), ApiErrorHelper.message(error))
  }

  /** Форма, яку відправили: на сторінці може бути ще одна нижче. */
  let submitted: HTMLFormElement | null = null
  let isRefused = false

  function handleSubmit(fn: (values: z.infer<T>) => Promise<unknown>) {
    const run = vvHandleSubmit(
      (values) =>
        FormErrorScope.run(async (claim) => {
          try {
            await fn(values)
          } catch (error) {
            // Запит обірвали ми самі (скасували завантаження): казати нема про що.
            if (axios.isCancel(error)) return
            if (showFailure(error)) claim(error)
            else handleApiError(error)
          }
        }),
      // Схема не пропустила — так само до першого поля з помилкою.
      ({ errors }) => {
        isRefused = true
        void reveal(Object.fromEntries(
          Object.entries(errors as Record<string, string>).map(([path, text]) => [HiddenFieldPath.clean(path), text]),
        ))
      },
    )

    // Повторний Enter, поки йде перший запит, не шле другий.
    return (event?: Event) => {
      if (form.isSubmitting.value) return Promise.resolve()
      submitted = event?.target instanceof Element ? event.target.closest('form') : null
      // Новий сабміт — відповідь бека нова: старі відмови не тримаємо.
      serverErrors.clear()
      feedbackSlot.feedback.value = null
      isRefused = false
      return run(event).then(async (result) => {
        if (isRefused) await returnFocus(submitted)
        return result
      })
    }
  }

  return { ...form, handleSubmit, showError }
}

/** Форму не знаємо (сабміт без події) — остання на сторінці: модалка поверх інших. */
function currentForm(submitted: HTMLFormElement | null): HTMLFormElement | undefined {
  return submitted?.isConnected ? submitted : [...document.querySelectorAll('form')].at(-1)
}

/**
 * Поки йшов запит, «Зберегти» була вимкнена, і браузер зняв з неї фокус. Поля з помилкою на
 * екрані немає — курсор назад на кнопку: з клавіатури звідти й повторюють.
 */
async function returnFocus(submitted: HTMLFormElement | null): Promise<void> {
  // Кнопка вмикається, а курсор стає в поле з помилкою (reveal) не за один такт.
  for (let i = 0; i < 3; i++) await nextTick()
  if (document.activeElement !== document.body) return
  currentForm(submitted)?.querySelector<HTMLElement>('[type="submit"]:not(:disabled)')?.focus({ preventScroll: true })
}

/**
 * До першого поля з помилкою: прокрутити до нього й поставити фокус — людина одразу бачить,
 * що виправити. Спершу те, що видно: помилка на схованій вкладці курсора не прийме.
 */
function focusFirstError(submitted: HTMLFormElement | null): void {
  const errors = [...currentForm(submitted)?.querySelectorAll('.ui-errors') ?? []]
  const error = errors.find(element => element.getClientRects().length > 0) ?? errors[0]
  const field = error?.closest('.smart-field, .segmented-control, .date-range-form-input') ?? error?.parentElement
  if (!error || !field) return

  field.scrollIntoView({ block: 'center', behavior: 'smooth' })
  errorControl(field, error)?.focus({ preventScroll: true })
}

const TYPED_CONTROL = '.ui-date__segment, input, select, textarea'
/** Кнопка-значок — дія над полем (підказка, прибрати файл), а не саме поле: Enter на ній стер би набране. */
const BUTTON_CONTROL = 'button:not(.smart-field__hint, .ui-icon-btn)'

/**
 * Куди в полі ставити курсор: у контрол з `id` від SmartField, інакше туди, куди веде підпис. Перша
 * кнопка в розмітці не те: нею бував значок підказки, а в даті — хрестик, і Enter стирав дату
 * замість зберегти.
 */
function errorControl(field: Element, error: Element): HTMLElement | null {
  const own = document.getElementById(error.id.replace(/-errors$/, ''))
  if (own?.matches(`${TYPED_CONTROL}, button`)) return own

  const labelled = [...field.querySelectorAll('label')].map(label => label.control).filter(control => control !== null)

  return labelled.find(control => control.getAttribute('aria-invalid') === 'true')
    ?? labelled[0]
    ?? field.querySelector<HTMLElement>(TYPED_CONTROL)
    ?? field.querySelector<HTMLElement>(BUTTON_CONTROL)
}

/** Повторюваний блок полів форми (інтервали дня, рядки чека). */
export function useAppFieldArray<TValue>(path: string) {
  return useFieldArray<TValue>(path)
}
