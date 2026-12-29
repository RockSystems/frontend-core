// @vitest-environment jsdom
// Правила — docs/lists.md: що сталось × що бачить людина. Список тут справжній (vue-query і схема
// адреси), несправжній лише сервер: рахуємо кожен запит до нього.

import { infiniteQueryOptions, onlineManager, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createApp, effectScope, nextTick, reactive, ref, watch, type EffectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../src/api/errors'
import { useDebouncedFilter } from '../../src/composables/useFilterState'
import { useServerInfiniteList } from '../../src/composables/useServerList'
import { useTableStates } from '../../src/composables/useServerTable'
import { SharedConfig } from '../../src/config'
import { PeriodHelper } from '../../src/helpers/period.helper'
import { PeriodPresetsHelper } from '../../src/helpers/periodPresets.helper'
import { QueryHelper } from '../../src/helpers/query.helper'
import { UrlSchemaHelper } from '../../src/helpers/urlSchema.helper'
import { SEARCH_DEBOUNCE_MS } from '../../src/lib/timings'

const SCHEMA = UrlSchemaHelper.create({
  search: UrlSchemaHelper.text('q'),
  period: UrlSchemaHelper.period(),
  types: UrlSchemaHelper.list('type'),
  page: UrlSchemaHelper.page(),
})

interface Params { search?: string; from: string; to: string; types: string[] }

const PER_PAGE = 2
const TOTAL = 6
const LATENCY = 20

type Request = Params & { page: number }

/** Запити, що дійшли до сервера, і коли. */
let requests: Array<Request & { at: number }>
/** Помилка, якою сервер відповідає на цей запит; null — відповідає як слід. */
let failure: (request: Request) => Error | null
let total: number

const pagesAsked = (page: number) => requests.filter(request => request.page === page).length
const last = () => requests.at(-1)!

async function answer(request: Request) {
  requests.push({ ...request, at: Date.now() })
  const error = failure(request)
  await new Promise(resolve => setTimeout(resolve, LATENCY))
  if (error) throw error

  const start = (request.page - 1) * PER_PAGE
  const count = Math.max(0, Math.min(PER_PAGE, total - start))
  return {
    data: Array.from({ length: count }, (_, index) => ({ id: `${request.search ?? ''}${start + index}` })),
    meta: { current_page: request.page, per_page: PER_PAGE, total },
  }
}

const listQuery = (params: Params) => infiniteQueryOptions({
  queryKey: ['rows', params],
  queryFn: ({ pageParam }) => answer({ ...params, page: pageParam }),
  initialPageParam: 1,
  getNextPageParam: response => QueryHelper.nextPage(response.meta),
  ...QueryHelper.lazyFresh(),
  retry: false,
})

let scope: EffectScope
let queryClient: QueryClient

/** Стор, як у проєкті: живе довше за сторінку. */
function inStore<T>(setup: () => T): T {
  const app = createApp({ render: () => null })
  queryClient = new QueryClient()
  app.use(VueQueryPlugin, { queryClient })
  scope = effectScope(true)
  return app.runWithContext(() => scope.run(setup))!
}

/** Список у сторі; таблиця на екрані каже про себе `setShown`. */
function createList(options: { enabled?: () => boolean, query?: typeof listQuery } = {}) {
  return inStore(() => useServerInfiniteList({
    url: SCHEMA,
    debounced: ['search'],
    defaults: { period: () => PeriodPresetsHelper.resolve('last30Days') },
    params: (state): Params => ({
      search: state.search || undefined,
      from: state.period.from,
      to: state.period.to,
      types: state.types,
    }),
    query: options.query ?? listQuery,
    enabled: options.enabled ?? true,
  }))
}

const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

/** Показати список і дочекатись першої порції. */
async function show(list: Pick<ReturnType<typeof createList>, 'data'>): Promise<void> {
  list.data.setShown(true)
  await wait(LATENCY + 5)
}

/** Так просить vueuse `useInfiniteScroll`: щоразу, доки кінець списку на екрані. */
function keepAsking(list: ReturnType<typeof createList>): () => void {
  const timer = setInterval(() => list.data.loadMore(), 100)
  return () => clearInterval(timer)
}

const states = (list: ReturnType<typeof createList>) => useTableStates({ data: reactive(list.data) })

function setTabVisible(isVisible: boolean): void {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(!isVisible)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(isVisible ? 'visible' : 'hidden')
  document.dispatchEvent(new Event('visibilitychange'))
}

const notifyError = vi.fn()

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T10:00:00') })
  requests = []
  failure = () => null
  total = TOTAL
  notifyError.mockClear()
  SharedConfig.configure({
    labels: {},
    notifyError,
    errors: { codes: {}, byStatus: {}, serverError: 'server broke', timeout: 'too slow', fallback: 'failed', rule: () => '' },
  } as never)
  window.history.replaceState(null, '', '/payments')
})

