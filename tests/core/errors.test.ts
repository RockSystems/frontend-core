import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../src/api/errors'
import { ApiProblemHelper } from '../../src/api/errors/apiProblem'
import { SharedConfig } from '../../src/config'
import { ActionCancelledError } from '../../src/errors/actionCancelled'
import { ApiErrorHelper } from '../../src/errors/apiError.helper'
import { FormErrorScope } from '../../src/errors/formErrorScope'
import { handleApiError } from '../../src/errors/useHandleError'

const notifyError = vi.fn()

function configure(errors: Record<string, unknown> = {}): void {
  SharedConfig.configure({
    notifyError,
    errors: {
      codes: {
        VALIDATION_FAILED: 'check the fields',
        FORBIDDEN: 'no rights',
        NOT_ENOUGH: (meta: { left: number }) => `left ${meta.left}`,
      },
      byStatus: { 0: 'no network', 404: 'not found' },
      serverError: 'server broke',
      timeout: 'too slow',
      fallback: 'something went wrong',
      rule: (entry: { field?: string }) => `rule for ${entry.field ?? 'nothing'}`,
      ...errors,
    },
  } as never)
}

function apiError(status: number, body: unknown): AppError {
  const error = new AppError(status, 'http error')
  error.problem = ApiProblemHelper.parse(body, status)

  return error
}

const validation = (field: string) => ({ code: 'VALIDATION_FAILED', field, meta: { rule: 'required' } })

beforeEach(() => {
  notifyError.mockClear()
  configure()
})

describe('ApiErrorHelper.message', () => {
  it('walks the fallback chain', () => {
    expect(ApiErrorHelper.message(new Error('bug'))).toBe('something went wrong')

    const timeout = new AppError(0, 'timeout')
    timeout.isTimeout = true
    expect(ApiErrorHelper.message(timeout)).toBe('too slow')

    expect(ApiErrorHelper.message(new AppError(0, 'network'))).toBe('no network')
    expect(ApiErrorHelper.message(new AppError(404, 'html'))).toBe('not found')
    expect(ApiErrorHelper.message(new AppError(503, 'html'))).toBe('server broke')
    expect(ApiErrorHelper.message(new AppError(418, 'html'))).toBe('something went wrong')
  })

  it('uses the code text, with meta when the text needs it', () => {
    const error = apiError(403, { code: 'FORBIDDEN', errors: [{ code: 'NOT_ENOUGH', meta: { left: 3 } }] })

    expect(ApiErrorHelper.message(error)).toBe('left 3')
  })

  it('falls back to the category when the entry code is unknown', () => {
    const error = apiError(403, { code: 'FORBIDDEN', errors: [{ code: 'NEW_CODE' }] })

    expect(ApiErrorHelper.message(error)).toBe('no rights')
  })

  it('explains a lone validation entry by its rule, several entries by the category', () => {
    expect(ApiErrorHelper.message(apiError(422, { code: 'VALIDATION_FAILED', errors: [validation('name')] })))
      .toBe('rule for name')
    expect(ApiErrorHelper.message(apiError(422, { code: 'VALIDATION_FAILED', errors: [validation('name'), validation('age')] })))
      .toBe('check the fields')
  })

  it('prefers an application code over a validation entry that comes first', () => {
    const error = apiError(422, {
      code: 'VALIDATION_FAILED',
      errors: [validation('name'), { code: 'NOT_ENOUGH', meta: { left: 1 } }],
    })

    expect(ApiErrorHelper.message(error)).toBe('left 1')
  })

  it('shows detail only when the project asks for it', () => {
    const body = { code: 'SOME_OWN_CODE', detail: 'human reason', errors: [] }

    expect(ApiErrorHelper.message(apiError(418, body))).toBe('something went wrong')

    configure({ showDetail: true })
    expect(ApiErrorHelper.message(apiError(418, body))).toBe('human reason')
  })

  it('ignores a body that is not ours', () => {
    const laravelDefault = { message: 'The name field is required.', errors: { name: ['required'] } }

    expect(ApiErrorHelper.message(apiError(404, laravelDefault))).toBe('not found')
  })
})

