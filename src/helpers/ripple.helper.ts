// Ефект натискання («крапля»): з точки кліку розходиться мʼяке коло кольору тексту елемента
// й згасає. Одне місце на весь застосунок: делегований `pointerdown` на документі, елементи —
// за CSS-селектором, який задає проєкт. Розмітку компонентів не чіпає.
//
// Хвиля лежить у власному шарі (`.ui-ripple`) з `overflow: hidden` і радіусом елемента, тож
// обрізається за його формою, а сам елемент свого `overflow` не міняє. Шар без подій миші —
// клік, фокус і виділення працюють як без ефекту. Анімація — Web Animations API, без CSS-файлу.
// Не спрацьовує для `prefers-reduced-motion`, вимкнених елементів і не лівої кнопки миші.

export type RippleOptions = {
  /** Які елементи «капають»: `.ui-btn, .fs__trigger, …`. */
  selector: string
  /**
   * Де не «капати», хоч елемент і підходить під `selector`: кнопки, що зникають одразу після
   * кліку (закрити модалку, пункт меню, що відкриває модалку), — інакше хвиля обривається.
   */
  exclude?: string
  /** Перемикач на льоту (дизайн-панель, налаштування). Без нього — завжди. */
  isEnabled?: () => boolean
  /** Тривалість розходження, мс. */
  durationMs?: number
}

export type RippleRect = { left: number; top: number; width: number; height: number }

const DEFAULT_DURATION_MS = 420
// Прозорість на старті: колір — currentColor, тож на світлій кнопці темна хвиля, на головній — біла.
// Ледь помітна: ефект підтверджує натискання, а не привертає увагу.
const DEFAULT_OPACITY = 0.07
const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled]'

/** Коло з центром у точці кліку, що накриває весь елемент: радіус — до найдальшого кута. */
export function rippleGeometry(rect: RippleRect, x: number, y: number): { size: number; left: number; top: number } {
  const dx = Math.max(x - rect.left, rect.left + rect.width - x)
  const dy = Math.max(y - rect.top, rect.top + rect.height - y)
  const radius = Math.ceil(Math.hypot(dx, dy))
  return { size: radius * 2, left: x - rect.left - radius, top: y - rect.top - radius }
}

/** Пускає одну хвилю всередині `host`. Повертає шар хвиль (він зникає разом з останньою хвилею). */
export function spawnRipple(host: HTMLElement, x: number, y: number, durationMs = DEFAULT_DURATION_MS): HTMLElement {
  const doc = host.ownerDocument
  const view = doc.defaultView
  const style = view?.getComputedStyle(host)

  if (style?.position === 'static') host.style.position = 'relative'

  let layer = host.querySelector<HTMLElement>(':scope > .ui-ripple')
  if (!layer) {
    layer = doc.createElement('span')
    layer.className = 'ui-ripple'
    layer.setAttribute('aria-hidden', 'true')
    Object.assign(layer.style, {
      position: 'absolute',
      inset: '0',
      overflow: 'hidden',
      borderRadius: 'inherit',
      pointerEvents: 'none',
    })
    host.appendChild(layer)
  }

  const { size, left, top } = rippleGeometry(host.getBoundingClientRect(), x, y)
  const opacity = Number.parseFloat(style?.getPropertyValue('--ui-ripple-opacity') ?? '') || DEFAULT_OPACITY
  const wave = doc.createElement('span')
  Object.assign(wave.style, {
    position: 'absolute',
    left: `${left}px`,
    top: `${top}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    background: 'currentColor',
    opacity: '0',
    pointerEvents: 'none',
  })
  layer.appendChild(wave)

  let isDone = false
  const done = (): void => {
    if (isDone) return
    isDone = true
    wave.remove()
    if (layer && !layer.childElementCount) layer.remove()
  }
  // Коло розходиться з ease-out, а гасне в другій половині: інакше його не встигаєш побачити.
  wave.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], {
    duration: durationMs,
    easing: 'cubic-bezier(0.2, 0.6, 0.35, 1)',
  })
  const animation = wave.animate(
    [
      { opacity, offset: 0 },
      { opacity, offset: 0.3 },
      { opacity: 0, offset: 1 },
    ],
    { duration: durationMs, easing: 'linear' },
  )
  animation.onfinish = done
  animation.oncancel = done
  // Запасний вихід: у фоновій вкладці анімації стоять, а хвиля не має лишитись у розмітці.
  setTimeout(done, durationMs + 100)

  return layer
}

/** Вмикає ефект для елементів за селектором. Повертає функцію, що вимикає його назад. */
export function installRipple(options: RippleOptions, doc: Document = document): () => void {
  const reducedMotion = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || reducedMotion?.matches) return
    if (options.isEnabled && !options.isEnabled()) return
    const host = (event.target as Element | null)?.closest?.<HTMLElement>(options.selector)
    if (!host || host.matches(DISABLED)) return
    if (options.exclude && host.closest(options.exclude)) return
    spawnRipple(host, event.clientX, event.clientY, options.durationMs)
  }

  doc.addEventListener('pointerdown', onPointerDown, { passive: true })
  return () => doc.removeEventListener('pointerdown', onPointerDown)
}