afterEach(() => {
  scope?.stop()
  queryClient?.clear()
  onlineManager.setOnline(true)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('інша вибірка', () => {
  it('старі рядки притінені, доки не прийшли нові; адреса міняється разом із фільтром', async () => {
    const list = createList()
    await show(list)
    expect(list.data.isRefreshing.value).toBe(false)

    list.filters.setTypes(['fuel'])
    await wait(LATENCY / 2)
    expect(window.location.search).toContain('type=fuel')
    expect(list.data.rows.value).toHaveLength(PER_PAGE)
    expect(list.data.isRefreshing.value).toBe(true)

    await wait(LATENCY)
    expect(list.data.isRefreshing.value).toBe(false)
  })

  it('перша порція не прийшла — помилка, а не «нічого не знайдено»', async () => {
    failure = () => new AppError(422, 'http error')
    const list = createList()
    const { isEmpty, isError } = states(list)
    const stop = keepAsking(list)
    await show(list)
    await wait(60_000)
    expect([isError.value, isEmpty.value]).toEqual([true, false])
    // Самих спроб тут немає: помилка на весь екран, і «Повторити» натискає людина.
    expect(requests).toHaveLength(1)
    stop()
  })

  it('інший фільтр не прочитався — помилка, а не рядки минулого', async () => {
    const list = createList()
    await show(list)
    failure = () => new AppError(422, 'http error')
    list.filters.setTypes(['fuel'])
    await wait(100)
    expect(list.data.isError.value).toBe(true)
    expect(list.data.rows.value).toHaveLength(0)
  })

  it('перечитати не вдалося — рядки лишаються, про збій каже тост', async () => {
    const list = createList()
    await show(list)
    failure = () => new AppError(422, 'http error')
    list.data.refetch()
    await wait(100)
    expect(list.data.isError.value).toBe(false)
    expect(list.data.rows.value).toHaveLength(PER_PAGE)
    expect(notifyError).toHaveBeenCalledTimes(1)
  })
})

describe('наступна порція', () => {
  it('доки вантажиться, завантажені рядки не притінені', async () => {
    const list = createList()
    await show(list)
    list.data.loadMore()
    await wait(LATENCY / 2)
    expect([list.data.isLoadingMore.value, list.data.isRefreshing.value]).toEqual([true, false])
  })
})

describe('наступна порція не прийшла', () => {
  const failOn = (page: number, status = 422) => (request: { page: number }) =>
    request.page === page ? new AppError(status, 'http error') : null

  it('рядки прочитано, тож це не помилка списку: екран не міняє їх на «не вдалося»', async () => {
    const list = createList()
    await show(list)
    failure = failOn(2)
    list.data.loadMore()
    await wait(100)
    expect(list.data.isLoadMoreFailed.value).toBe(true)
    expect(list.data.isError.value).toBe(false)
    expect(list.data.rows.value).toHaveLength(PER_PAGE)
  })

  it('тост — один на всі спроби підряд; після «Повторити» чи порції, що прийшла, — новий', async () => {
    const list = createList()
    await show(list)
    failure = failOn(2)
    const stop = keepAsking(list)
    await wait(600_000)
    expect(pagesAsked(2)).toBe(13)
    expect(notifyError).toHaveBeenCalledTimes(1)

    list.data.retryMore()
    await wait(121_000)
    expect(pagesAsked(2)).toBe(16)
    expect(notifyError).toHaveBeenCalledTimes(2)

    failure = failOn(3)
    await wait(61_000)
    expect(pagesAsked(3)).toBeGreaterThan(0)
    expect(notifyError).toHaveBeenCalledTimes(3)
    stop()
  })

  it('сервер лежить (500) — одна спроба на хвилину, у ній до трьох запитів', async () => {
    const list = createList({ query: params => ({ ...listQuery(params), retry: QueryHelper.lazyFresh().retry }) as never })
    await show(list)
    failure = failOn(2, 500)
    const stop = keepAsking(list)
    await wait(600_000)
    expect(pagesAsked(2)).toBe(36)
    expect(requests.filter(({ page, at }) => page === 2 && at > Date.now() - 60_000)).toHaveLength(3)
    expect(notifyError).toHaveBeenCalledTimes(1)
    stop()
  })

  it('спроби йдуть з паузами 5, 15, 30, 60, 60 секунд, а не підряд', async () => {
    const list = createList()
    await show(list)
    failure = failOn(2)
    const stop = keepAsking(list)

    await wait(4_900)
    expect(pagesAsked(2)).toBe(1)
    expect(list.data.isLoadMoreFailed.value).toBe(true)
    expect(list.data.rows.value).toHaveLength(PER_PAGE)

    await wait(171_000)
    const times = requests.filter(({ page }) => page === 2).map(({ at }) => at)
    const pauses = times.slice(1).map((at, index) => Math.floor((at - times[index]) / 1000))
    expect(pauses).toEqual([5, 15, 30, 60, 60])
    stop()
  })

  it('сервер ожив — список довантажується сам, а новий збій знову чекає 5 секунд', async () => {
    const list = createList()
    await show(list)
    failure = failOn(2)
    const stop = keepAsking(list)
    await wait(22_000)
    expect(pagesAsked(2)).toBe(3)

    failure = failOn(3)
    await wait(31_000)
    expect(pagesAsked(2)).toBe(4)
    expect(list.data.rows.value).toHaveLength(4)
    expect(pagesAsked(3)).toBe(1)

    failure = () => null
    await wait(5_500)
    expect(pagesAsked(3)).toBe(2)
    expect(list.data.rows.value).toHaveLength(TOTAL)
    expect(list.data.isLoadMoreFailed.value).toBe(false)
    stop()
  })

  it('кнопка «Повторити» паузи не чекає', async () => {
    const list = createList()
    await show(list)
    failure = failOn(2)
    list.data.loadMore()
    await wait(100)
    expect(list.data.isLoadMoreFailed.value).toBe(true)

    failure = () => null
    list.data.retryMore()
    await wait()
    expect(list.data.isLoadMoreFailed.value).toBe(false)
    expect(list.data.isLoadingMore.value).toBe(true)
    await wait(100)
    expect(list.data.rows.value).toHaveLength(4)
    expect(pagesAsked(2)).toBe(2)
  })

  it('кнопка проєкту, що кличе loadMore, теж паузи не чекає', async () => {
    const list = createList()
    const button = document.createElement('button')
    button.addEventListener('click', () => list.data.loadMore())
    document.body.append(button)
    await show(list)
    failure = failOn(2)
    button.click()
    await wait(100)
    button.click()
    await wait(100)
    expect(pagesAsked(2)).toBe(2)
    // Натиснув — має побачити, чим скінчилось.
    expect(notifyError).toHaveBeenCalledTimes(2)
    button.remove()
  })

  it('список сховали — спроб немає, показали — порція приходить', async () => {
    const list = createList()
    await show(list)
    failure = failOn(2)
    const stop = keepAsking(list)
    await wait(1_000)

    list.data.setShown(false)
    await wait(300_000)
    expect(pagesAsked(2)).toBe(1)

    failure = () => null
    list.data.setShown(true)
    await wait(200)
    expect(pagesAsked(2)).toBe(2)
    stop()
  })

  it('фонова вкладка сервер не турбує', async () => {
    const list = createList()
    await show(list)
    failure = failOn(2)
    const stop = keepAsking(list)
    await wait(1_000)

    setTabVisible(false)
    await wait(600_000)
    expect(pagesAsked(2)).toBe(1)

    setTabVisible(true)
    await wait(200)
    expect(pagesAsked(2)).toBe(2)
    stop()
  })

  it('без мережі порція чекає її, а не починається заново', async () => {
    const list = createList()
    await show(list)
    onlineManager.setOnline(false)
    const fetchNextPage = vi.spyOn(queryClient.getQueryCache().find({ queryKey: ['rows'], exact: false })!, 'fetch')
    const stop = keepAsking(list)
    await wait(10_000)
    expect(pagesAsked(2)).toBe(0)
    expect(fetchNextPage).toHaveBeenCalledTimes(1)

    onlineManager.setOnline(true)
    await wait(100)
    expect(pagesAsked(2)).toBe(1)
    stop()
  })
})

describe('список уже не на екрані', () => {
  it('недописаний пошук не їде в адресу іншої сторінки й не застосовується', async () => {
    const list = createList()
    await show(list)
    list.filters.searchDraft.value = 'іваненко'
    await wait(300)

    list.data.setShown(false)
    window.history.replaceState(null, '', '/drivers')
    await wait(SEARCH_DEBOUNCE_MS * 2)

    expect(window.location.search).toBe('')
    expect(list.filters.search.value).toBe('')
    // Повернулись: у полі те, що справді застосовано.
    expect(list.filters.searchDraft.value).toBe('')
  })

  it('зміна фільтра поза екраном адреси не чіпає, показ списку — теж', async () => {
    const list = createList()
    await show(list)
    list.data.setShown(false)
    window.history.replaceState(null, '', '/drivers?type=own')

    list.filters.setTypes(['fuel'])
    await wait(100)
    expect(window.location.search).toBe('?type=own')

    list.data.setShown(true)
    await wait(100)
    expect(window.location.search).toBe('?type=own')

    list.filters.setTypes(['fuel', 'tolls'])
    await wait(100)
    expect(window.location.search).toContain('type=fuel%2Ctolls')
  })

  it('фільтр виправили до показу таблиці — в адресу він іде з syncUrl()', async () => {
    window.history.replaceState(null, '', '/payments?type=dead,live')
    const list = createList()
    list.filters.setTypes(['live'])
    // Сторінка править фільтри в setup, таблиця показується пізніше, у своєму onMounted.
    await nextTick()
    await show(list)
    expect(window.location.search).toContain('dead')

    list.syncUrl()
    expect(window.location.search).toContain('type=live')
  })

  it('посилання, відкрите поверх живого списку, читається, хоча таблиця показалась раніше', async () => {
    const list = createList()
    await show(list)
    list.data.setShown(false)
    vi.setSystemTime(new Date('2026-12-30T09:00:00'))
    window.history.replaceState(null, '', '/payments?type=fuel&range=last30Days')

    list.data.setShown(true)
    list.readUrl()
    await wait(100)
    expect(list.filters.types.value).toEqual(['fuel'])
    expect(last()).toMatchObject({ types: ['fuel'], to: '2026-12-30' })
  })

  it('скинутий вигляд пише в адресу код періоду, навіть коли фільтри й так чисті', async () => {
    const list = createList()
    await show(list)
    window.history.replaceState(null, '', '/payments')
    list.readUrl()
    await nextTick()
    expect(window.location.search).toBe('?range=last30Days')
  })
})

describe('відносний період у живому списку', () => {
  it('показали наступного дня — дати нинішні, запит один, це не фільтр', async () => {
    const list = createList()
    await show(list)
    expect(last()).toMatchObject({ from: '2026-11-29', to: '2026-12-28' })
    list.data.setShown(false)
    requests = []

    vi.setSystemTime(new Date('2026-12-29T09:00:00'))
    await show(list)

    expect(requests).toHaveLength(1)
    expect(last()).toMatchObject({ from: '2026-11-30', to: '2026-12-29' })
    expect(list.filters.period.value).toMatchObject({ to: '2026-12-29', preset: 'last30Days' })
    expect(list.filters.isFiltered.value).toBe(false)
    expect(window.location.search).toBe('')
  })

  it('days are counted in the project zone, not in the browser one', async () => {
    SharedConfig.configure({ ...SharedConfig.get(), timeZone: 'Pacific/Kiritimati' })
    // 23:59 of the 28th and 00:01 of the 29th on Kiritimati, UTC+14.
    vi.setSystemTime(new Date('2026-12-28T09:59:00Z'))
    const list = createList()
    await show(list)
    expect(last()).toMatchObject({ from: '2026-11-29', to: '2026-12-28' })
    list.data.setShown(false)

    vi.setSystemTime(new Date('2026-12-28T10:01:00Z'))
    await show(list)
    expect(last()).toMatchObject({ from: '2026-11-30', to: '2026-12-29' })
    expect(list.filters.isFiltered.value).toBe(false)
  })

  it('вкладка стояла відкритою вночі: опівночі нічого, повернулись — дати нинішні', async () => {
    vi.setSystemTime(new Date('2026-12-28T23:59:00'))
    const list = createList()
    await show(list)
    requests = []
    await wait(120_000)
    list.filters.setTypes(['fuel'])
    await wait(100)
    expect(last()).toMatchObject({ types: ['fuel'], to: '2026-12-28' })

    setTabVisible(false)
    setTabVisible(true)
    await wait(100)
    expect(last()).toMatchObject({ types: ['fuel'], to: '2026-12-29' })
    expect(requests).toHaveLength(2)
  })

  it('повернулись того самого дня — жодного запиту', async () => {
    const list = createList()
    await show(list)
    requests = []
    setTabVisible(false)
    await wait(3_600_000)
    setTabVisible(true)
    await wait(100)
    expect(requests).toHaveLength(0)
  })

  it('місяць і дати за замовчуванням лишаються, а «Скинути фільтри» саме не зʼявляється', async () => {
    vi.setSystemTime(new Date('2026-12-31T10:00:00'))
    const list = inStore(() => useServerInfiniteList({
      url: UrlSchemaHelper.create({
        month: UrlSchemaHelper.month('month'),
        period: UrlSchemaHelper.period(),
        page: UrlSchemaHelper.page(),
      }),
      defaults: {
        month: () => PeriodHelper.currentMonth().from.slice(0, 7),
        period: () => PeriodHelper.lastNDays(30),
      },
      params: (state): Params => ({ from: state.month, to: state.period.to, types: [] }),
      query: listQuery,
    }))
    await show(list)
    expect(list.filters.isFiltered.value).toBe(false)

    setTabVisible(false)
    vi.setSystemTime(new Date('2027-01-02T09:00:00'))
    setTabVisible(true)
    await wait(100)
    expect(last()).toMatchObject({ from: '2026-12', to: '2026-12-31' })
    expect(list.filters.isFiltered.value).toBe(false)

    // Обрали самі й скинули — уже нинішні.
    list.filters.setMonth('2026-11')
    expect(list.filters.isFiltered.value).toBe(true)
    list.filters.reset()
    expect([list.filters.month.value, list.filters.period.value.to]).toEqual(['2027-01', '2027-01-02'])
    expect(list.filters.isFiltered.value).toBe(false)

    // Адреса без фільтрів, прочитана ще пізніше, — теж нинішні, і це теж не фільтр.
    vi.setSystemTime(new Date('2027-02-01T09:00:00'))
    window.history.replaceState(null, '', '/payments')
    list.readUrl()
    expect([list.filters.month.value, list.filters.period.value.to]).toEqual(['2027-02', '2027-02-01'])
    expect(list.filters.isFiltered.value).toBe(false)
  })

  it('період оновився без сеттера — поле, що від нього залежить, тримає watch', async () => {
    const list = createList()
    // Без sync запит устиг би піти з новим періодом і старим полем.
    scope.run(() => watch(list.filters.period, () => list.filters.setTypes([]), { flush: 'sync' }))
    await show(list)
    list.filters.setTypes(['fuel'])
    await wait(100)
    list.data.setShown(false)
    requests = []

    vi.setSystemTime(new Date('2026-12-30T09:00:00'))
    await show(list)
    await wait(100)
    expect(requests).toHaveLength(1)
    expect(last()).toMatchObject({ to: '2026-12-30', types: [] })
  })

  it('адресу прочитали після опівночі на відкритій сторінці — дати нинішні', async () => {
    const list = createList()
    await show(list)
    vi.setSystemTime(new Date('2026-12-29T00:05:00'))
    window.history.replaceState(null, '', '/payments?type=fuel')

    list.readUrl()
    await wait(100)
    expect(last()).toMatchObject({ to: '2026-12-29', types: ['fuel'] })
    list.filters.setTypes([])
    expect(list.filters.isFiltered.value).toBe(false)
  })

  it('після опівночі той самий пресет — не фільтр, а «Скинути» дає нинішні дати', async () => {
    const list = createList()
    await show(list)
    // До опівночі: на сторінці кнопку «Скинути фільтри» малюють одразу.
    expect(list.filters.isFiltered.value).toBe(false)
    vi.setSystemTime(new Date('2026-12-29T00:05:00'))

    list.filters.setPeriod(PeriodPresetsHelper.resolve('last30Days'))
    expect(list.filters.period.value.to).toBe('2026-12-29')
    expect(list.filters.isFiltered.value).toBe(false)

    list.filters.setPeriod({ from: '2026-01-01', to: '2026-01-31' })
    expect(list.filters.isFiltered.value).toBe(true)
    list.filters.reset()
    expect(list.filters.period.value).toEqual({ from: '2026-11-30', to: '2026-12-29', preset: 'last30Days' })
    expect(list.filters.isFiltered.value).toBe(false)
  })

  it('конкретні дати лишаються датами', async () => {
    const list = createList()
    await show(list)
    list.filters.setPeriod({ from: '2026-12-01', to: '2026-12-28' })
    list.data.setShown(false)
    vi.setSystemTime(new Date('2026-12-30T09:00:00'))
    await show(list)
    expect(last()).toMatchObject({ from: '2026-12-01', to: '2026-12-28' })
  })
})

describe('набране, але ще не застосоване', () => {
  it('applyDrafts застосовує одразу й віддає параметри з ним', async () => {
    const list = createList()
    await show(list)
    requests = []
    list.filters.searchDraft.value = 'іваненко'

    expect(list.applyDrafts()).toMatchObject({ search: 'іваненко' })
    expect(list.params.value.search).toBe('іваненко')

    await wait(SEARCH_DEBOUNCE_MS * 2)
    expect(requests).toHaveLength(1)
    expect(window.location.search).toContain('q=')
  })

  it('поки людина друкує, рядки не гаснуть', async () => {
    const list = createList()
    await show(list)
    list.filters.searchDraft.value = 'іва'
    await wait(SEARCH_DEBOUNCE_MS - 100)
    expect(list.data.isRefreshing.value).toBe(false)

    await wait(110)
    expect(list.data.isRefreshing.value).toBe(true)
  })

  it('фільтр поза списком: застосувати зараз і відкинути', async () => {
    const own = effectScope()
    const { draft, committed, flush, discard } = own.run(() => useDebouncedFilter('', raw => raw.replaceAll(' ', '')))!
    draft.value = 'AA 1234'
    flush()
    expect(committed.value).toBe('AA1234')
    // Застосоване не змінюється: людина бачить те, що набрала.
    discard()
    expect(draft.value).toBe('AA 1234')

    draft.value = 'AA 12'
    await wait(100)
    discard()
    await wait(SEARCH_DEBOUNCE_MS * 2)
    expect([draft.value, committed.value]).toEqual(['AA1234', 'AA1234'])
    own.stop()
  })
})

describe('немає мережі', () => {
  it('рядки минулого фільтра притінені, доки не прийшла відповідь', async () => {
    const list = createList()
    await show(list)
    onlineManager.setOnline(false)
    list.filters.setTypes(['fuel'])
    await wait(5_000)

    expect(list.data.rows.value).toHaveLength(PER_PAGE)
    expect(list.data.isRefreshing.value).toBe(true)

    onlineManager.setOnline(true)
    await wait(100)
    expect(list.data.isRefreshing.value).toBe(false)
    expect(last().types).toEqual(['fuel'])
  })

  it('список, який ще не вантажили, — не «нічого не знайдено»', async () => {
    onlineManager.setOnline(false)
    const list = createList()
    const { isEmpty, isInitialLoading } = states(list)
    await show(list)
    expect(isEmpty.value).toBe(false)
    expect(isInitialLoading.value).toBe(true)

    total = 0
    onlineManager.setOnline(true)
    await wait(100)
    expect(isEmpty.value).toBe(true)
  })

  it('минулий фільтр був порожній, а на новий відповіді немає — теж не «нічого не знайдено»', async () => {
    total = 0
    const list = createList()
    const { isEmpty } = states(list)
    await show(list)
    expect(isEmpty.value).toBe(true)

    onlineManager.setOnline(false)
    list.filters.setTypes(['fuel'])
    await wait(1_000)
    expect(isEmpty.value).toBe(false)
  })
})

describe('список вимкнено', () => {
  it('рядки не лишаються притіненими назавжди', async () => {
    const isReady = ref(true)
    const list = createList({ enabled: () => isReady.value })
    await show(list)
    isReady.value = false
    list.filters.setTypes(['fuel'])
    await wait(1_000)
    expect(list.data.rows.value).toHaveLength(PER_PAGE)
    expect(list.data.isRefreshing.value).toBe(false)
    expect(list.data.isLoading.value).toBe(false)
  })

  it('сервер ще не питали — «нічого не знайдено» казати рано', async () => {
    const list = createList({ enabled: () => false })
    const { isEmpty } = states(list)
    await show(list)
    expect(requests).toHaveLength(0)
    expect(isEmpty.value).toBe(false)
  })
})