describe('ApiErrorHelper.applyToForm', () => {
  const body = { code: 'VALIDATION_FAILED', errors: [validation('license_plate'), validation('payment_date'), validation('gone')] }

  it('maps fields: exact, camelCase, map, and warns about the rest', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setErrors = vi.fn()

    const result = ApiErrorHelper.applyToForm(
      apiError(422, body),
      { setErrors, fieldPaths: ['licensePlate', 'month'] },
      { payment_date: 'month' },
    )

    expect(result).toBe(true)
    expect(setErrors).toHaveBeenCalledWith({
      licensePlate: 'rule for license_plate',
      month: 'rule for payment_date',
    })
    expect(warn).toHaveBeenCalledWith(expect.any(String), ['gone'])
    warn.mockRestore()
  })

  it('finds an array row: the server counts with dots, the form with brackets', () => {
    const setErrors = vi.fn()
    const error = apiError(422, { code: 'VALIDATION_FAILED', errors: [validation('trip_parts.10.loading_at'), validation('files.0')] })
    ApiErrorHelper.applyToForm(error, { setErrors, fieldPaths: ['tripParts[10].loadingAt', 'files[0]'] })

    expect(setErrors).toHaveBeenCalledWith({ 'tripParts[10].loadingAt': 'rule for trip_parts.10.loading_at', 'files[0]': 'rule for files.0' })
  })

  it('does nothing for anything but 422', () => {
    const setErrors = vi.fn()

    expect(ApiErrorHelper.applyToForm(new AppError(500, 'x'), { setErrors, fieldPaths: [] })).toBe(false)
    expect(setErrors).not.toHaveBeenCalled()
  })

  it('takes project rules: a field resolver and an entry that names several fields', () => {
    configure({
      resolveField: (path: string) => (path === 'price.amount' ? 'price' : undefined),
      fieldsOf: (entry: { code: string; field?: string; meta?: { missing?: string[] } }) =>
        entry.field ? [entry.field] : entry.meta?.missing ?? [],
    })
    const setErrors = vi.fn()

    ApiErrorHelper.applyToForm(
      apiError(422, {
        code: 'VALIDATION_FAILED',
        errors: [validation('price.amount'), { code: 'NOT_ENOUGH', meta: { left: 0, missing: ['a', 'b'] } }],
      }),
      { setErrors, fieldPaths: ['price', 'a', 'b'] },
    )

    expect(setErrors).toHaveBeenCalledWith({ price: 'rule for price.amount', a: 'left 0', b: 'left 0' })
  })
})

describe('the default Laravel 422 body: { message, errors: { field: [texts] } }', () => {
  // Хвіст дописує сам Laravel, і без перекладу в проєкті він англійський.
  const laravel = (errors: unknown) => apiError(422, { message: 'Дата пізніше за сьогодні (and 1 more error)', errors })
  const twoFields = { hired_at: ['Дата пізніше за сьогодні', 'Невірний формат'], 'parts.0.rate': ['Ставка обовʼязкова'] }
  const formOf = (error: AppError) => {
    const setErrors = vi.fn()
    ApiErrorHelper.applyToForm(error, { setErrors, fieldPaths: ['hiredAt', 'parts[0].rate'] })
    return setErrors.mock.calls[0]?.[0]
  }

  it('puts the server text under its field when the project shows server texts', () => {
    configure({ showDetail: true })
    expect(formOf(laravel(twoFields))).toEqual({ hiredAt: 'Дата пізніше за сьогодні', 'parts[0].rate': 'Ставка обовʼязкова' })
    expect(ApiErrorHelper.fitsForm(laravel(twoFields), ['hiredAt', 'parts[0].rate'])).toBe(true)
  })

  it('without a form says the text of the first field, never the summary with its English tail', () => {
    configure({ showDetail: true, codes: {} })
    expect(ApiErrorHelper.message(laravel({ hired_at: ['Дата пізніше за сьогодні'] }))).toBe('Дата пізніше за сьогодні')
    expect(ApiErrorHelper.message(laravel(twoFields))).toBe('Дата пізніше за сьогодні')
  })

  it('names the field with the project text when server texts are not shown', () => {
    expect(formOf(laravel({ hired_at: ['The field is required.'] }))).toEqual({ hiredAt: 'rule for hired_at' })
  })

  it('a rule the project knows wins over the server text', () => {
    configure({ showDetail: true })
    const error = apiError(422, { code: 'VALIDATION_FAILED', errors: [{ ...validation('hiredAt'), detail: 'The field is required.' }] })
    expect(formOf(error)).toEqual({ hiredAt: 'rule for hiredAt' })
  })

  it('takes nothing else for a validation body', () => {
    expect(ApiProblemHelper.parse({ message: 'x', errors: twoFields }, 500)).toBeNull()
    for (const errors of [undefined, null, [], {}, 'x', { a: 'x' }, { a: [1] }, ['x']]) {
      expect(ApiProblemHelper.parse({ message: 'x', errors }, 422)).toBeNull()
    }
  })
})

