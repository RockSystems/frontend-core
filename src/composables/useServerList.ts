// Стор серверного списку з однієї схеми адреси: фільтри, сеттери, синк з
// адресою, запит порціями при прокрутці й помилки.
//
// Чому так: дванадцять сторів списків були однією схемою, переписаною руками.
// Кожен фільтр стояв у сторі тричі — ref, рядок у syncUrl і сеттер у
// неймспейсі `filters`, — і забутий рядок у syncUrl тихо губив фільтр після
// перезавантаження, а типи цього не ловили. Тут поля, ref'и й сеттери
// виводяться зі схеми адреси (UrlSchemaHelper), тож розійтися нічому.
//
// Що лишається фічі — те, що справді її: як стан лягає в параметри запиту
// (`params`) і яку фабрику запиту кликати (`query`, з `api/<feature>/*.queries.ts`).
//
// Імена — ті самі, що вже читають компоненти:
// • поле `types` → `filters.types` + `filters.setTypes`;
// • булеве `isLeasing` → `filters.isLeasing` + `filters.setLeasing`;
// • текст із дебаунсом (`debounced`) → `filters.searchDraft` (пише UI) +
//   `filters.setSearch`, а в запит іде відставлений `filters.search`;
// • пара `sortBy` / `sortDirection` → `filters.setSort(by, dir)` (useServerTable);
// • пара `managerIds` / `isWithoutManager` взаємовиключна (useManagerFilter).
//
// Що бачить людина після збою, без мережі, опівночі чи на іншій сторінці — docs/lists.md.

