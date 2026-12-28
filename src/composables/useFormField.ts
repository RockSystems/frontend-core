// Поля форми, що зараз на екрані. Форма не вгадує їх за схемою: ключ схеми може бути полем,
// схованим `v-if`, і про його помилку людина не дізналась би. Тож поле саме каже формі, що воно є
// (SmartField, RadioSegmentFormInput, DateRangeFormInput; своє поле проєкту — `useFormField`),
// а поле дати чи часу — що набране в ньому ще не дописане.

import {
  getCurrentInstance, inject, onBeforeUnmount, onMounted, onScopeDispose, provide, toValue,
  type InjectionKey, type MaybeRefOrGetter,
} from 'vue'
import { useModalDirtyGuard } from '../plugins/modals.plugin'

interface MountedField {
  paths: () => readonly string[]
  root: () => Node | null
  unfinished: Set<() => boolean>
}

/** `parts.0.rate` і `parts[0].rate` — те саме поле. */
const pathKey = (path: string): string => path.split(/[.[\]]+/).filter(Boolean).join('.')

export class MountedFields {
  private readonly fields = new Set<MountedField>()

  add(field: MountedField): void {
    this.fields.add(field)
  }

  delete(field: MountedField): void {
    this.fields.delete(field)
  }

  get paths(): string[] {
    return [...this.fields].flatMap(field => field.paths())
  }

  has(path: string): boolean {
    return this.paths.some(mounted => pathKey(mounted) === pathKey(path))
  }

  /** Поля, де дату чи час набрано не до кінця: значення форми не те, що людина бачить у полі. */
  get unfinished(): { paths: readonly string[], isFocused: boolean }[] {
    return [...this.fields]
      .filter(field => [...field.unfinished].some(check => check()))
      .map(field => ({ paths: field.paths(), isFocused: Boolean(field.root()?.contains(document.activeElement)) }))
  }

  /**
   * Текст уже показує сам проєкт: своє поле малює помилку в `.ui-errors` чи `.ui-error` і про себе
   * не каже. Помилки зареєстрованих полів не рахуємо: «обовʼязкове» під сусідом — не про це поле.
   */
  isDrawn(text: string, form: ParentNode): boolean {
    return [...form.querySelectorAll('.ui-errors, .ui-error')].some(element =>
      element.textContent?.includes(text) && ![...this.fields].some(field => field.root()?.contains(element)))
  }
}

export const MountedFieldsKey: InjectionKey<MountedFields> = Symbol('mountedFields')
const FormFieldKey: InjectionKey<MountedField> = Symbol('formField')

/**
 * Своє поле форми, що саме показує свою помилку: `useFormField(() => props.name)`. Тоді форма знає,
 * що текст є кому показати. Поза `useAppForm` і `useMyForm` нічого не робить.
 */
export function useFormField(path: MaybeRefOrGetter<string | readonly string[]>): void {
  const instance = getCurrentInstance()
  const field: MountedField = {
    paths: () => [toValue(path)].flat(),
    root: () => (instance?.proxy?.$el as Node | undefined) ?? null,
    unfinished: new Set(),
  }
  provide(FormFieldKey, field)

  const form = inject(MountedFieldsKey, null)
  if (!form) return
  onMounted(() => form.add(field))
  onBeforeUnmount(() => form.delete(field))
}

/**
 * Поле, де значення можна набрати не до кінця («12.мм.рррр»): поки `isUnfinished()` true, форма не
 * збережеться, а вікно перепитає перед закриттям.
 */
export function useUnfinishedInput(isUnfinished: () => boolean): void {
  useModalDirtyGuard(isUnfinished)

  const field = inject(FormFieldKey, null)
  if (!field) return
  field.unfinished.add(isUnfinished)
  onScopeDispose(() => field.unfinished.delete(isUnfinished))
}
