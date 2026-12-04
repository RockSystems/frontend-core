// Варіанти запиту для пошуку в списку в памʼяті: як набрали і як хотіли
// набрати (`SharedConfig.searchVariants`, напр. інша розкладка). Перемикач мови
// забувають усі, а «ghbdtn» замість «привет» не має давати порожній список.

import { SharedConfig } from '../config'

export class SearchHelper {
  /** Запит і його варіанти — малими літерами, без порожніх і дублів. Порожній запит — `[]`. */
  static variants(query: string): string[] {
    const text = query.trim().toLowerCase()
    if (text === '') return []

    const extra = SharedConfig.get().searchVariants?.(text) ?? []

    return [...new Set([text, ...extra.map(variant => variant.trim().toLowerCase())])].filter(Boolean)
  }
}
