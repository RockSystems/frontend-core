// Нечіткий пошук по списку в памʼяті (fuse.js).
//
// Навіщо не `includes`: підрядок вимагає точного збігу з початку слова й у
// правильному порядку. «сервіс тр» не знайде «Транспортний сервіс», а одна
// одруківка або зайвий пробіл дають порожній список — схоже на баг, хоча
// шукане є.
//
// Індекс тримаємо в computed: він перебудовується на зміну items, а не на
// кожне натискання клавіші (перебудова на символ — найдорожче, що тут можна
// зробити).

import Fuse, { type IFuseOptions } from 'fuse.js'
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import { SearchHelper } from '../helpers/search.helper'

// threshold 0.35 — компроміс: тримає одруківку й інше закінчення слова, але не
// віддає випадкове. ignoreLocation обовʼязковий: без нього збіг у кінці рядка
// важить менше за збіг на початку, і пошук за прізвищем у «Імʼя Прізвище» або
// за другим словом у назві парку працює гірше.
const DEFAULT_OPTIONS = {
  threshold: 0.35,
  ignoreLocation: true,
  minMatchCharLength: 1,
  includeScore: true,
} as const satisfies IFuseOptions<unknown>

/**
 * Порожній запит віддає весь список як є — фільтр вмикається лише коли є що
 * шукати. Порядок результатів пошуку — за релевантністю (fuse), не вихідний.
 * Шукає й за варіантами запиту (`SearchHelper.variants`, напр. інша розкладка).
 */
export function useFuzzySearch<T>(
  items: MaybeRefOrGetter<readonly T[]>,
  query: MaybeRefOrGetter<string>,
  keys: ReadonlyArray<string>,
): ComputedRef<T[]> {
  const index = computed(() => new Fuse(toValue(items), { ...DEFAULT_OPTIONS, keys: [...keys] }))

  return computed(() => {
    const variants = SearchHelper.variants(toValue(query))
    if (variants.length === 0) return [...toValue(items)]

    // Елемент знайшовся за кількома варіантами — стоїть за найкращим збігом.
    const best = new Map<number, number>()
    for (const variant of variants) {
      for (const { refIndex, score = 1 } of index.value.search(variant)) {
        best.set(refIndex, Math.min(score, best.get(refIndex) ?? Number.POSITIVE_INFINITY))
      }
    }

    const list = toValue(items)

    return [...best].sort(([, a], [, b]) => a - b).map(([at]) => list[at])
  })
}
