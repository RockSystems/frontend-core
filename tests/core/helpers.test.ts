import type { AxiosResponse } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import BaseApi from '../../src/api'
import type { PaginatedResponse } from '../../src/api/types'
import { fetchAllWithoutPagination } from '../../src/api/utils'
import { DateHelper } from '../../src/helpers/date.helper'
import { DownloadHelper } from '../../src/helpers/download.helper'
import { NumberHelper } from '../../src/helpers/number.helper'

describe('NumberHelper.round', () => {
  it('rounds the way Intl formats the same number as a string, for both signs', () => {
    const intl = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })
    const samples = [1.005, 1.255, 10.235, 8.345, 1234.565, 1234567.565, 0.615, 0.1 + 0.2, 99.995, 0.004]

    for (const sample of samples.flatMap(value => [value, -value])) {
      const expected = Number(intl.format(String(sample) as unknown as number)) + 0
      expect(NumberHelper.round(sample), String(sample)).toBe(expected)
    }
  })

  it('has no negative zero, survives huge numbers and does not hide NaN', () => {
    expect(Object.is(NumberHelper.round(-0.001), 0)).toBe(true)
    expect(NumberHelper.round(1e21) / 1e21).toBeCloseTo(1, 10)
    expect(NumberHelper.round(1e-7)).toBe(0)
    expect(NumberHelper.round(NaN)).toBeNaN()
  })
})

describe('DateHelper', () => {
  it('works as a plain reference: callers alias it', () => {
    const { format, formatDateTime, toJSONDate, isJSONDate } = DateHelper

    expect(format('2026-01-23')).toBe('23.01.2026')
    expect(formatDateTime('2026-01-23T14:30')).toBe('23.01.2026 14:30')
    expect(toJSONDate('2026-01-23')).toBe('2026-01-23')
    expect(isJSONDate('2026-02-31')).toBe(false)
  })

  it('never sends "Invalid Date" to the server', () => {
    expect(DateHelper.toJSONDate('nonsense')).toBe('')
    expect(DateHelper.toJSONDate(null)).toBe('')
  })
})

describe('DownloadHelper.filenameFromDisposition', () => {
  it('prefers the UTF-8 name', () => {
    expect(DownloadHelper.filenameFromDisposition(`attachment; filename=x.pdf; filename*=UTF-8''%D0%B7.pdf`)).toBe('з.pdf')
  })

  it('falls back instead of throwing when the encoding is broken', () => {
    expect(DownloadHelper.filenameFromDisposition(`attachment; filename="r.xlsx"; filename*=UTF-8''100%.xlsx`)).toBe('r.xlsx')
    expect(DownloadHelper.filenameFromDisposition(`attachment; filename*=UTF-8''100%.xlsx`)).toBeNull()
  })

  it('keeps a semicolon inside quotes', () => {
    expect(DownloadHelper.filenameFromDisposition('attachment; filename="a;b.pdf"')).toBe('a;b.pdf')
  })
})

describe('api', () => {
  it('joins paths when some part is empty', () => {
    class Child extends BaseApi {
      constructor(protected readonly baseUrl: string, parent?: BaseApi) { super(parent) }
      url(path: string): string { return this.joinPath(this.fullBaseUrl, path) }
    }

    expect(new Child('').url('me')).toBe('me')
    expect(new Child('', new Child('/api/v1')).url('me')).toBe('/api/v1/me')
    expect(new Child('users', new Child('/api/v1')).url('')).toBe('/api/v1/users')
  })

  it('stops at the last page even if the server keeps answering with the first one', async () => {
    const page = { data: [1], links: { next: '?page=2' }, meta: { current_page: 1, last_page: 3 } }
    const fetch = vi.fn(async () => ({ data: page }) as unknown as AxiosResponse<PaginatedResponse<number>>)

    expect(await fetchAllWithoutPagination(fetch)).toEqual([1, 1, 1])
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})