describe('ApiErrorHelper.short', () => {
  const withShort = (short?: Record<string, string>, submitFailed?: string) => {
    SharedConfig.configure({
      notifyError,
      labels: { submitFailed },
      errors: { codes: {}, byStatus: {}, serverError: 's', timeout: 't', fallback: 'f', rule: () => 'r', short },
    } as never)
  }

  it('is off until the project gives the fallback word', () => {
    withShort({ FORBIDDEN: 'no rights' })
    expect(ApiErrorHelper.short(apiError(403, { code: 'FORBIDDEN' }))).toBeNull()
  })

  it('takes the entry code first, then the category, then the fallback word', () => {
    withShort({ FORBIDDEN: 'no rights', READ_ONLY: 'view only' }, 'failed')
    expect(ApiErrorHelper.short(apiError(403, { code: 'FORBIDDEN', errors: [{ code: 'READ_ONLY' }] }))).toBe('view only')
    expect(ApiErrorHelper.short(apiError(403, { code: 'FORBIDDEN' }))).toBe('no rights')
    expect(ApiErrorHelper.short(apiError(409, { code: 'CONFLICT' }))).toBe('failed')
    expect(ApiErrorHelper.short(new AppError(500, 'x'))).toBe('failed')
  })
})

describe('handleApiError', () => {
  it('stays silent when the person cancelled', () => {
    handleApiError(new ActionCancelledError())

    expect(notifyError).not.toHaveBeenCalled()
  })

  it('marks an expired session and gives the same error the same id', () => {
    handleApiError(new AppError(419, 'x'))
    handleApiError(new AppError(419, 'x'))

    const [first, second] = notifyError.mock.calls
    expect(first[1].isSessionExpired).toBe(true)
    expect(first[1].id).toBe(second[1].id)
  })

  it('logs a bug of our own and still tells the person', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    handleApiError(new Error('bug'))

    expect(log).toHaveBeenCalled()
    expect(notifyError).toHaveBeenCalledWith('something went wrong', expect.objectContaining({ isSessionExpired: false }))
    log.mockRestore()
  })
})

describe('form errors: a field error under the field, a form error in a toast', () => {
  const shown = ['name', 'payment_date', 'month']
  const fieldError = () => apiError(422, { code: 'VALIDATION_FAILED', errors: [validation('name'), validation('payment_date')] })

  it('fits the form only when every entry lands on a shown field', () => {
    expect(ApiErrorHelper.fitsForm(fieldError(), shown)).toBe(true)
    // Поле є у схемі, але не на екрані (не в shown) — це помилка форми.
    expect(ApiErrorHelper.fitsForm(fieldError(), ['name'])).toBe(false)
    expect(ApiErrorHelper.fitsForm(apiError(422, { code: 'BUSINESS_RULE_VIOLATION', errors: [{ code: 'NOT_ENOUGH', meta: { left: 1 } }] }), shown)).toBe(false)
    expect(ApiErrorHelper.fitsForm(new AppError(500, 'x'), shown)).toBe(false)
  })

  it('skips the toast for an error the form claimed', async () => {
    const error = fieldError()

    await FormErrorScope.run(async (claim) => {
      handleApiError(error)
      claim(error)
    })

    expect(notifyError).not.toHaveBeenCalled()
  })

  it('toasts at the end what the form did not claim: form errors, swallowed errors, other requests', async () => {
    await FormErrorScope.run(async () => {
      handleApiError(fieldError())
      expect(notifyError).not.toHaveBeenCalled()
    })

    expect(notifyError).toHaveBeenCalledTimes(1)
  })

  it('toasts once an error both the request and the form report', async () => {
    const error = apiError(403, { code: 'FORBIDDEN', errors: [{ code: 'FORBIDDEN' }] })

    await FormErrorScope.run(async () => {
      handleApiError(error)
      handleApiError(error)
    })

    expect(notifyError).toHaveBeenCalledTimes(1)
    expect(notifyError).toHaveBeenCalledWith('no rights', expect.anything())
  })

  it('toasts straight away when no form is submitting', () => {
    handleApiError(fieldError())

    expect(notifyError).toHaveBeenCalledTimes(1)
  })
})
