// Таблиця з docs/forms.md, та її частина, яку видно лише в справжньому браузері: куди стає курсор,
// що лишається від набраної дати, чи не їде вікно. Решта — tests/core/forms.test.ts.

import { userEvent } from '@vitest/browser/context'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref, type App, type Component, type VNode } from 'vue'
import { z } from 'zod'
import MonthField from '../../src/components/filters/MonthField.vue'
import ModalOverlay from '../../src/components/modals/ModalOverlay.vue'
import '../../src/components/modals/BaseModal.vue'
import UiIconButton from '../../src/components/ui/UiIconButton.vue'
import UiSelect from '../../src/components/ui/UiSelect.vue'
import CheckboxFormInput from '../../src/components/ui/inputs/CheckboxFormInput.vue'
import DateFormInput from '../../src/components/ui/inputs/DateFormInput.vue'
import DateRangeFormInput from '../../src/components/ui/inputs/DateRangeFormInput.vue'
import DateTimeFormInput from '../../src/components/ui/inputs/DateTimeFormInput.vue'
import DateInput from '../../src/components/ui/inputs/low-level/DateInput.vue'
import FileInput from '../../src/components/ui/inputs/FileInput.vue'
import MonthFormInput from '../../src/components/ui/inputs/MonthFormInput.vue'
import RadioSegmentFormInput from '../../src/components/ui/inputs/RadioSegmentFormInput.vue'
import SelectFormInput from '../../src/components/ui/inputs/SelectFormInput.vue'
import SmartField from '../../src/components/ui/inputs/SmartField.vue'
import TextareaFormInput from '../../src/components/ui/inputs/TextareaFormInput.vue'
import TimeFormInput from '../../src/components/ui/inputs/TimeFormInput.vue'
import { toast } from 'vue-sonner'
import UiToaster from '../../src/components/ui/UiToaster.vue'
import { AppError } from '../../src/api/errors'
import { ApiProblemHelper } from '../../src/api/errors/apiProblem'
import { useAppForm } from '../../src/composables/useAppForm'
import { SharedConfig } from '../../src/config'

const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень']

let app: App | null = null
let page: HTMLElement
let form: ReturnType<typeof useAppForm<any>>
const onSave = vi.fn()
const notifyError = vi.fn()

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
const settle = async () => {
  await new Promise(resolve => setTimeout(resolve, 40))
  for (let i = 0; i < 3; i++) { await nextTick(); await frame() }
}

async function mountForm(schema: Record<string, z.ZodTypeAny>, initial: Record<string, unknown>, fields: () => VNode[]): Promise<void> {
  app = createApp(defineComponent(() => {
    form = useAppForm(z.object(schema), { initialValues: initial })
    const submit = form.handleSubmit(async valid => { onSave(valid) })
    return () => h('form', { novalidate: true, onSubmit: (event: Event) => { event.preventDefault(); void submit(event) } }, [...fields(), h('button', { type: 'submit', class: 'save' }, 'Save')])
  }))
  app.mount(page)
  await settle()
}

const one = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = page): T => root.querySelector<T>(selector)!
const save = async () => { await userEvent.click(one('.save')); await settle() }
const press = async (keys: string) => { await userEvent.keyboard(keys); await settle() }
const errors = () => [...page.querySelectorAll('.ui-error')].map(el => el.textContent!.trim())
const segment = (part: string) => one(`[data-reka-date-field-segment="${part}"], [data-reka-time-field-segment="${part}"]`)
/** Що людина бачить у полі дати чи часу. */
const shown = () => one('.ui-date__segments').innerText.replace(/\s+/g, '')
const calendar = () => document.querySelector('.ui-date-cal')
const openCalendar = async () => { await userEvent.click(one('.ui-date__icon[data-state], .ui-date__icon:last-of-type')); await settle() }

beforeEach(() => {
  SharedConfig.configure({
    labels: {
      required: 'обовʼязкове', dateUnfinished: 'допишіть', dateLocale: 'uk-UA', dateFrom: 'від', dateTo: 'до',
      clear: 'clear', apply: 'ok', monthNames: MONTHS, monthShortNames: MONTHS, monthPlaceholder: '-', fileDrop: 'file', fileRemove: 'x',
    },
    errors: { codes: {}, byStatus: {}, fallback: 'fallback', rule: () => 'rule' },
    link: { component: 'a', prop: 'href' },
    notifyError, selectInput: 'kit', dateInput: 'kit',
  } as never)
  page = document.createElement('div')
  page.style.cssText = 'width: 420px; font: 14px Arial, sans-serif;'
  document.body.append(page)
})

