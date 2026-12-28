import { infiniteQueryOptions, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { useInfiniteScroll } from '@vueuse/core'
import { createApp, defineComponent, h, ref, useTemplateRef, type App, type Component } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../src/api/errors'
import TableLoadedCount from '../../src/components/tables/TableLoadedCount.vue'
import TableLoadedFooter from '../../src/components/tables/TableLoadedFooter.vue'
import { useInfiniteRows } from '../../src/composables/useServerList'
import { useVirtualTable } from '../../src/composables/useVirtualTable'
import { SharedConfig } from '../../src/config'
import { QueryHelper } from '../../src/helpers/query.helper'

// docs/lists.md, рядки про наступну порцію й про перший рядок: що справді на екрані, видно лише в браузері.
// Стор навмисно віддає таблиці лише те, що вона вимагає: проєкт міг перелічити поля руками.

const PER_PAGE = 200
const TOTAL = 600
const ROW = 40

let app: App
let host: HTMLElement
let pages: number[]
let isBroken: boolean
/** Сервер мовчить: запит пішов, відповіді немає. */
let isSilent: boolean
const isTableShown = ref(true)
const params = ref({ type: 'all' })

const asked = (page: number) => pages.filter(item => item === page).length
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const frames = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(resolve => requestAnimationFrame(resolve))
    await wait(20)
  }
}
async function scrollTo(top: number): Promise<void> {
  host.querySelector('.scroll')!.scrollTop = top
  await frames()
}

const listQuery = (filter: { type: string }) => infiniteQueryOptions({
  queryKey: ['rows', filter],
  queryFn: async ({ pageParam }) => {
    pages.push(pageParam)
    if (isSilent) await new Promise(() => undefined)
    if (isBroken && pageParam > 1) throw new AppError(422, 'http error')
    return {
      data: Array.from({ length: PER_PAGE }, (_, index) => ({ id: `${pageParam}-${index}` })),
      meta: { current_page: pageParam, per_page: PER_PAGE, total: TOTAL },
    }
  },
  initialPageParam: 1,
  getNextPageParam: response => QueryHelper.nextPage(response.meta),
  ...QueryHelper.lazyFresh(),
  retry: false,
})

async function mount(page: Component): Promise<void> {
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(page)
  app.use(VueQueryPlugin, { queryClient: new QueryClient() })
  app.mount(host)
  await frames()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  SharedConfig.configure({
    labels: {
      tableShown: (loaded: string, total: string) => `${loaded} з ${total}`,
      tableShownShort: (loaded: string) => `показано ${loaded}`,
      loadFailed: 'Не вдалося',
      retry: 'Повторити',
    },
    notifyError: () => undefined,
    errors: { codes: {}, byStatus: {}, serverError: '', timeout: '', fallback: '', rule: () => '' },
  } as never)
  pages = []
  isBroken = true
  isSilent = false
  isTableShown.value = true
  params.value = { type: 'all' }
})

afterEach(() => {
  app.unmount()
  host.remove()
  vi.useRealTimers()
})

const Table = defineComponent((props: { list: { data: any } }) => {
  const table = useTemplateRef<HTMLTableElement>('table')
  const { rows, isLoading, loadMore, setShown } = props.list.data
  const virtual = useVirtualTable({
    table,
    rows: () => rows.value,
    list: {
      data: { get isLoading() { return isLoading.value }, loadMore, setShown },
      get params() { return params.value },
    },
    estimateSize: ROW,
  })
  return () => h('div', { class: 'scroll', style: 'height: 400px; overflow: auto' }, h('table', { ref: 'table' }, [
    h('tbody', { style: `height: ${virtual.padTop.value}px` }),
    h('tbody', virtual.items.value.map(item => h('tr', { key: String(item.key), style: `height: ${ROW}px` }, h('td', String(item.key))))),
    h('tbody', { style: `height: ${virtual.padBottom.value}px` }),
  ]))
}, { props: ['list'] })

