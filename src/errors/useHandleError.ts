// Показ помилки мутації чи запиту: ЄДИНЕ місце, де вона стає видимою людині.
// Як саме показати (тост, стор сповіщень, кнопка «Увійти») вирішує проєкт: `SharedConfig.notifyError`.

import axios from 'axios'
import { AppError } from '../api/errors'
import { SharedConfig } from '../config'
import { ActionCancelledError } from './actionCancelled'
import { ApiErrorHelper } from './apiError.helper'
import { FormErrorScope } from './formErrorScope'

const logged = new WeakSet<object>()

/**
 * Баг нашого коду — у консоль, хоч людині й показали загальний текст. Одну помилку — раз: про неї
 * кажуть і мутація, і форма. Усе, що прийшло з мережі, перехоплювач загортає в AppError.
 */
export function logUnexpected(error: unknown): void {
  if (error instanceof AppError || error instanceof ActionCancelledError) return
  if (typeof error === 'object' && error !== null) {
    if (logged.has(error)) return
    logged.add(error)
  }
  console.error('-- Unhandled error --', error)
}

export function handleApiError(error: unknown): void {
  // Скасований запит — не помилка: ми самі обірвали застарілий при зміні фільтра.
  if (axios.isCancel(error)) return
  // Людина закрила діалог, без якого дію не виконати.
  if (error instanceof ActionCancelledError) return
  logUnexpected(error)

  const notify = (): void => {
    const text = ApiErrorHelper.message(error)
    // Однакова помилка (ретраї, кілька запитів) — один тост, а не стос.
    const codes = error instanceof AppError
      ? (error.problem?.errors ?? []).map(({ code }) => code).sort().join(',')
      : ''

    SharedConfig.get().notifyError(text, {
      id: error instanceof AppError ? `${error.status}:${codes}:${text}` : text,
      isSessionExpired: ApiErrorHelper.isSessionExpired(error),
    })
  }

  // Іде сабміт форми: помилку поля вона покаже під полем; тост — лише якщо не покаже.
  if (FormErrorScope.defer(error, notify)) return
  notify()
}

export function useHandleError() {
  return { handleError: handleApiError }
}
