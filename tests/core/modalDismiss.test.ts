// @vitest-environment jsdom
// Таблиця з docs/modals.md: стан вікна × спосіб закрити. Кожна клітинка — тест на справжніх компонентах ядра.

import { createApp, defineComponent, h, nextTick, ref, type App } from 'vue'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import ConfirmModal from '../../src/components/modals/ConfirmModal.vue'
import GlobalModals from '../../src/components/modals/GlobalModals.vue'
import ModalCard from '../../src/components/modals/ModalCard.vue'
import { TableTextState } from '../../src/components/tables/tableText'
import UiPopover from '../../src/components/ui/UiPopover.vue'
import UiSelect from '../../src/components/ui/UiSelect.vue'
import TimeInput from '../../src/components/ui/inputs/low-level/TimeInput.vue'
import DateInput from '../../src/components/ui/inputs/low-level/DateInput.vue'
import { useConfirm } from '../../src/composables/useConfirm'
import { useMyForm } from '../../src/composables/useMyForm'
import { SharedConfig } from '../../src/config'
import { ModalsHelper, useCurrentModal, useModalCloseBlocker, type UntypedModalService } from '../../src/plugins/modals.plugin'

const settle = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise(resolve => setTimeout(resolve, 5))
}

let app: App
let page: HTMLElement
let service: UntypedModalService
let request: { resolve: () => void, reject: () => void }
let isUploading = ref(false)
let hasConfirmModal = true

/** Форма, як у проєктах: useMyForm, поля кита, «Зберегти», «Скасувати», ще одне вікно з форми. */
const FormModal = defineComponent({
  props: { title: { type: String, default: 'Form' } },
  setup(props) {
    const { close, resolve } = useCurrentModal<string>()
    const confirm = useConfirm(service)
    const form = useMyForm(z.object({ name: z.string() }), { initialValues: { name: '' } })
    const date = ref<string | null>('2026-12-28')
    useModalCloseBlocker(() => isUploading.value)

    const submit = form.handleSubmit(async () => {
      await new Promise<void>((ok, fail) => { request = { resolve: ok, reject: () => fail(new Error('500')) } })
      resolve('saved')
    })

    return () => h(ModalCard, { form: true, title: props.title, onClose: () => close(), onSubmit: () => void submit().catch(() => undefined) }, {
      default: () => [
        h('input', { class: 'name', value: form.values.name, onInput: (e: Event) => form.setFieldValue('name', (e.target as HTMLInputElement).value) }),
        h(UiSelect, { id: 'select', modelValue: null, items: [{ value: 'a', title: 'A' }] }),
        h(DateInput, { modelValue: date.value, 'onUpdate:modelValue': (value: string | null) => { date.value = value } } as never),
        h(UiPopover, null, { trigger: () => h('button', { type: 'button', class: 'more' }, 'More'), default: () => h('p', 'panel') }),
        h('div', { class: 'empty-date' }, h(DateInput, { modelValue: '' })),
        h('div', { class: 'empty-time' }, h(TimeInput, { modelValue: '' })),
        h('button', { type: 'button', class: 'direct', onClick: () => void service.show('form', { props: { title: 'Direct' } } as never) }, 'Direct'),
        h('input', { class: 'inline', onKeydown: (e: KeyboardEvent) => { if (e.key === 'Escape') e.stopPropagation() } }),
        h('button', { type: 'button', class: 'nested', onClick: () => void confirm({ title: 'Nested' }) }, 'Nested'),
      ],
      footer: () => [
        h('button', { type: 'button', class: 'cancel', onClick: () => close() }, 'Cancel'),
        h('button', { type: 'submit', class: 'save' }, 'Save'),
      ],
    })
  },
})

beforeAll(() => {
  SharedConfig.configure({ labels: { close: 'x', cancel: 'Cancel', yes: 'Yes', no: 'No', dateLocale: 'uk-UA' }, selectInput: 'kit', dateInput: 'kit' } as never)
  Element.prototype.scrollIntoView = () => undefined
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.releasePointerCapture = () => undefined
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never
  globalThis.CSS ??= {} as never
  CSS.escape ??= (value: string) => value.replace(/[^\w-]/g, char => `\\${char}`)
})

