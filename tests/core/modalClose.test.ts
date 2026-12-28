import { createApp, defineComponent } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useConfirm } from '../../src/composables/useConfirm'
import { ModalContextKey, ModalsHelper, type IActiveModal } from '../../src/plugins/modals.plugin'

const component = defineComponent({})

/** Сервіс, що питає власним вікном, як TIR: `confirm` відкривається в тій самій стопці. */
function setup() {
  const registry = {
    form: ModalsHelper.reg<string>()(component),
    confirm: ModalsHelper.reg<boolean>()(component),
  }
  const confirmDiscard = vi.fn(async (): Promise<boolean> =>
    (await service.show('confirm').wait) === true)
  const service = ModalsHelper.createService(registry, { confirmDiscard })

  const names = () => service.stack.value.map(modal => modal.name)
  const top = () => service.stack.value.at(-1) as IActiveModal
  const openForm = (isDirty = true) => {
    const form = service.show('form')
    form.modal.dirtyChecks.add(() => isDirty)
    return form
  }
  return { service, confirmDiscard, names, top, openForm }
}

const flush = () => new Promise(resolve => setTimeout(resolve))

describe('modal close with a question of its own', () => {
  it('drops the question when the form is saved under it', async () => {
    const { names, openForm } = setup()
    const { modal, wait } = openForm()

    modal.close()
    expect(names()).toEqual(['form', 'confirm'])

    modal.resolve('saved')
    expect(names()).toEqual([])
    expect(await wait).toBe('saved')
    await flush()
    expect(names()).toEqual([])
  })

  it('keeps the form and the question when saving fails', async () => {
    const { names, openForm, top } = setup()
    const { modal } = openForm()

    modal.close()
    await flush()
    expect(names()).toEqual(['form', 'confirm'])

    top().resolve(false)
    await flush()
    expect(names()).toEqual(['form'])
  })

  it('asks again after the question was answered with no', async () => {
    const { confirmDiscard, names, openForm, top } = setup()
    const { modal } = openForm()

    modal.close()
    top().close()
    await flush()
    expect(names()).toEqual(['form'])

    modal.close()
    expect(names()).toEqual(['form', 'confirm'])
    expect(confirmDiscard).toHaveBeenCalledTimes(2)
  })

  it('closes on yes and gives nothing to the caller', async () => {
    const { names, openForm, top } = setup()
    const { modal, wait } = openForm()

    modal.close()
    top().resolve(true)
    expect(await wait).toBeUndefined()
    expect(names()).toEqual([])
  })

  it('asks one question at a time', () => {
    const { confirmDiscard, names, openForm } = setup()
    const { modal } = openForm()

    modal.close()
    modal.close()
    expect(names()).toEqual(['form', 'confirm'])
    expect(confirmDiscard).toHaveBeenCalledTimes(1)
  })

  it('asks nothing once the form is gone', () => {
    const { confirmDiscard, names, openForm } = setup()
    const { modal } = openForm()

    modal.resolve('saved')
    modal.close()
    expect(names()).toEqual([])
    expect(confirmDiscard).not.toHaveBeenCalled()
  })

  it('does not close or ask while blocked, even after a yes', async () => {
    const { names, openForm, top } = setup()
    const { modal } = openForm()
    let isBlocked = true
    modal.closeBlockers.add(() => isBlocked)

    modal.close()
    expect(names()).toEqual(['form'])

    isBlocked = false
    modal.close()
    isBlocked = true
    top().resolve(true)
    await flush()
    expect(names()).toEqual(['form'])
  })

  it('leaves other windows alone', () => {
    const { service, names, openForm } = setup()
    const outer = openForm()
    const inner = openForm()
    service.show('confirm')

    inner.modal.close()
    expect(names()).toEqual(['form', 'form', 'confirm', 'confirm'])

    inner.modal.resolve('saved')
    expect(names()).toEqual(['form', 'confirm'])
    expect(service.stack.value[0].uid).toBe(outer.modal.uid)
  })
})

describe('useConfirm inside a modal', () => {
  it('goes away with the form that asked and answers no', async () => {
    const { service, names, openForm } = setup()
    const { modal } = openForm(false)
    const app = createApp({}).provide(ModalContextKey, modal)
    const confirm = app.runWithContext(() => useConfirm(service))

    const answer = confirm({ title: 'Sure?' })
    expect(names()).toEqual(['form', 'confirm'])

    modal.resolve('saved')
    expect(names()).toEqual([])
    expect(await answer).toBe(false)
  })

  it('answers yes and keeps the form; outside a modal belongs to nobody', async () => {
    const { service, names, top, openForm } = setup()
    const { modal } = openForm(false)
    const confirm = useConfirm(service)

    const answer = confirm({ title: 'Sure?' })
    top().resolve(true)
    expect(await answer).toBe(true)
    expect(names()).toEqual(['form'])

    void confirm({ title: 'Sure?' })
    modal.resolve('saved')
    expect(names()).toEqual(['confirm'])
  })
})

describe('modal close with window.confirm', () => {
  it('stays synchronous', () => {
    const answers = [false, true]
    const service = ModalsHelper.createService({ form: component }, { confirmDiscard: () => answers.shift()! })
    const { modal } = service.show('form')
    modal.dirtyChecks.add(() => true)

    modal.close()
    expect(service.stack.value).toHaveLength(1)
    modal.close()
    expect(service.stack.value).toHaveLength(0)
  })
})
