// @vitest-environment jsdom
// Таблиця з docs/forms.md: що сталось × що бачить людина. Справжні поля ядра, справжній vee-validate.
// Курсор, набір дат і розкладку перевіряє справжній браузер: tests/browser/forms.test.ts.

import { CanceledError } from 'axios'
import { Field, useField } from 'vee-validate'
import { createApp, defineComponent, h, nextTick, reactive, type App, type VNode } from 'vue'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { AppError } from '../../src/api/errors'
import { ApiProblemHelper } from '../../src/api/errors/apiProblem'
import UiButton from '../../src/components/ui/UiButton.vue'
import CheckboxFormInput from '../../src/components/ui/inputs/CheckboxFormInput.vue'
import DateRangeFormInput from '../../src/components/ui/inputs/DateRangeFormInput.vue'
import RadioSegmentFormInput from '../../src/components/ui/inputs/RadioSegmentFormInput.vue'
import SmartField from '../../src/components/ui/inputs/SmartField.vue'
import { useAppFieldArray, useAppForm } from '../../src/composables/useAppForm'
import { useFormField } from '../../src/composables/useFormField'
import { SharedConfig } from '../../src/config'
import { handleApiError } from '../../src/errors/useHandleError'

const notifyError = vi.fn()

function configure(labels: Record<string, unknown> = {}): void {
  SharedConfig.configure({
    labels: { required: 'required', dateFrom: 'from', dateTo: 'to', dateLocale: 'uk-UA', ...labels },
    link: { component: 'a', prop: 'href' },
    notifyError,
    errors: {
      codes: { VALIDATION_FAILED: 'check the fields', CONFLICT: 'already changed' },
      byStatus: {},
      serverError: 'server broke',
      timeout: 'too slow',
      fallback: 'something went wrong',
      rule: (entry: { field?: string }) => `server: ${entry.field}`,
    },
  } as never)
}

function refusal(status: number, ...fields: string[]): AppError {
  const error = new AppError(status, 'http error')
  const code = status === 422 ? 'VALIDATION_FAILED' : 'CONFLICT'
  error.problem = ApiProblemHelper.parse({ code, errors: fields.map(field => ({ code, field })) }, status)
  return error
}

let app: App | null = null
let page: HTMLElement

// 5 мс збирає перевірки vee-validate, далі — оновлення екрана.
const settle = async () => {
  await new Promise(resolve => setTimeout(resolve, 30))
  for (let i = 0; i < 3; i++) await nextTick()
}

/** Усе, що людина може прочитати про відмову: текст під полями, на кнопці й тостом. */
const texts = () => [
  ...[...page.querySelectorAll('.ui-error, .ui-btn__bubble')].map(el => el.textContent!.trim()),
  ...notifyError.mock.calls.map(([text]) => text as string),
]

const input = (name: string, props: object = {}) =>
  h(SmartField, { name, label: name, ...props }, { default: ({ field }: any) => h('input', field) })

interface Stand { form: ReturnType<typeof useAppForm<any>>, state: { isShown: boolean }, save(): Promise<void> }

async function mountForm(options: {
  schema: z.ZodTypeAny
  values: Record<string, unknown>
  fields: (stand: Stand) => (VNode | null)[]
  onSave?: (values: any) => Promise<unknown> | unknown
  config?: object
  setup?: () => void
}): Promise<Stand> {
  const stand = { state: reactive({ isShown: true }) } as Stand
  app = createApp(defineComponent(() => {
    stand.form = useAppForm(options.schema, { initialValues: options.values, ...options.config } as never)
    options.setup?.()
    const submit = stand.form.handleSubmit(async values => options.onSave?.(values))
    stand.save = async () => { await submit({ target: page.querySelector('form') } as never); await settle() }
    return () => h('form', [...options.fields(stand), h(UiButton, { type: 'submit' }, () => 'Save')])
  }))
  app.mount(page)
  await settle()
  return stand
}

beforeAll(() => { Element.prototype.scrollIntoView = () => undefined })

beforeEach(() => {
  configure()
  page = document.createElement('div')
  document.body.append(page)
})

afterEach(() => {
  app?.unmount()
  app = null
  page.remove()
  notifyError.mockReset()
  vi.restoreAllMocks()
})

