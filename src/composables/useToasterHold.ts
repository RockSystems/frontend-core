import { onScopeDispose, ref } from 'vue'

/**
 * Стопка тостів лишається розгорнутою, поки курсор над нею, і ще трохи після того, як він
 * «випав». sonner сам розгортає стопку за mouseenter/mouseleave списку: закрили тост — список
 * став коротшим, курсор опинився поза ним, стопка згорнулась, під курсором зʼявився інший тост,
 * вона знову розгорнулась — і наступний хрестик тікав. Тут розгортання тримаємо самі: курсор
 * повернувся на тост за `graceMs` — стопка так і не згорталась.
 */
export function useToasterHold(graceMs = 700) {
  const isHeld = ref(false)
  let releaseTimer: ReturnType<typeof setTimeout> | undefined

  function cancelRelease(): void {
    if (releaseTimer !== undefined) clearTimeout(releaseTimer)
    releaseTimer = undefined
  }

  /** Курсор над тостом або натиснули його хрестик. */
  function hold(): void {
    cancelRelease()
    isHeld.value = true
  }

  /** Курсор пішов зі стопки: відпускаємо не одразу. */
  function release(): void {
    cancelRelease()
    releaseTimer = setTimeout(() => {
      isHeld.value = false
      releaseTimer = undefined
    }, graceMs)
  }

  onScopeDispose(cancelRelease)

  return { isHeld, hold, release }
}
