import { describe, expect, it } from 'vitest'
import { isModalEscape } from '../../src/helpers/modalEscape.helper'

const target = (attribute?: string) =>
  ({ closest: (selector: string) => (attribute && selector.includes(`[${attribute}]`) ? {} : null) }) as unknown as EventTarget
const esc = (over: Partial<Pick<KeyboardEvent, 'repeat' | 'defaultPrevented' | 'target'>> = {}) =>
  isModalEscape({ repeat: false, defaultPrevented: false, target: target(), ...over })

describe('isModalEscape', () => {
  it('closes on a plain Esc', () => {
    expect(esc()).toBe(true)
    expect(esc({ target: null })).toBe(true)
  })

  it('closes from a date or time segment, where reka prevents every key', () => {
    expect(esc({ defaultPrevented: true, target: target('data-reka-date-field-segment') })).toBe(true)
    expect(esc({ defaultPrevented: true, target: target('data-reka-time-field-segment') })).toBe(true)
  })

  it('leaves an Esc somebody has already handled', () => {
    expect(esc({ defaultPrevented: true })).toBe(false)
    expect(esc({ defaultPrevented: true, target: null })).toBe(false)
  })

  it('ignores a held key, also in a segment', () => {
    expect(esc({ repeat: true })).toBe(false)
    expect(esc({ repeat: true, defaultPrevented: true, target: target('data-reka-date-field-segment') })).toBe(false)
  })
})