describe('a field hidden by v-if', () => {
  const schema = z.object({ owner: z.string(), category: z.enum(['new', 'old']) })
  const fields = ({ state }: Stand) => [input('owner'), state.isShown ? input('category') : null]

  it('keeps its value, and the form saves', async () => {
    const onSave = vi.fn()
    const stand = await mountForm({ schema, values: { owner: 'driver', category: 'old' }, fields, onSave })
    stand.state.isShown = false
    await settle()
    await stand.save()

    expect(onSave).toHaveBeenCalledWith({ owner: 'driver', category: 'old' })
  })

  it('shows the kept value when it comes back', async () => {
    const stand = await mountForm({ schema, values: { owner: 'driver', category: 'old' }, fields })
    stand.state.isShown = false
    await settle()
    stand.state.isShown = true
    await settle()

    expect([...page.querySelectorAll('input')].map(el => el.value)).toEqual(['driver', 'old'])
    expect(stand.form.meta.value.dirty).toBe(false)
  })

  it('loses the value only when the form asks for it', async () => {
    const onSave = vi.fn()
    const loose = z.object({ owner: z.string(), category: z.string().optional() })
    const stand = await mountForm({ schema: loose, values: { owner: 'driver', category: 'old' }, fields, onSave, config: { keepValuesOnUnmount: false } })
    stand.state.isShown = false
    await settle()
    await stand.save()

    expect(onSave).toHaveBeenCalledWith({ owner: 'driver' })
  })

  it('keeps hidden rows, and a removed row does not come back', async () => {
    const onSave = vi.fn()
    let rows!: ReturnType<typeof useAppFieldArray<{ from: string }>>
    const stand = await mountForm({
      schema: z.object({ rows: z.array(z.object({ from: z.string() })) }),
      values: { rows: [{ from: '1' }, { from: '2' }, { from: '3' }] },
      setup: () => { rows = useAppFieldArray('rows') },
      fields: ({ state }) => state.isShown ? rows.fields.value.map((row, index) => h('div', { key: row.key }, [input(`rows[${index}].from`)])) : [],
      onSave,
    })
    rows.remove(1)
    await settle()
    stand.state.isShown = false
    await settle()
    await stand.save()

    expect(onSave).toHaveBeenCalledWith({ rows: [{ from: '1' }, { from: '3' }] })
  })
})

// Поле × звідки відмова. Завжди рівно один видимий текст: ні мовчання, ні того самого двічі.
const FIELDS: Record<string, { path: string, schema: z.ZodTypeAny, value: unknown, valid: unknown, draw: () => VNode | null }> = {
  'text': { path: 'field', schema: z.string().min(1, 'schema'), value: '', valid: 'x', draw: () => input('field') },
  'checkbox': { path: 'field', schema: z.boolean().refine(Boolean, 'schema'), value: false, valid: true, draw: () => h(CheckboxFormInput, { name: 'field', label: 'agree' }) },
  'radio': {
    path: 'field', schema: z.string().min(1, 'schema'), value: '', valid: 'a',
    draw: () => h(RadioSegmentFormInput as never, { name: 'field', label: 'kind', items: [{ id: 'a', value: 'a', title: 'A' }] }),
  },
  'range': {
    path: 'field.end', schema: z.object({ start: z.date(), end: z.date().max(new Date(2026, 1, 1), 'schema') }),
    value: { start: new Date(2026, 0, 1), end: new Date(2026, 5, 1) }, valid: { start: new Date(2026, 0, 1), end: new Date(2026, 0, 2) },
    draw: () => h(DateRangeFormInput, { label: 'period', startPath: 'field.start', endPath: 'field.end' }),
  },
  'array row': {
    path: 'field[1].name', schema: z.array(z.object({ name: z.string().min(1, 'schema') })),
    value: [{ name: 'a' }, { name: '' }], valid: [{ name: 'a' }, { name: 'b' }], draw: () => input('field[1].name'),
  },
  'hidden': { path: 'field', schema: z.string().min(1, 'schema'), value: '', valid: 'x', draw: () => null },
}

