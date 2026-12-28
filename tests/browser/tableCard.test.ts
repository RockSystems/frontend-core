import { createColumnHelper, getCoreRowModel, useVueTable } from '@tanstack/vue-table'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import TableHeaderRow from '../../src/components/tables/TableHeaderRow.vue'
import UiTableCard from '../../src/components/ui/UiTableCard.vue'
import { SharedConfig } from '../../src/config'

const ch = createColumnHelper<{ name: string }>()
const columns = [ch.accessor('name', { header: 'Водій', meta: { sub: { id: 'phone', header: 'Телефон', isSortable: false, cell: () => '' } } })]

let cleanup = () => {}
afterEach(() => cleanup())

describe('картка таблиці', () => {
  it('дві шапки з другими рядками колонок уживаються, кнопка виду — поки є хоч одна', async () => {
    SharedConfig.configure({ labels: {} } as never)
    const heads = ref(2)
    const Inner = defineComponent(() => {
      const table = useVueTable({ data: [], columns, getCoreRowModel: getCoreRowModel() })
      return () => h('table', { class: 't' }, Array.from({ length: heads.value }, (_, index) =>
        h('thead', { key: index }, table.getHeaderGroups().map(headerGroup => h(TableHeaderRow as never, { headerGroup })))))
    })
    const host = document.createElement('div')
    document.body.append(host)
    // Раніше кожна шапка перереєстровувала іншу; у розробці Vue обриває таке з помилкою.
    const problems: unknown[] = []
    const app = createApp(() => h(UiTableCard, { isEmpty: false, emptyText: '-' }, () => h(Inner)))
    app.config.errorHandler = error => problems.push(error)
    app.config.warnHandler = message => { if (message.includes('recursive')) problems.push(message) }
    app.mount(host)
    cleanup = () => {
      app.unmount()
      host.remove()
    }

    const hasSwitch = () => host.querySelector('.ui-table-card__view') !== null
    await nextTick()
    expect(problems).toEqual([])
    expect(hasSwitch()).toBe(true)

    heads.value = 1
    await nextTick()
    await nextTick()
    expect(hasSwitch()).toBe(true)

    heads.value = 0
    await nextTick()
    await nextTick()
    expect(hasSwitch()).toBe(false)
    expect(problems).toEqual([])
  })
})
