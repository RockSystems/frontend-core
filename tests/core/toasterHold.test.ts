import { effectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToasterHold } from '../../src/composables/useToasterHold'

describe('useToasterHold', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('keeps the stack expanded while the pointer is over it and shortly after it slips off', () => {
    const scope = effectScope()
    const toaster = scope.run(() => useToasterHold(700))!

    toaster.hold()
    expect(toaster.isHeld.value).toBe(true)

    // Закрили тост — список коротшає, курсор на мить поза ним…
    toaster.release()
    vi.advanceTimersByTime(300)
    expect(toaster.isHeld.value).toBe(true)

    // …і тут же над наступним тостом: стопка так і не згорталась.
    toaster.hold()
    vi.advanceTimersByTime(1000)
    expect(toaster.isHeld.value).toBe(true)

    toaster.release()
    vi.advanceTimersByTime(700)
    expect(toaster.isHeld.value).toBe(false)

    scope.stop()
  })
})