afterEach(() => {
  app?.unmount()
  app = null
  page.remove()
  onSave.mockReset()
  notifyError.mockReset()
})

describe('after a refusal the cursor stands where it can be fixed', () => {
  const refused = (kind = z.any()) => kind.refine(() => false, 'refused')
  const FIRST_SEGMENT = '.ui-date__segment'
  const cases: Record<string, { value: unknown, draw: () => VNode, focus: string, schema?: z.ZodTypeAny }> = {
    'text with a hint': { value: 'x', draw: () => h(SmartField, { name: 'f', label: 'f', hint: 'why' }, { default: ({ field }: any) => h('input', { class: 'target', ...field }) }), focus: 'input.target' },
    'textarea with a hint': { value: 'x', draw: () => h(TextareaFormInput, { name: 'f', label: 'f', hint: 'why' }), focus: 'textarea' },
    'list': { value: 'a', draw: () => h(SelectFormInput as Component, { name: 'f', label: 'f', items: [{ id: 'a', value: 'a', title: 'A' }] }), focus: 'button.ui-select' },
    'filled clearable date with a hint': { value: '2026-12-05', draw: () => h(DateFormInput, { name: 'f', label: 'f', hint: 'why', clearable: true }), focus: FIRST_SEGMENT },
    'clearable date without a label': { value: '2026-12-05', draw: () => h(SmartField, { name: 'f', label: '' }, { default: ({ field }: any) => h(DateInput, { id: field.id, modelValue: field.value, clearable: true }) }), focus: FIRST_SEGMENT },
    'date with neither a label nor the id': { value: '2026-12-05', draw: () => h(SmartField, { name: 'f', label: '' }, { default: () => h(DateInput, { modelValue: '2026-12-05', clearable: true }) }), focus: FIRST_SEGMENT },
    'clearable date and time': { value: '2026-12-05T10:30', draw: () => h(DateTimeFormInput, { name: 'f', label: 'f', clearable: true }), focus: FIRST_SEGMENT },
    'clearable time with a hint': { value: '10:30', draw: () => h(TimeFormInput, { name: 'f', label: 'f', hint: 'why', clearable: true }), focus: FIRST_SEGMENT },
    'month': { value: '2026-12', draw: () => h(MonthFormInput, { name: 'f', label: 'f' }), focus: 'button:not(.smart-field__hint)' },
    'a project field that ignores the id': { value: '2026-12', draw: () => h(SmartField, { name: 'f', label: 'f', hint: 'why' }, { default: () => h(MonthField, { modelValue: '2026-12' }) }), focus: 'button:not(.smart-field__hint)' },
    'only a button that removes the value: the cursor stays where it was': { value: 'x', draw: () => h(SmartField, { name: 'f', label: '' }, { default: () => h(UiIconButton, () => 'x') }), focus: '.save' },
    'checkbox': { value: true, draw: () => h(CheckboxFormInput, { name: 'f', label: 'f' }), focus: 'input[type="checkbox"]' },
    'radio': { value: 'a', draw: () => h(RadioSegmentFormInput as Component, { name: 'f', label: 'f', items: [{ id: 'a', value: 'a', title: 'A' }] }), focus: 'input[type="radio"]' },
    'file': { value: undefined, draw: () => h(FileInput, { name: 'f', label: 'f' }), focus: 'input[type="file"]' },
    'the end of a range': {
      value: { start: new Date(2026, 0, 1), end: new Date(2026, 0, 2) }, schema: z.object({ start: z.date(), end: refused(z.any()) }),
      draw: () => h(DateRangeFormInput, { label: 'f', startPath: 'f.start', endPath: 'f.end' }), focus: 'label:last-of-type input',
    },
  }

  it.each(Object.keys(cases))('%s', async (name) => {
    const { value, draw, focus, schema } = cases[name]
    await mountForm({ f: schema ?? refused() }, { f: value }, () => [draw()])
    await save()

    expect(errors()).toEqual(['refused'])
    expect(document.activeElement).toBe(one(focus))
  })
})