describe('a refused save leaves exactly one visible text', () => {
  const mounted = (field: (typeof FIELDS)[string], value: unknown, onSave?: () => unknown) => mountForm({
    schema: z.object({ field: field.schema }), values: { field: value }, fields: () => [field.draw()], onSave, config: { errorPaths: () => ({ map: { sent: field.path } }) },
  })

  it.each(Object.keys(FIELDS))('the schema refuses: %s', async (name) => {
    const onSave = vi.fn()
    const stand = await mounted(FIELDS[name], FIELDS[name].value, onSave)
    await stand.save()

    expect(onSave).not.toHaveBeenCalled()
    expect(texts()).toEqual(['schema'])
  })

  // Мутація з onError і без нього: у першому випадку про відмову вже повідомили, і другий тост зайвий.
  const reports = { 'the mutation reports it too': true, 'nobody else reports it': false }
  const cases = Object.keys(FIELDS).flatMap(name => Object.entries(reports).map(([title, isReported]) => ({ name, title, isReported })))

  it.each(cases)('the server refuses the field: $name, $title', async ({ name, isReported }) => {
    const stand = await mounted(FIELDS[name], FIELDS[name].valid, () => {
      const error = refusal(422, 'sent')
      if (isReported) handleApiError(error)
      throw error
    })
    await stand.save()

    expect(texts()).toEqual(['server: sent'])
    // Поле на екрані — текст під ним, навіть коли це рядок масиву, якого серед ключів схеми немає.
    expect(notifyError).toHaveBeenCalledTimes(name === 'hidden' ? 1 : 0)
  })

  it.each([
    ['a field the form does not have', () => refusal(422, 'unknown'), 'server: unknown'],
    ['the whole form', () => refusal(409), 'already changed'],
    ['a bug in our own code', () => new TypeError('undefined is not a function'), 'something went wrong'],
  ])('%s', async (_, make, text) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const isReported of [true, false]) {
      notifyError.mockClear()
      log.mockClear()
      const error = make()
      const stand = await mounted(FIELDS.text, 'x', () => {
        if (isReported) handleApiError(error)
        throw error
      })
      await stand.save()

      expect(texts()).toEqual([text])
      // Баг у коді лишається в консолі, відмова бека — ні.
      expect(log.mock.calls.filter(call => call.includes(error))).toHaveLength(error instanceof TypeError ? 1 : 0)
      expect(stand.form.isSubmitting.value).toBe(false)
      app!.unmount()
    }
  })

  it('stays silent when the request was cancelled', async () => {
    configure({ submitFailed: 'failed' })
    const stand = await mounted(FIELDS.text, 'x', () => { throw new CanceledError() })
    await stand.save()

    expect(texts()).toEqual([])
    expect(page.querySelector('.ui-btn__failed-text')).toBeNull()
  })

  it('names a refusal that fits the form only in part once, not twice', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const stand = await mountForm({
      schema: z.object({ shown: z.string(), hidden: z.string() }), values: { shown: 'x', hidden: 'x' }, fields: () => [input('shown')],
      onSave: () => { throw refusal(422, 'hidden', 'unknown') },
    })
    await stand.save()

    expect(texts()).toEqual(['check the fields'])
  })

  // Відмова не про поле, але сабміт знає, про яке вона, і сам ставить під нього текст.
  it.each([403, 409, 422])('goes to the field the submit marked itself: %i', async (status) => {
    const stand = await mountForm({
      schema: z.object({ a: z.string(), b: z.string() }), values: { a: 'x', b: 'x' }, fields: () => [input('a'), input('b')],
      onSave: () => { stand.form.setFieldError('b', 'not allowed'); throw refusal(status) },
    })
    await stand.save()

    expect(texts()).toContain('not allowed')
    expect(document.activeElement).toBe(page.querySelector('input[name="b"]'))
  })

  it('says it on the submit button when the project has the short word', async () => {
    configure({ submitFailed: 'failed' })
    const stand = await mounted(FIELDS.hidden, '')
    await stand.save()

    expect(notifyError).not.toHaveBeenCalled()
    expect(page.querySelector('.ui-btn__failed-text')!.textContent).toBe('failed')
    expect(texts()).toEqual(['schema'])
  })
})