import {
  useInfiniteQuery,
  type DataTag,
  type InfiniteData,
  type QueryKey,
  type UseInfiniteQueryOptions,
} from '@tanstack/vue-query'
import { useDocumentVisibility } from '@vueuse/core'
import { computed, ref, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import { useDebouncedFilter, useManagerFilter, useSortState } from './useFilterState'
import { useHandleError } from '../errors/useHandleError'
import { DateHelper } from '../helpers/date.helper'
import type { Period } from '../helpers/period.helper'
import { PeriodPresetsHelper } from '../helpers/periodPresets.helper'
import { LOAD_MORE_RETRY_MS } from '../lib/timings'
import type { SortDirection } from './useServerTable'

/** Поля схеми, якими керує сам список, а не фільтри. */
type Reserved = 'page'

type StripIs<K extends string> = K extends `is${infer Rest}` ? Rest : K
type SetterName<K extends string> = `set${Capitalize<StripIs<K>>}`

type FilterKeys<TState> = Exclude<keyof TState & string, Reserved>

/** Поле з `defaults` після читання адреси вже не порожнє — і тип це знає. */
type WithDefaults<TState, TDefaults extends keyof TState> = {
  [K in keyof TState]: K extends TDefaults ? NonNullable<TState[K]> : TState[K]
}

/** Рядок списку з відповіді виду `{ data: Row[] }`. */
type RowOf<TResponse> = TResponse extends { data: ReadonlyArray<infer TRow> } ? TRow : unknown
type TextKeys<TState> = { [K in FilterKeys<TState>]: TState[K] extends string ? K : never }[FilterKeys<TState>]

/** Те, що потрібно кнопці «Скинути фільтри» (FiltersBar, порожня таблиця). */
export interface ResettableFilters {
  /** Хоч один фільтр відрізняється від чистої адреси. */
  isFiltered: boolean
  reset(): void
}

/** Неймспейс `store.filters`: значення, чернетки текстових полів і сеттери. */
export type ListFilters<TState, TDebounced extends TextKeys<TState>> =
  & { isFiltered: Ref<boolean>; reset(): void }
  & { [K in FilterKeys<TState>]: Ref<TState[K]> }
  & { [K in TDebounced as `${K}Draft`]: Ref<string> }
  & { [K in FilterKeys<TState> as SetterName<K>]: (next: TState[K]) => void }
  & (TState extends { sortBy: infer TSortBy; sortDirection: SortDirection | null }
    ? { setSort(by: TSortBy, dir?: SortDirection | null): void }
    : unknown)

/** Фільтри ↔ адреса списку. */
export interface ListStateConfig<
  TState,
  TParams,
  TDebounced extends TextKeys<TState>,
  TDefaults extends FilterKeys<TState>,
> {
  /** Схема адреси фічі (`UrlSchemaHelper.create`): з неї — поля, ref'и й сеттери. */
  url: { read: () => TState; write: (state: TState) => void; blank: () => TState }
  /** Поля стану, що не фільтри (вкладка, вид подання): «Скинути фільтри» їх лишає. */
  keep?: readonly FilterKeys<TState>[]
  /** Значення поля, коли в адресі його немає (період за замовчуванням тощо). */
  defaults?: { [K in TDefaults]: () => NonNullable<TState[K]> }
  /** Текстові поля з дебаунсом: UI пише чернетку, у запит іде відставлене. */
  debounced?: readonly TDebounced[]
  /** Як стан лягає в параметри запиту — імена й формат бека. */
  params: (state: Omit<WithDefaults<TState, TDefaults>, Reserved>) => TParams
  /** Правка стану, прочитаного з адреси: недопустиме значення замінюємо, а не шлемо на бек. */
  fromUrl?: (state: TState) => TState
  /** Правка стану перед записом в адресу: поле, що зараз нічого не значить, не тримаємо. */
  toUrl?: (state: TState) => TState
}

/** Опції нескінченної фабрики (`infiniteQueryOptions`): порції — сторінки бека. */
/** Решту (initialPageParam, getNextPageParam) задає фабрика — тут лише тип відповіді в ключі. */
type InfiniteListQueryOptions<TResponse> = { queryKey: DataTag<QueryKey, InfiniteData<TResponse, unknown>, unknown> }

/** Як дістати рядки з порції — без адреси й фільтрів. */
export interface InfiniteRowsConfig<TParams, TResponse, TRow> {
  /** Нескінченна фабрика з `api/<feature>/*.queries.ts` (`DriversQueries.list`). */
  query: (params: TParams) => InfiniteListQueryOptions<TResponse>
  enabled?: MaybeRefOrGetter<boolean>
  /** Рядки порції; за замовчуванням `response.data`. */
  rows?: (response: TResponse) => readonly TRow[] | undefined
  /** Ключ рядка для зведення порцій; за замовчуванням `row.id`, без нього — обовʼязковий. */
  rowId?: (row: TRow) => string
  /** Скільки всього за фільтром; за замовчуванням `response.meta.total` або `response.total`. */
  total?: (response: TResponse) => number
}

export interface ServerInfiniteListConfig<
  TState,
  TParams,
  TResponse,
  TRow,
  TDebounced extends TextKeys<TState>,
  TDefaults extends FilterKeys<TState>,
> extends ListStateConfig<TState, TParams, TDebounced, TDefaults>, InfiniteRowsConfig<TParams, TResponse, TRow> {}

/**
 * Список з підвантаженням порцій при прокрутці — для віртуалізованих таблиць.
 * Фільтри й адреса ті самі, що в `useServerList`, тільки сторінки в адресі немає:
 * нова вибірка завжди починається з першої порції.
 */
export function useServerInfiniteList<
  TState extends Record<string, unknown> & { page: number },
  TParams extends object,
  TResponse,
  TRow = RowOf<TResponse>,
  TDebounced extends TextKeys<TState> = never,
  TDefaults extends FilterKeys<TState> = never,
>(config: ServerInfiniteListConfig<TState, TParams, TResponse, TRow, TDebounced, TDefaults>) {
  const { filters, chosen, state, params, load, refreshToday, applyDrafts, discardDrafts } = useListState(config)

  // Сторінки в адресі немає: посилання завжди відкриває список з початку.
  function syncUrl(): void {
    const next = { ...state.value, page: 1 } as unknown as TState
    config.url.write(config.toUrl ? config.toUrl(next) : next)
  }

  /**
   * Фільтри заново з адреси, як при першому відкритті. Стор живе довше за
   * сторінку: без цього посилання чи збережений вигляд, відкриті поверх уже
   * створеного стора, перезаписав би його старий стан.
   */
  function readUrl(): void {
    load(config.fromUrl ? config.fromUrl(config.url.read()) : config.url.read())
  }

  const { data: rows, query } = useInfiniteRows(config, params)
  const isShown = ref(false)

  // Адреса належить сторінці, яка на екрані: стор живе й після переходу, і його запис поставив би
  // свої фільтри в чужу адресу. Стежимо за тим, що обрала людина, а не за датами: нові дати того
  // самого відносного періоду адреси не міняють, у ній код.
  watch(chosen, () => { if (isShown.value) syncUrl() }, { deep: true })

  const data = {
    ...rows,
    /**
     * Таблиця на екрані чи ні: кличе її onMounted / onUnmounted. Адреси показ не пише: таблиця
     * монтується раніше за сторінку, і запис затер би фільтри з посилання, які та ще не прочитала.
     */
    setShown: (next: boolean): void => {
      isShown.value = next
      if (next) refreshToday()
      else discardDrafts()
      rows.setShown(next)
    },
  }

  // Повернулись у вкладку, відкриту з учора. Опівночі самі нічого не міняємо: перезапит прокрутив
  // би таблицю на початок під руками в людини.
  watch(useDocumentVisibility(), (visibility) => { if (visibility === 'visible' && isShown.value) refreshToday() })

  return { filters, data, syncUrl, readUrl, applyDrafts, state, params, query }
}

/**
 * Порції без адреси: для списку, що живе не на своїй сторінці (вкладки картки
 * водія), і як ядро `useServerInfiniteList`.
 *
 * Між порціями хтось міг додати чи прибрати рядок, і зсув сторінок повторив би
 * рядок — тому зводимо порції за id.
 */
export function useInfiniteRows<TParams, TResponse, TRow = RowOf<TResponse>>(
  config: InfiniteRowsConfig<TParams, TResponse, TRow>,
  params: Readonly<Ref<TParams>>,
) {
  const { handleError } = useHandleError()

  // Стор Pinia живе довше за сторінку: без цього запит лишався б «активним» і в
  // картці водія, і кожна зміна там перезапитувала б усі прогорнуті порції у фоні.
  // Вимкнений — неактивний: інвалідація лише позначає його й обрізає до першої порції.
  const isShown = ref(false)
  const isEnabled = computed(() => isShown.value && toValue(config.enabled) !== false)

  const query = useInfiniteQuery(() => ({
    ...config.query(params.value),
    enabled: isEnabled.value,
  }) as unknown as UseInfiniteQueryOptions<TResponse, Error, InfiniteData<TResponse, unknown>, QueryKey, unknown>)

  // Наступну порцію список повторює сам, і тост на кожну спробу вискакував би щохвилини над людиною,
  // яка нічого не робить. Про збій кажемо раз: удруге — коли порція вже приходила чи просила людина.
  let isFailureTold = false
  watch(query.error, (error) => {
    const isNextPage = query.isFetchNextPageError.value
    if (error && !(isNextPage && isFailureTold)) handleError(error)
    isFailureTold = isNextPage
  })

  const rowsOf = (response: TResponse): readonly TRow[] =>
    (config.rows ? config.rows(response) : (response as { data?: readonly TRow[] }).data) ?? []

  // «Без id — rowId обовʼязковий» умовним типом не виразити: TS тоді губить вивід
  // відповіді з лямбди-фабрики. Тож перевірка тут, і гучна: тихо злиті в один
  // рядок порції виглядали б як «дані зникли». Числовий id (автоінкремент) — теж id.
  const idOf = (row: TRow): string => {
    const id = config.rowId ? config.rowId(row) : (row as { id?: unknown }).id
    if (typeof id === 'number' && Number.isFinite(id)) return String(id)
    if (typeof id !== 'string') throw new Error('useInfiniteRows: row has no id, pass rowId')
    return id
  }

  const rows = computed<TRow[]>(() => {
    const seen = new Set<string>()

    return (query.data.value?.pages ?? []).flatMap(rowsOf).filter((row) => {
      const id = idOf(row)
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
  })

  const first = computed(() => query.data.value?.pages[0])

  // Відповіді на цю вибірку ще немає: на екрані порожньо або рядки минулої. Без мережі запит стоїть
  // на паузі й `isFetching` каже «ні», тож старі рядки видавали себе за нові. Вимкнений запит
  // нічого не чекає: інакше рядки лишились би притіненими назавжди.
  const isAwaited = computed(() => isEnabled.value && (query.isPending.value || query.isPlaceholderData.value))
  const isLoading = computed(() => query.isFetching.value || isAwaited.value)

  const canLoadMore = (): boolean =>
    isEnabled.value && query.hasNextPage.value && !query.isFetching.value && !query.isPaused.value

  /** Збої наступної порції підряд: скільки їх і коли був останній. */
  const failed = { count: 0, at: 0 }

  /** Чи чекати зі спробою. Просять щомиті, доки кінець списку на екрані, — без пауз це сотні запитів. */
  function isPausedAfterFailure(): boolean {
    if (!query.isFetchNextPageError.value) {
      failed.count = failed.at = 0
      return false
    }
    if (failed.at !== query.errorUpdatedAt.value) {
      failed.at = query.errorUpdatedAt.value
      failed.count++
    }

    const pause = LOAD_MORE_RETRY_MS[Math.min(failed.count, LOAD_MORE_RETRY_MS.length) - 1]
    return document.hidden || Date.now() < failed.at + pause
  }

  /** Порцію просить людина: чекати нема чого, і про новий збій вона має почути. */
  function retryMore(): void {
    if (!canLoadMore()) return
    isFailureTold = false
    void query.fetchNextPage()
  }

  function loadMore(): void {
    // Кнопка проєкту кличе те саме, що прокрутка й таймери; паузи — лише для них.
    if (window.event?.type === 'click') return retryMore()
    if (canLoadMore() && !isPausedAfterFailure()) void query.fetchNextPage()
  }

  const data = {
    rows,
    /** Скільки всього за фільтром; null — перша порція ще не приїхала. */
    total: computed<number | null>(() => {
      const response = first.value
      if (response === undefined) return null
      if (config.total) return config.total(response)

      // `meta.total` — сторінка `Paged`; `total` у корені — списки, що розгортають її в API-шарі.
      const page = response as { meta?: { total: number }; total?: number }

      return page.meta?.total ?? page.total ?? 0
    }),
    /** Іде будь-який запит, і наступна порція теж; без мережі — чекаємо на неї. */
    isLoading,
    isLoadingMore: query.isFetchingNextPage,
    /**
     * Вибірку перечитують (інший фільтр, оновлення після дії): рядки на екрані
     * застаріли — їх і притінює `TableBodyRow`. Наступна порція — не те: уже
     * завантажені рядки свіжі, і блимати ними нема чого.
     */
    isRefreshing: computed(() => isLoading.value && !query.isFetchingNextPage.value),
    hasMore: query.hasNextPage,
    /**
     * Вибірку не прочитано, показати нічого. Збій наступної порції чи перечитування сюди не
     * входить: рядки є, а екрани за цим прапорцем міняють їх на «не вдалося».
     */
    isError: computed(() => query.isError.value && query.data.value === undefined),
    /** Наступна порція не прийшла; рядки лишились. Для кнопки `retryMore` у підвалі таблиці. */
    isLoadMoreFailed: computed(() => query.isFetchNextPageError.value && !query.isFetching.value),
    /**
     * Наступна порція, якщо є і жоден запит зараз не йде (посеред іншого її проігнорують).
     * Кличуть скільки завгодно: після збою спроби йдуть із паузами LOAD_MORE_RETRY_MS.
     */
    loadMore,
    /** «Повторити» наступну порцію зараз, без паузи. */
    retryMore,
    /** Таблиця на екрані чи ні: кличе її onMounted / onUnmounted. */
    setShown: (next: boolean): void => { isShown.value = next },
    /** «Повторити» в картці таблиці після помилки. */
    refetch: (): void => { void query.refetch() },
  }

  return { data, query }
}

/**
 * Фільтри зі схеми адреси: ref'и, чернетки, сеттери, «Скинути фільтри» і знімок
 * стану з параметрами запиту.
 */
function useListState<
  TState extends Record<string, unknown> & { page: number },
  TParams extends object,
  TDebounced extends TextKeys<TState>,
  TDefaults extends FilterKeys<TState>,
>(config: ListStateConfig<TState, TParams, TDebounced, TDefaults>) {
  const initial = config.fromUrl ? config.fromUrl(config.url.read()) : config.url.read()
  const debounced = new Set<string>(config.debounced ?? [])

  // День, на який пораховані відносні періоди («останні 30 днів»). Стор живе довше за добу, тож без
  // нього список назавжди лишався б на датах першого відкриття.
  const today = ref(DateHelper.toJSONDate(new Date()))
  const refreshToday = (): void => { today.value = DateHelper.toJSONDate(new Date()) }

  // === стан фільтрів зі схеми =============================================
  // `values` бачать таблиця й запит, `choices` — обране людиною: різняться лише датами
  // відносного періоду.
  const values: Record<string, Ref<unknown>> = {}
  const choices: Record<string, Ref<unknown>> = {}
  const drafts: Record<string, Ref<string>> = {}
  const pending: Array<{ flush: () => void; discard: () => void }> = []
  const setters: Record<string, (next: never) => void> = {}

  const fields = Object.keys(initial).filter(key => key !== 'page' && key !== 'sortBy' && key !== 'sortDirection')
  const hasManagers = 'managerIds' in initial && 'isWithoutManager' in initial

  for (const field of fields) {
    if (hasManagers && (field === 'managerIds' || field === 'isWithoutManager')) continue

    const fallback = (config.defaults as Record<string, (() => unknown) | undefined> | undefined)?.[field]
    const start = initial[field] ?? fallback?.() ?? initial[field]
    const setterName = `set${capitalize(stripIs(field))}`

    if (debounced.has(field)) {
      const { committed, draft, flush, discard } = useDebouncedFilter(String(start ?? ''))
      values[field] = committed
      drafts[`${field}Draft`] = draft
      pending.push({ flush, discard })
      setters[setterName] = (next: never) => { draft.value = next }

      continue
    }

    const choice = ref(start)
    const value = computed({
      get: () => {
        void today.value
        return isPeriod(choice.value) ? PeriodPresetsHelper.onToday(choice.value) : choice.value
      },
      set: (next) => { choice.value = next },
    })
    choices[field] = choice
    values[field] = value
    setters[setterName] = (next: never) => { value.value = next }
  }

  if (hasManagers) {
    const managers = useManagerFilter(initial.managerIds as string[], initial.isWithoutManager as boolean)
    values.managerIds = managers.managerIds
    values.isWithoutManager = managers.isWithoutManager
    setters.setManagerIds = managers.setManagerIds as (next: never) => void
    setters.setWithoutManager = managers.setWithoutManager as (next: never) => void
  }

  if ('sortBy' in initial && 'sortDirection' in initial) {
    const sort = useSortState(initial.sortBy as string | null, initial.sortDirection as SortDirection | null)
    values.sortBy = sort.sortBy
    values.sortDirection = sort.sortDirection
    setters.setSort = sort.setSort as (next: never) => void
  }

  // === «Скинути фільтри» ===================================================
  // Чистий стан — те, що дало б перше відкриття без параметрів: схема з
  // порожньої адреси, правка fromUrl і дефолти. Скидаємо на місці, без
  // перезавантаження: сортування й вкладка (`keep`) лишаються, де були.
  const blank = config.fromUrl ? config.fromUrl(config.url.blank()) : config.url.blank()
  const kept = new Set<string>([...SORT_FIELDS, ...(config.keep ?? [])])
  const resettable = Object.keys(values).filter(field => !kept.has(field))
  const cleanState = (): Record<string, unknown> => {
    const defaults = config.defaults as Record<string, (() => unknown) | undefined> | undefined

    return Object.fromEntries(resettable.map(field => [field, blank[field] ?? defaults?.[field]?.() ?? blank[field]]))
  }
  // Рахуємо разом зі станом (адреса, скидання), а не щодня: місяць чи дати за замовчуванням у списку
  // лишаються, і новий чистий стан назвав би їх фільтром, якого ніхто не ставив. Пресету це не
  // шкодить: його порівнюємо за кодом.
  const clean = shallowRef(cleanState())

  // Через toUrl: поле, яке зараз нічого не значить (період у черзі звірки), не
  // має вмикати кнопку, якої не видно за що натискати.
  const isFiltered = computed(() => {
    const shown = (next: Record<string, unknown>) =>
      (config.toUrl ? config.toUrl({ ...next, page: 1 } as unknown as TState) : next) as Record<string, unknown>
    const now = shown(state.value)
    const base = shown({ ...state.value, ...clean.value })

    return resettable.some(field => comparable(now[field]) !== comparable(base[field]))
  })

  function reset(): void {
    clean.value = cleanState()
    for (const field of resettable) {
      const next = structuredClone(clean.value[field])
      // Чернетку теж: інакше дебаунс за пів секунди повернув би старий пошук.
      const draft = drafts[`${field}Draft`]
      if (draft) draft.value = next as string
      values[field].value = next
    }
  }

  /** Увесь стан з прочитаної адреси: чого в ній немає — з `defaults`, як при першому відкритті. */
  function load(next: TState): void {
    clean.value = cleanState()
    for (const field of Object.keys(values)) {
      const fallback = (config.defaults as Record<string, (() => unknown) | undefined> | undefined)?.[field]
      const value = structuredClone(next[field] ?? fallback?.() ?? next[field])
      const draft = drafts[`${field}Draft`]
      if (draft) draft.value = value as string
      values[field].value = value
    }
  }

  /** Знімок відставлених значень — те, що йде в запит і в адресу. */
  const state = computed(() => snapshot(values) as Omit<WithDefaults<TState, TDefaults>, Reserved>)
  const chosen = computed(() => snapshot({ ...values, ...choices }))

  const params = computed(() => config.params(state.value))

  /**
   * Параметри разом із щойно набраним пошуком — для вивантаження й масових дій: пошук чекає на
   * паузу в наборі, і `params` ще секунду тримали б старий фільтр під новим текстом у полі.
   */
  function applyDrafts(): TParams {
    pending.forEach(({ flush }) => flush())
    return params.value
  }

  /** Набране, але не застосоване — назад до застосованого. */
  function discardDrafts(): void {
    pending.forEach(({ discard }) => discard())
  }

  const filters = { ...values, ...drafts, ...setters, isFiltered, reset } as unknown as ListFilters<WithDefaults<TState, TDefaults>, TDebounced>

  return { filters, chosen, state, params, load, refreshToday, applyDrafts, discardDrafts }
}

function snapshot(fields: Record<string, Ref<unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([field, value]) => [field, value.value]))
}

function isPeriod(value: unknown): value is Period {
  return value !== null && typeof value === 'object' && 'from' in value && 'to' in value
}

/** Сортування — не фільтр: скидання його не чіпає. */
const SORT_FIELDS = ['sortBy', 'sortDirection', 'sort'] as const

/** Рядок для порівняння зі станом: порядок вибраних опцій і ключів не важить, відносний період — за кодом. */
function comparable(value: unknown): string {
  if (isPeriod(value) && value.preset) return value.preset
  if (Array.isArray(value)) return JSON.stringify(value.map(item => comparable(item)).sort())
  if (value !== null && typeof value === 'object') {
    return JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
  }

  return JSON.stringify(value ?? null)
}

function stripIs(field: string): string {
  return /^is[A-Z]/.test(field) ? field.slice(2) : field
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}