beforeEach(async () => {
  isUploading = ref(false)
  hasConfirmModal = true
  vi.spyOn(window, 'confirm').mockReturnValue(false)
  service = ModalsHelper.createService({ form: FormModal, confirm: ConfirmModal } as never, {
    confirmDiscard: () => hasConfirmModal
      ? service.show('confirm', { props: { title: 'Discard?', confirmText: 'Discard' } } as never).wait.then(answer => answer === true)
      : window.confirm('Discard?'),
  }) as unknown as UntypedModalService
  page = document.createElement('div')
  document.body.append(page)
  app = createApp({
    setup: () => () => [
      h('button', { class: 'opener' }, 'Open'),
      h(UiPopover, null, { trigger: () => h('button', { class: 'page-popover' }, 'Page'), default: () => h('p', 'page panel') }),
      h(GlobalModals, { service }),
    ],
  })
  app.mount(page)
  await settle()
})

afterEach(() => {
  for (const modal of [...service.stack.value]) modal.resolve(undefined)
  app.unmount()
  page.remove()
  document.body.replaceChildren()
  TableTextState.close()
  vi.restoreAllMocks()
})

const windows = () => service.stack.value.map(modal => modal.props.title)
const topBlock = () => document.getElementById(service.stack.value.at(-1)!.id)!
const find = <T extends HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)!
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
const button = (text: string) => [...topBlock().querySelectorAll('button')].find(el => el.textContent?.trim() === text)!

async function open(title = 'Form') {
  const shown = service.show('form', { props: { title } } as never)
  await settle()
  return shown
}
async function type(value = 'x') {
  const input = find<HTMLInputElement>('.name', topBlock())
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await settle()
}
async function esc(target: Element = document.activeElement ?? document.body, init: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }))
  await settle()
}

const WAYS = {
  'Esc': () => esc(),
  'cross': async () => { click(topBlock().querySelector('.modal__header button')!); await settle() },
  'Cancel': async () => { click(button('Cancel')); await settle() },
  'click outside': async () => { click(topBlock()); await settle() },
  'browser Back': async () => { window.dispatchEvent(new PopStateEvent('popstate')); await settle() },
  'close()': async () => { void service.stack.value.at(-1)!.close(); await settle() },
}
type Way = keyof typeof WAYS

const save = async () => { click(button('Save')); await settle() }

/** Стан → як у нього потрапити. */
const STATES = {
  'clean form': async () => { await open() },
  'changed form': async () => { await open(); await type() },
  'saving': async () => { await open(); await type(); await save() },
  'saving, no answer for long': async () => { await STATES.saving(); const now = Date.now(); vi.spyOn(Date, 'now').mockReturnValue(now + 6000) },
  'saving failed': async () => { await open(); await type(); await save(); request.reject(); await settle() },
  'blocked by an upload': async () => { await open(); await type(); isUploading.value = true },
  'question open': async () => { await open(); await type(); await esc() },
  'nested window over a changed form': async () => { await open(); await type(); click(find('.nested', topBlock())); await settle() },
} satisfies Record<string, () => Promise<void>>
type State = keyof typeof STATES

const CLOSED: string[] = [], STAYS = ['Form'], ASKS = ['Form', 'Discard?'], NESTED = ['Form', 'Nested']

/** Очікувані вікна після дії. */
const TABLE: Record<State, Record<Way, string[]>> = {
  'clean form': { 'Esc': CLOSED, 'cross': CLOSED, 'Cancel': CLOSED, 'click outside': STAYS, 'browser Back': CLOSED, 'close()': CLOSED },
  'changed form': { 'Esc': ASKS, 'cross': ASKS, 'Cancel': ASKS, 'click outside': STAYS, 'browser Back': ASKS, 'close()': ASKS },
  'saving': { 'Esc': STAYS, 'cross': STAYS, 'Cancel': STAYS, 'click outside': STAYS, 'browser Back': STAYS, 'close()': STAYS },
  'saving, no answer for long': { 'Esc': ASKS, 'cross': ASKS, 'Cancel': ASKS, 'click outside': STAYS, 'browser Back': ASKS, 'close()': ASKS },
  'saving failed': { 'Esc': ASKS, 'cross': ASKS, 'Cancel': ASKS, 'click outside': STAYS, 'browser Back': ASKS, 'close()': ASKS },
  'blocked by an upload': { 'Esc': STAYS, 'cross': STAYS, 'Cancel': STAYS, 'click outside': STAYS, 'browser Back': STAYS, 'close()': STAYS },
  'question open': { 'Esc': STAYS, 'cross': STAYS, 'Cancel': STAYS, 'click outside': ASKS, 'browser Back': ASKS, 'close()': STAYS },
  'nested window over a changed form': { 'Esc': STAYS, 'cross': STAYS, 'Cancel': STAYS, 'click outside': NESTED, 'browser Back': ASKS, 'close()': STAYS },
}