describe('a date never changes or disappears silently', () => {
  const date = (props: object = {}) => () => [h(DateFormInput, { name: 'date', label: 'date', clearable: true, ...props })]
  const optional = { date: z.string().nullish() }

  it('a click on the selected day keeps it and closes the calendar', async () => {
    await mountForm(optional, { date: '2026-12-05' }, date())
    await openCalendar()
    await userEvent.click(calendar()!.querySelector('[data-selected]')!)
    await settle()

    expect(form.values.date).toBe('2026-12-05')
    expect(shown()).toBe('05.12.2026')
    expect(calendar()).toBeNull()
  })

  it.each([['Enter', '{Enter}'], ['Space', ' ']])('%s on the selected day does the same', async (_, key) => {
    await mountForm(optional, { date: '2026-12-05' }, date())
    await openCalendar()
    calendar()!.querySelector<HTMLElement>('[data-selected]')!.focus()
    await press(key)

    expect(form.values.date).toBe('2026-12-05')
    expect(calendar()).toBeNull()
  })

  it('another day is still picked with one click', async () => {
    await mountForm(optional, { date: '2026-12-05' }, date())
    await openCalendar()
    await userEvent.click(calendar()!.querySelector('[data-value="2026-12-24"]')!)
    await settle()

    expect(form.values.date).toBe('2026-12-24')
    expect(calendar()).toBeNull()
  })

  it('with a time the calendar stays open and the day is not lost', async () => {
    await mountForm({ date: z.string() }, { date: '2026-12-05T10:30' }, () => [h(DateTimeFormInput, { name: 'date', label: 'date' })])
    await openCalendar()
    await userEvent.click(calendar()!.querySelector('[data-selected]')!)
    await settle()
    expect(calendar()).not.toBeNull()

    await userEvent.click(one('.ui-date-time .ui-date__segment', document))
    await press('0815')
    expect(form.values.date).toBe('2026-12-05T08:15')
  })

  it('a time picked in the calendar goes to the day already typed, not to today', async () => {
    await mountForm({ date: z.string() }, { date: '' }, () => [h(DateTimeFormInput, { name: 'date', label: 'date' })])
    await userEvent.click(segment('day'))
    await press('31122031')
    await openCalendar()
    await userEvent.click(one('.ui-date-time .ui-date__segment', document))
    await press('0815')

    expect(form.values.date).toBe('2031-12-31T08:15')
  })

  const dateTime = () => [h(DateTimeFormInput, { name: 'date', label: 'date', clearable: true }), h('input', { class: 'next' })]
  /** Час у відкритому календарі: набрати з години або з хвилини. */
  const typeTime = async (keys: string, part = 'hour') => {
    await userEvent.click(one(`.ui-date-time [data-reka-time-field-segment="${part}"]`, document))
    await press(keys)
  }
  const closeCalendar = async () => { await userEvent.click(one('.ui-date-time__done', document)); await settle() }

  // Дату в полі ще не дописано, а час уже обирають у календарі.
  const TIME_FIRST: Record<string, { from: string, on: string, keys: string, time: string, sees: string, year: string, saved: string }> = {
    'a short year': { from: '', on: 'day', keys: '311226', time: '0815', sees: '31.12.26,08:15', year: '2026', saved: '2026-12-31T08:15' },
    'no year yet': { from: '', on: 'day', keys: '1503', time: '0815', sees: '15.03.рррр,08:15', year: '2027', saved: '2027-03-15T08:15' },
    'a short year over an old date': { from: '2026-06-30T10:00', on: 'year', keys: '27', time: '08', sees: '30.06.27,08:00', year: '2027', saved: '2027-06-30T08:00' },
  }

  it.each(Object.keys(TIME_FIRST))('a time picked in the calendar over %s stands next to it and waits for the date', async (name) => {
    const { from, on, keys, time, sees, year, saved } = TIME_FIRST[name]
    await mountForm(optional, { date: from }, dateTime)
    await userEvent.click(segment(on))
    await press(keys)
    await openCalendar()
    await typeTime(time)
    await closeCalendar()
    expect(shown()).toBe(sees)
    await save()
    expect(onSave).not.toHaveBeenCalled()
    expect(errors()).toEqual(['допишіть'])
    expect(shown()).toBe(sees)

    await userEvent.click(segment('year'))
    await press(year)
    await save()
    expect(onSave).toHaveBeenCalledWith({ date: saved })
  })

  it('a day picked after such a time takes that time, and the calendar opened again shows it', async () => {
    await mountForm(optional, { date: '' }, dateTime)
    await userEvent.click(segment('day'))
    await press('1503')
    await openCalendar()
    await typeTime('0815')
    await closeCalendar()
    await openCalendar()
    expect(one('.ui-date-time .ui-date__segments', document).innerText.replace(/\s+/g, '')).toBe('08:15')

    const day = calendar()!.querySelector<HTMLElement>('.ui-date-cal__day:not([data-outside-view])')!
    const picked = day.dataset.value!.slice(0, 10)
    await userEvent.click(day)
    await settle()
    expect(form.values.date).toBe(`${picked}T08:15`)
  })

  it('a day picked after hours alone takes them, not midnight', async () => {
    await mountForm(optional, { date: '' }, dateTime)
    await openCalendar()
    await typeTime('08')
    await userEvent.click(calendar()!.querySelector('.ui-date-cal__day:not([data-outside-view])')!)
    await settle()

    expect(form.values.date).toMatch(/T08:00$/)
  })

  it.each([
    ['hours without a day', { from: '', part: 'hour', keys: '08', sees: 'дд.мм.рррр,08:––' }],
    ['minutes erased over a saved time', { from: '2026-06-30T10:30', part: 'minute', keys: '{Backspace}{Backspace}', sees: '30.06.2026,10:––' }],
  ])('%s, left so in the calendar, are not lost: the field is unfinished', async (_, { from, part, keys, sees }) => {
    await mountForm(optional, { date: from }, dateTime)
    await openCalendar()
    await typeTime(keys, part)
    await closeCalendar()
    expect(shown()).toBe(sees)
    await save()

    expect(onSave).not.toHaveBeenCalled()
    expect(errors()).toEqual(['допишіть'])
    expect(shown()).toBe(sees)
  })

  it('the clear button empties a field with erased minutes too', async () => {
    await mountForm(optional, { date: '2026-06-30T10:30' }, dateTime)
    await openCalendar()
    await typeTime('{Backspace}{Backspace}', 'minute')
    await closeCalendar()
    await userEvent.click(one('.ui-date__icon[aria-label="clear"]'))
    await settle()

    expect(shown()).toBe('дд.мм.рррр,––:––')
    await save()
    expect(onSave).toHaveBeenCalledWith({ date: '' })
  })

  it('the calendar stays in place when the highlighted day brings the whole date back', async () => {
    page.style.marginLeft = '300px'
    await mountForm(optional, { date: '2026-06-30T10:00' }, dateTime)
    await userEvent.click(segment('year'))
    await press('27')
    await openCalendar()
    const place = () => { const { left, top } = one('.ui-date-pop', document).getBoundingClientRect(); return [Math.round(left), Math.round(top)] }
    const before = place()
    await userEvent.click(calendar()!.querySelector('[data-selected]')!)
    await settle()

    expect(shown()).toBe('30.06.2026,10:00')
    expect(place()).toEqual(before)
  })

  it('a whole date typed over the old one is taken as typed, and the field is not left on the way', async () => {
    const onBlur = vi.fn()
    app = createApp(defineComponent(() => {
      const value = ref('2026-06-30')
      return () => h(DateInput, { modelValue: value.value, 'onUpdate:modelValue': (next: string) => { value.value = next }, onBlur })
    }))
    app.mount(page)
    await settle()
    await userEvent.click(segment('day'))
    await press('31122031')

    expect(shown()).toBe('31.12.2031')
    expect(onBlur).not.toHaveBeenCalled()
  })

  // Набране ще не дата: у формі старе значення або порожнє.
  const HALF: Record<string, { from: string, on: string, keys: string, sees: string }> = {
    'a short year over an old date': { from: '2026-06-30', on: 'year', keys: '27', sees: '30.06.27' },
    'one digit of the year erased': { from: '2026-06-30', on: 'year', keys: '{Backspace}', sees: '30.06.202' },
    'a new date with a short year': { from: '', on: 'day', keys: '311226', sees: '31.12.26' },
    'only the day and the month': { from: '', on: 'day', keys: '3112', sees: '31.12.рррр' },
  }

  it.each(Object.keys(HALF))('%s: not saved, the text says why, the cursor is in the field', async (name) => {
    const { from, on, keys, sees } = HALF[name]
    await mountForm(optional, { date: from }, date())
    await userEvent.click(segment(on))
    await press(keys)
    expect(shown()).toBe(sees)
    await save()

    expect(onSave).not.toHaveBeenCalled()
    expect(errors()).toEqual(['допишіть'])
    expect(notifyError).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(segment('day'))
    expect(shown()).toBe(sees)
  })

  it('says it already when the person leaves the field, and stops once the date is finished', async () => {
    await mountForm(optional, { date: '2026-06-30' }, () => [...date()(), h('input', { class: 'next' })])
    await userEvent.click(segment('year'))
    await press('27')
    expect(errors()).toEqual([])
    await userEvent.click(one('.next'))
    await settle()
    expect(errors()).toEqual(['допишіть'])

    await userEvent.click(segment('year'))
    await press('2027')
    expect(errors()).toEqual([])
    await save()
    expect(onSave).toHaveBeenCalledWith({ date: '2027-06-30' })
  })

  it.each([
    ['optional', optional],
    ['required', { date: z.string().min(1, 'порожнє') }],
  ])('says nothing while the %s date is still being typed', async (_, schema) => {
    await mountForm(schema, { date: '2026-06-30' }, () => [...date()(), h('input', { class: 'next' })])
    await userEvent.click(segment('day'))
    await press('{Backspace}{Backspace}')
    expect(shown()).toBe('дд.06.2026')
    expect(errors()).toEqual([])

    await press('1')
    expect(errors()).toEqual([])
    await press('{Backspace}')
    await userEvent.click(one('.next'))
    await settle()
    expect(errors()).toEqual(['допишіть'])
  })

  it('a form sent from the keyboard says it with the cursor still in the date', async () => {
    await mountForm(optional, { date: '2026-06-30' }, date())
    await userEvent.click(segment('year'))
    await press('27')
    one<HTMLFormElement>('form').requestSubmit()
    await settle()

    expect(onSave).not.toHaveBeenCalled()
    expect(errors()).toEqual(['допишіть'])
  })

  it('a required half-typed date is not called empty', async () => {
    await mountForm({ date: z.string().min(1, 'порожнє') }, { date: '' }, date())
    await userEvent.click(segment('day'))
    await press('3112')
    await save()

    expect(errors()).toEqual(['допишіть'])
  })

  it('without its own label the text is the one of a required field', async () => {
    const { labels, ...config } = SharedConfig.get()
    SharedConfig.configure({ ...config, labels: { ...labels, dateUnfinished: undefined } })
    await mountForm(optional, { date: '' }, date())
    await userEvent.click(segment('day'))
    await press('3112')
    await save()

    expect(errors()).toEqual(['обовʼязкове'])
  })

  it.each([
    ['the clear button', async () => { await userEvent.click(one('.ui-date__icon[aria-label="clear"]')) }],
    ['another value from the form', async () => { form.setFieldValue('date', '2026-01-02') }],
  ])('nothing is left unfinished after %s', async (_, act) => {
    await mountForm(optional, { date: '2026-06-30' }, date())
    await userEvent.click(segment('year'))
    await press('27')
    await act()
    await settle()
    await save()

    expect(errors()).toEqual([])
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('the highlighted day clicked over a short year brings the whole date back', async () => {
    await mountForm(optional, { date: '2026-06-30' }, date())
    await userEvent.click(segment('year'))
    await press('27')
    await openCalendar()
    await userEvent.click(calendar()!.querySelector('[data-selected]')!)
    await settle()

    expect(shown()).toBe('30.06.2026')
    await save()
    expect(onSave).toHaveBeenCalledWith({ date: '2026-06-30' })
  })

  it('hours without minutes are not saved as an empty time', async () => {
    await mountForm({ time: z.string().nullish() }, { time: '' }, () => [h(TimeFormInput, { name: 'time', label: 'time' })])
    await userEvent.click(segment('hour'))
    await press('08')
    await save()

    expect(onSave).not.toHaveBeenCalled()
    expect(errors()).toEqual(['допишіть'])
  })

  it('the last allowed day stays allowed with a time in it', async () => {
    await mountForm({ date: z.string() }, { date: '2026-12-28T14:30' }, () => [h(DateTimeFormInput, { name: 'date', label: 'date', min: '2026-12-10', max: '2026-12-28' })])
    await openCalendar()

    const isOff = (day: string) => calendar()!.querySelector(`[data-value^="2026-12-${day}"]`)!.hasAttribute('data-disabled')
    expect(['09', '10', '28', '29'].map(isOff)).toEqual([true, false, false, true])
    expect(one('.ui-date__field').hasAttribute('data-invalid')).toBe(false)
  })
})

describe('a list opened in a window', () => {
  it('does not move the window: the page keeps its scrollbar', async () => {
    const tall = document.createElement('div')
    tall.style.height = '3000px'
    document.body.append(tall)
    app = createApp(() => h(ModalOverlay, { id: 'w', labelledby: 't' }, () => h('div', { class: 'modal', style: 'width: 300px' }, h(UiSelect, { modelValue: null, items: [{ value: 'a', title: 'A' }] }))))
    app.mount(page)
    await settle()
    const left = () => one('.modal', document).getBoundingClientRect().left
    const before = left()
    // Без смуги прокрутки зсуву не буде з будь-яким кодом, і тест нічого не доведе.
    expect(window.innerWidth).toBeGreaterThan(document.documentElement.clientWidth)

    await userEvent.click(one('.ui-select', document))
    await settle()
    expect(document.querySelector('.ui-select__content')).not.toBeNull()
    expect(left()).toBe(before)

    await userEvent.click(one('.ui-select__item', document))
    await settle()
    expect(left()).toBe(before)
    tall.remove()
  })
})

describe('відмова, якої немає під чим показати', () => {
  const nameField = () => h(SmartField, { name: 'name', label: 'Name' }, { default: ({ field }: any) => h('input', field) })
  const refuse = () => {
    const error = new AppError(422, 'http')
    error.problem = ApiProblemHelper.parse({ code: 'VALIDATION_FAILED', errors: [{ code: 'VALIDATION_FAILED', field: 'hidden' }] }, 422)
    throw error
  }
  const toasts = () => [...document.querySelectorAll('[data-sonner-toast]:not([data-removed="true"])')].map(el => el.textContent!.trim())
  const later = () => new Promise(resolve => setTimeout(resolve, 600))

  it('та сама відмова одразу після закритого тосту — знову з текстом, але не стосом', async () => {
    SharedConfig.configure({ ...SharedConfig.get(), notifyError: (text: string, { id }: { id: string }) => { toast.error(text, { id }) } } as never)
    onSave.mockImplementation(refuse)
    const host = document.createElement('div')
    document.body.append(host)
    const toaster = createApp(UiToaster)
    toaster.mount(host)
    try {
      await mountForm({ name: z.string(), hidden: z.string() }, { name: 'x', hidden: 'y' }, () => [nameField()])
      await save()
      await later()
      await vi.waitFor(() => expect(toasts()).toHaveLength(1))

      document.querySelector<HTMLElement>('[data-sonner-toast] [data-close-button]')!.click()
      await save()
      await later()
      await vi.waitFor(() => expect(toasts()).toHaveLength(1))

      await save()
      await later()
      await vi.waitFor(() => expect(toasts()).toHaveLength(1))
    } finally {
      toaster.unmount()
      host.remove()
    }
  })

  it('курсор повертається на «Зберегти», а не губиться', async () => {
    onSave.mockImplementation(refuse)
    await mountForm({ name: z.string(), hidden: z.string() }, { name: 'x', hidden: 'y' }, () => [nameField()])
    one<HTMLButtonElement>('.save').focus()
    // Кнопка кита на час запиту вимкнена — браузер знімає з неї фокус.
    const submit = page.querySelector('form')!.requestSubmit()
    one<HTMLButtonElement>('.save').blur()
    await submit
    await settle()

    expect(document.activeElement).toBe(one('.save'))
  })
})