describe('what counts as seen', () => {
  const schema = z.object({ a: z.string().min(1, 'fill a'), b: z.string().min(1, 'fill b') })
  const values = { a: '', b: '' }

  it('names both: the text under the shown field and a toast for the hidden one', async () => {
    const stand = await mountForm({ schema, values, fields: () => [input('a')] })
    await stand.save()

    expect(texts()).toEqual(['fill a', 'fill b'])
  })

  it('a field drawn by the project shows its own error: no second text', async () => {
    const own = h(Field, { name: 'a' }, { default: ({ errors }: any) => errors.map((text: string) => h('p', { class: 'ui-errors' }, [h('span', { class: 'ui-error' }, `A: ${text}`)])) })
    const stand = await mountForm({ schema: z.object({ a: schema.shape.a }), values, fields: () => [own] })
    await stand.save()

    expect(texts()).toEqual(['A: fill a'])
  })

  it('a project field that says it is on screen keeps its text wherever it draws it', async () => {
    const Own = defineComponent({
      props: { name: { type: String, required: true } },
      setup(props) {
        const { errorMessage } = useField(() => props.name)
        useFormField(() => props.name)
        return () => h('p', errorMessage.value)
      },
    })
    const stand = await mountForm({ schema, values, fields: ({ state }) => [state.isShown ? h(Own, { name: 'a' }) : null, input('b')] })
    await stand.save()
    expect(page.querySelector('p')!.textContent).toBe('fill a')
    expect(texts()).toEqual(['fill b'])

    stand.state.isShown = false
    await settle()
    await stand.save()
    expect(texts()).toEqual(['fill b', 'fill a'])
  })

  it('the same text under another field does not cover the hidden one', async () => {
    const same = z.object({ a: z.string().min(1, 'fill it'), b: z.string().min(1, 'fill it') })
    const stand = await mountForm({ schema: same, values, fields: () => [input('a')] })
    await stand.save()

    expect(texts()).toEqual(['fill it', 'fill it'])
  })

  it('a visible radio with the same text does not cover the hidden field either', async () => {
    const same = z.object({ a: z.string().min(1, 'fill it'), b: z.string().min(1, 'fill it') })
    const radio = h(RadioSegmentFormInput as never, { name: 'a', label: 'a', items: [{ id: 'a', value: 'a', title: 'A' }] })
    const stand = await mountForm({ schema: same, values, fields: () => [radio] })
    await stand.save()

    expect(texts()).toEqual(['fill it', 'fill it'])
  })

  it('the error of a hidden field does not land under a neighbour whose name begins the same', async () => {
    const volume = z.object({ volume: z.string(), volume_from: z.string().min(1, 'fill volume_from') })
    const stand = await mountForm({ schema: volume, values: { volume: 'x', volume_from: '' }, fields: () => [input('volume')] })
    await stand.save()
    expect(page.querySelector('.ui-error')).toBeNull()
    expect(texts()).toEqual(['fill volume_from'])

    // І наступна перевірка форми його туди не кладе.
    await stand.form.validate()
    await settle()
    expect(page.querySelector('.ui-error')).toBeNull()
  })

  it('the error inside an object stays under the one field that edits all of it', async () => {
    const schema = z.object({ price: z.object({ amount: z.string().min(1, 'fill amount') }) })
    const stand = await mountForm({ schema, values: { price: { amount: '' } }, fields: () => [input('price')] })
    await stand.save()

    expect(page.querySelector('.ui-error')!.textContent).toBe('fill amount')
    expect(texts()).toEqual(['fill amount'])
  })

  it('a field that appears because of the error shows it itself', async () => {
    const stand = await mountForm({
      schema: z.object({ a: z.string(), b: schema.shape.b }), values,
      fields: ({ form, state }) => [input('a'), form.submitCount.value > 0 && (state.isShown || form.errors.value.b) ? input('b') : null],
    })
    await stand.save()

    expect(texts()).toEqual(['fill b'])
  })

  it('a list of all the schema keys does not cover a hidden one', async () => {
    const config = { errorPaths: () => ({ fieldPaths: ['a', 'b'] }) }
    const stand = await mountForm({ schema, values, fields: () => [input('a')], config })
    await stand.save()
    expect(texts()).toEqual(['fill a', 'fill b'])
  })

  it('the list and the map add to the known fields and do not replace them', async () => {
    const config = { errorPaths: () => ({ fieldPaths: ['files[0]'], map: { alpha: 'a' } }) }
    const onSave = () => { throw refusal(422, 'alpha') }
    const stand = await mountForm({ schema: z.object({ a: z.string(), b: z.string() }), values: { a: '1', b: '2' }, fields: () => [input('a')], config, onSave })
    await stand.save()
    expect(texts()).toEqual(['server: alpha'])
    expect(notifyError).not.toHaveBeenCalled()
  })

  it('trusts the rows the project named, but never leaves the person without any text', async () => {
    const config = { errorPaths: () => ({ fieldPaths: ['rows[1].x'] }) }
    const onSave = () => { throw refusal(422, 'a', 'rows.1.x') }
    const free = { schema: z.object({ a: z.string(), b: z.string() }), values: { a: '1', b: '2' } }
    const both = await mountForm({ ...free, fields: () => [input('a')], config, onSave })
    await both.save()
    expect(texts()).toEqual(['server: a'])
    app!.unmount()
    notifyError.mockReset()

    const alone = await mountForm({ schema: z.object({ b: schema.shape.b }), values, fields: () => [], config })
    await alone.save()
    expect(texts()).toEqual(['fill b'])
  })

  it('one field shows one error, the first', async () => {
    const strict = z.object({ a: z.string().min(1, 'empty').regex(/\d/, 'needs a digit'), b: z.string().min(1, 'choose').regex(/\d/, 'wrong') })
    const stand = await mountForm({
      schema: strict, values,
      fields: () => [input('a'), h(RadioSegmentFormInput as never, { name: 'b', label: 'b', items: [{ id: 'a', value: 'a', title: 'A' }] })],
    })
    await stand.save()

    expect(texts()).toEqual(['empty', 'choose'])
  })
})