describe.each(Object.keys(TABLE) as State[])('%s', (state) => {
  it.each(Object.keys(WAYS) as Way[])('%s', async (way) => {
    await STATES[state]()
    await WAYS[way]()
    expect(windows()).toEqual(TABLE[state][way])
    // Введене не губиться, поки вікно відкрите.
    if (windows().length && state !== 'clean form') expect(find<HTMLInputElement>('.name').value).toBe('x')
  })

  it('saved (resolve): closes everything the form has opened, asks nothing', async () => {
    await STATES[state]()
    service.stack.value[0].resolve('saved')
    await settle()
    expect(windows()).toEqual([])
  })
})

describe('after the answer', () => {
  it('"Discard" closes the form', async () => {
    await STATES['question open']()
    click(button('Discard'))
    await settle()
    expect(windows()).toEqual([])
  })

  it('Esc during saving neither asks nor stops the form from closing once saved', async () => {
    await STATES.saving()
    await esc()
    await esc()
    request.resolve()
    await settle()
    expect(windows()).toEqual([])
  })

  it('an already closed form ignores everything', async () => {
    const { modal } = await open()
    await type()
    modal.resolve('saved')
    void modal.close()
    await esc()
    expect(windows()).toEqual([])
  })

  it('focus returns to the button that opened the form, also when the question went away with it', async () => {
    find('.opener').focus()
    await STATES['question open']()
    service.stack.value[0].resolve('saved')
    await settle()
    expect(document.activeElement).toBe(find('.opener'))
  })
})

describe('a window opened from the form directly', () => {
  const openDuringSaving = async () => {
    find('.opener').focus()
    await STATES.saving()
    click(find('.direct', topBlock()))
    await settle()
  }

  it('lives on its own when the form is saved: keeps input, closes by its own rules', async () => {
    await openDuringSaving()
    expect(windows()).toEqual(['Form', 'Direct'])
    await type('y')
    request.resolve()
    await settle()
    expect(windows()).toEqual(['Direct'])
    expect(find<HTMLInputElement>('.name', topBlock()).value).toBe('y')

    await esc()
    expect(windows()).toEqual(['Direct', 'Discard?'])
    click(button('Discard'))
    await settle()
    expect(windows()).toEqual([])
    expect(document.activeElement).toBe(find('.opener'))
  })

  it('Esc closes it and leaves the saving form', async () => {
    await openDuringSaving()
    await esc()
    expect(windows()).toEqual(['Form'])
    request.resolve()
    await settle()
    expect(windows()).toEqual([])
  })
})

describe('no answer from the server', () => {
  it('"Discard" closes the form, a late answer brings nothing back', async () => {
    await STATES['saving, no answer for long']()
    await esc()
    click(button('Discard'))
    await settle()
    expect(windows()).toEqual([])
    request.resolve()
    await settle()
    expect(windows()).toEqual([])
  })

  it('an answer that comes while asking closes both', async () => {
    await STATES['saving, no answer for long']()
    await esc()
    expect(windows()).toEqual(ASKS)
    request.resolve()
    await settle()
    expect(windows()).toEqual([])
  })
})

describe('a date or time typed halfway', () => {
  const press = async (selector: string, key: string) => {
    const segment = find(selector)
    segment.focus()
    segment.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    await settle()
  }

  it.each([['day', '.empty-date [data-reka-date-field-segment="day"]'], ['hour', '.empty-time [data-reka-time-field-segment="hour"]']])('only the %s: Esc asks', async (_part, selector) => {
    await open()
    await press(selector, '1')
    expect(find(selector).textContent).toContain('1')
    await esc()
    expect(windows()).toEqual(ASKS)
  })
})