const TablePage = defineComponent(() => {
  const { data } = useInfiniteRows({ query: listQuery }, params)
  const footer = () => ({
    loaded: data.rows.value.length,
    total: data.total.value,
    isLoadingMore: data.isLoadingMore.value,
    isLoadMoreFailed: data.isLoadMoreFailed.value,
    onRetry: data.retryMore,
  })
  return () => [
    isTableShown.value ? h(Table, { list: { data } }) : null,
    h(TableLoadedFooter, { ...footer(), class: 'footer' }),
    h(TableLoadedCount, { ...footer(), class: 'count', label: 'Усього', count: TOTAL }),
  ]
})

/** Список без таблиці, як у вікнах вибору: помилка — замість рядків, порції просить `useInfiniteScroll`. */
const Picker = defineComponent(() => {
  const { data } = useInfiniteRows({ query: listQuery }, params)
  data.setShown(true)
  useInfiniteScroll(useTemplateRef<HTMLElement>('list'), () => data.loadMore(), { distance: 120 })
  return () => data.isError.value
    ? h('p', { class: 'error' })
    : h('ul', { ref: 'list', class: 'scroll', style: 'height: 400px; overflow: auto' },
        data.rows.value.map(({ id }) => h('li', { key: id, style: `height: ${ROW}px` }, id)))
})

describe('інший фільтр', () => {
  it('таблиця одразу з першого рядка, старі рядки ще на екрані', async () => {
    await mount(TablePage)
    await scrollTo(PER_PAGE * ROW / 2)
    expect(host.querySelector('.scroll')!.scrollTop).toBeGreaterThan(0)

    isSilent = true
    params.value = { type: 'fuel' }
    await frames()
    expect(host.querySelector('.scroll')!.scrollTop).toBe(0)
    expect(host.querySelector('tr')!.textContent).toBe('1-0')
  })
})

describe('наступна порція не прийшла: список без таблиці', () => {
  it('рядки лишаються, а сервер ожив — список довантажується сам', async () => {
    await mount(Picker)
    await scrollTo(PER_PAGE * ROW)
    await wait(1_000)
    expect(asked(2)).toBe(1)
    expect(host.querySelectorAll('li')).toHaveLength(PER_PAGE)
    expect(host.querySelector('.error')).toBeNull()

    isBroken = false
    await wait(5_000)
    expect(host.querySelectorAll('li')).toHaveLength(PER_PAGE * 2)
  })
})

describe('наступна порція не прийшла', () => {
  beforeEach(() => mount(TablePage))

  it('кінець на екрані — спроби з паузами, а сервер ожив — список довантажується сам', async () => {
    expect(asked(2)).toBe(0)
    await scrollTo(PER_PAGE * ROW)
    await wait(4_500)
    expect(asked(2)).toBe(1)
    await wait(2_000)
    expect(asked(2)).toBe(2)
    await wait(13_000)
    expect(asked(2)).toBe(2)

    isBroken = false
    await wait(4_000)
    expect(asked(2)).toBe(3)
    expect(host.querySelector('.footer')!.textContent).toContain(`${PER_PAGE * 2} з ${TOTAL}`)
  })

  it('кінець уже не на екрані — спроб немає, повернулись до нього — є', async () => {
    await scrollTo(PER_PAGE * ROW)
    await scrollTo(0)
    await wait(300_000)
    expect(asked(2)).toBe(1)

    await scrollTo(PER_PAGE * ROW)
    await wait(100)
    expect(asked(2)).toBe(2)
  })

  it('таблицю закрили — спроб немає', async () => {
    await scrollTo(PER_PAGE * ROW)
    isTableShown.value = false
    await wait(300_000)
    expect(asked(2)).toBe(1)
  })

  it.each(['.footer', '.count'])('підвал %s каже про збій і дає кнопку «Повторити»', async (footer) => {
    const retry = () => host.querySelector<HTMLButtonElement>(`${footer} button`)
    expect(retry()).toBeNull()
    await scrollTo(PER_PAGE * ROW)
    expect(host.querySelector(footer)!.outerHTML).toContain('Не вдалося')
    expect(retry()!.outerHTML).toContain('Повторити')

    isBroken = false
    retry()!.click()
    await wait(100)
    expect(asked(2)).toBe(2)
    expect(host.querySelector(footer)!.outerHTML).not.toContain('Не вдалося')
    expect(retry()).toBeNull()
  })
})
