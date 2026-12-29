import { userEvent } from '@vitest/browser/context'
import { createApp, h, nextTick, ref, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import MonthField from '../../src/components/filters/MonthField.vue'
import { SharedConfig } from '../../src/config'

const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень']

let app: App
let host: HTMLElement
const month = ref<string | null>(null)

function mount(props: Record<string, unknown> = {}): void {
  app = createApp(() => [
    h('button', { class: 'before' }, 'before'),
    h(MonthField, { modelValue: month.value, placeholder: 'Місяць', ...props, 'onUpdate:modelValue': (value: string | null) => { month.value = value } }),
    h('button', { class: 'after' }, 'after'),
  ])
  app.mount(host)
}

const trigger = () => host.querySelector<HTMLButtonElement>('.mf-trigger')!
const clear = () => host.querySelector<HTMLButtonElement>('.mf-clear')

beforeEach(() => {
  SharedConfig.configure({ labels: { monthNames: MONTHS, allMonths: 'Усі місяці', clear: 'Очистити', monthPlaceholder: 'Місяць' } } as never)
  month.value = '2026-07'
  host = document.createElement('div')
  host.style.width = '600px'
  document.body.append(host)
})
afterEach(() => {
  app.unmount()
  host.remove()
})

describe('MonthField', () => {
  it('місяць знімають із клавіатури, не відкриваючи сітку, і фокус лишається на полі', async () => {
    mount()
    host.querySelector<HTMLButtonElement>('.before')!.focus()
    await userEvent.tab()
    expect(document.activeElement).toBe(trigger())
    await userEvent.tab()
    expect(document.activeElement).toBe(clear())
    expect(clear()!.getAttribute('aria-label')).toBe('Очистити: Липень 2026')

    await userEvent.keyboard('{Enter}')
    await nextTick()
    expect(month.value).toBeNull()
    expect(clear()).toBeNull()
    expect(document.querySelector('.mf-pop')).toBeNull()
    expect(document.activeElement).toBe(trigger())
  })

  it('кнопка очищення стоїть поза кнопкою поля, але в її межах', () => {
    mount()
    expect(host.querySelector('button button, button [role="button"]')).toBeNull()
    const field = trigger().getBoundingClientRect()
    const cross = clear()!.getBoundingClientRect()
    const label = host.querySelector('.mf-trigger__label')!.getBoundingClientRect()
    expect(cross.right).toBeLessThanOrEqual(field.right)
    expect(cross.top).toBeGreaterThanOrEqual(field.top)
    expect(cross.bottom).toBeLessThanOrEqual(field.bottom)
    expect(cross.left).toBeGreaterThanOrEqual(label.right)
  })

  it('поле форми — на всю ширину, хрестик не лягає ні на підпис, ні на іконку', () => {
    mount({ field: true })
    expect(trigger().getBoundingClientRect().width).toBe(600)
    const cross = clear()!.getBoundingClientRect()
    expect(cross.right).toBeLessThanOrEqual(trigger().querySelector('svg')!.getBoundingClientRect().left)
    expect(cross.left).toBeGreaterThanOrEqual(host.querySelector('.mf-trigger__label')!.getBoundingClientRect().right)
  })

  it('нема що чи не можна знімати — кнопки немає', async () => {
    mount({ clearable: false })
    expect(clear()).toBeNull()
    app.unmount()
    mount({ disabled: true })
    expect(clear()).toBeNull()
    app.unmount()
    month.value = null
    mount()
    expect(clear()).toBeNull()
  })

  it('the chosen month keeps its fill under the cursor', async () => {
    mount()
    await userEvent.click(trigger())
    const cell = document.querySelector<HTMLElement>('.mf-grid__cell--on')!
    const look = () => [getComputedStyle(cell).backgroundColor, getComputedStyle(cell).color]
    await userEvent.unhover(cell)
    const before = look()
    await userEvent.hover(cell)
    expect(cell.matches(':hover')).toBe(true)
    expect(look()).toEqual(before)
    expect(getComputedStyle(cell).filter).not.toBe('none')
  })
})