describe('something is open inside the window', () => {
  const lists = {
    'select': async () => {
      find('#select').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      await settle()
    },
    'calendar': async () => { click(find('.ui-date button')); await settle() },
    'popover': async () => { click(find('.more')); await settle() },
  }
  const openPoppers = () => document.querySelectorAll('[data-reka-popper-content-wrapper] > [data-state="open"]').length

  it.each(Object.keys(lists) as (keyof typeof lists)[])('Esc closes the %s first and the window second', async (name) => {
    await open()
    await lists[name]()
    expect(openPoppers()).toBe(1)

    await esc()
    expect(openPoppers()).toBe(0)
    expect(windows()).toEqual(['Form'])

    await esc()
    expect(windows()).toEqual([])
  })

  it.each(Object.keys(lists) as (keyof typeof lists)[])('Back closes the window together with the %s', async (name) => {
    await open()
    await lists[name]()
    await WAYS['browser Back']()
    expect(windows()).toEqual([])
    expect(openPoppers()).toBe(0)
  })

  it('a hint is not a list: Esc closes the window', async () => {
    await open()
    const hint = document.createElement('div')
    hint.setAttribute('data-reka-popper-content-wrapper', '')
    hint.innerHTML = '<div data-state="instant-open"><span role="tooltip">hint</span></div>'
    document.body.append(hint)
    await esc()
    expect(windows()).toEqual([])
  })

  it('a list that is fading out does not take Esc', async () => {
    await open()
    const list = document.createElement('div')
    list.setAttribute('data-reka-popper-content-wrapper', '')
    list.innerHTML = '<div data-state="closed"></div>'
    document.body.append(list)
    await esc()
    expect(windows()).toEqual([])
  })

  it('a popover left open on the page under the window does not take Esc', async () => {
    click(find('.page-popover'))
    await settle()
    const id = find('[data-reka-popper-content-wrapper] > [data-state="open"]').id
    expect(find(`[aria-controls="${id}"]`)).toBe(find('.page-popover'))
    // Поповер, який не закрився від відкриття вікна.
    const left = document.createElement('div')
    left.setAttribute('data-reka-popper-content-wrapper', '')
    left.innerHTML = `<div data-state="open" id="left"></div>`
    document.body.append(left)
    find('.opener').setAttribute('aria-controls', 'left')
    await open()
    await esc()
    expect(windows()).toEqual([])
  })
})

describe('where the cursor is', () => {
  it.each(['[data-reka-date-field-segment]', '.ui-select', '.name', '.save', '.modal__header button'])('Esc from %s closes the window', async (selector) => {
    await open()
    const el = find(selector, topBlock())
    el.focus()
    await esc(el)
    expect(windows()).toEqual([])
  })

  it('Esc from the page body, when focus is lost, closes the window', async () => {
    await open()
    ;(document.activeElement as HTMLElement | null)?.blur()
    await esc(document.body)
    expect(windows()).toEqual([])
  })

  it('an inline edit that stops the event keeps the window', async () => {
    await open()
    await esc(find('.inline', topBlock()))
    expect(windows()).toEqual(['Form'])
  })
})

describe('the key itself', () => {
  it('a held Esc, a chord and an IME cancel do nothing', async () => {
    await open()
    await esc(document.body, { repeat: true })
    await esc(document.body, { shiftKey: true })
    await esc(document.body, { ctrlKey: true })
    await esc(document.body, { isComposing: true })
    expect(windows()).toEqual(['Form'])
  })

  it('one press closes one window', async () => {
    await open('First')
    await open('Second')
    await esc()
    expect(windows()).toEqual(['First'])
    await esc()
    expect(windows()).toEqual([])
  })

  it('without windows Esc is left to the page', async () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('the full text of a table cell closes before the window under it', async () => {
    await open()
    TableTextState.open({ title: 'Cell', text: 'text' })
    await settle()
    await esc()
    expect(TableTextState.current.value).toBeNull()
    expect(windows()).toEqual(['Form'])
  })
})

describe('window.confirm instead of a window of its own', () => {
  beforeEach(() => { hasConfirmModal = false })

  it.each(['Esc', 'cross', 'Cancel', 'browser Back'] as Way[])('%s asks once; "no" keeps the form, "yes" closes it', async (way) => {
    await STATES['changed form']()
    await WAYS[way]()
    expect(window.confirm).toHaveBeenCalledTimes(1)
    expect(windows()).toEqual(['Form'])

    vi.mocked(window.confirm).mockReturnValue(true)
    await WAYS[way]()
    expect(windows()).toEqual([])
  })

  it('does not ask during saving', async () => {
    await STATES.saving()
    await esc()
    expect(window.confirm).not.toHaveBeenCalled()
    expect(windows()).toEqual(['Form'])
  })
})

it('Back closes a stack of clean windows', async () => {
  await open('First')
  await open('Second')
  await WAYS['browser Back']()
  expect(windows()).toEqual([])
})

it('warns a developer when windows are mounted inside a page that goes away', async () => {
  const warn = vi.spyOn(console, 'warn').mockReturnValue()
  await open()
  app.unmount()
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('GlobalModals'))
})
