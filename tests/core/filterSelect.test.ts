// @vitest-environment jsdom
import { createApp, h, nextTick, reactive, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FilterOne from '../../src/components/ui/FilterOne.vue'
import FilterSelect from '../../src/components/ui/FilterSelect.vue'
import { SharedConfig } from '../../src/config'

// Сире значення (id з бази, ключ переліку) людині нічого не каже й розширює колонку таблиці, а
// «не обрано» на його місці було б неправдою.

const ID = '01JZ8Q3F6T9V2W4X5Y7Z8A9B0C'

let app: App
let host: HTMLElement
const props = reactive<Record<string, unknown>>({})
const label = () => host.querySelector('.fs__label')!.textContent

function mount(component: typeof FilterSelect | typeof FilterOne, initial: Record<string, unknown>): void {
  for (const key of Object.keys(props)) delete props[key]
  Object.assign(props, { placeholder: 'Без міста', ...initial })
  app = createApp(() => h(component as never, props))
  app.mount(host)
}

beforeEach(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never
  SharedConfig.configure({ labels: { clear: 'clear' }, reportError: vi.fn() } as never)
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  app.unmount()
  host.remove()
})

describe('підпис обраного значення', () => {
  it('назва відома місцю виклику — видно її, доки список не прийшов', async () => {
    mount(FilterSelect, { modelValue: [ID], options: [], valueLabel: 'Київ' })
    expect(label()).toBe('Київ')

    props.options = [{ value: ID, label: 'Київ (центр)' }]
    await nextTick()
    expect(label()).toBe('Київ (центр)')
  })

  it('назви немає — «…», а не id і не «не обрано»', async () => {
    mount(FilterSelect, { modelValue: [ID], options: [] })
    expect(label()).toBe('…')

    props.modelValue = [ID, 'other']
    await nextTick()
    expect(label()).toBe('… +1')
  })

  it('довідник із сервера не відповів або запису вже немає — теж «…»', async () => {
    mount(FilterSelect, { modelValue: [ID], fetchPage: async () => ({ items: [], lastPage: 1 }), fetchById: async () => null })
    await new Promise(resolve => setTimeout(resolve))
    expect(label()).toBe('…')
  })

  it('FilterOne — так само', async () => {
    mount(FilterOne, { modelValue: ID, options: [] })
    expect(label()).toBe('…')
    props.valueLabel = 'Київ'
    await nextTick()
    expect(label()).toBe('Київ')
  })

  it('нічого не обрано — підказка, хоч би яку назву передали', () => {
    mount(FilterSelect, { modelValue: [], options: [], valueLabel: 'Київ' })
    expect(label()).toBe('Без міста')
  })
})
