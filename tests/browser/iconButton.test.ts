import { userEvent } from '@vitest/browser/context'
import { createApp, h, type App } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import UiIconButton from '../../src/components/ui/UiIconButton.vue'

const TONES = ['neutral', 'muted', 'primary', 'success', 'danger'] as const
const VARIANTS = ['outlined', 'ghost'] as const

let app: App
let host: HTMLElement

function mount(props: Record<string, unknown>): HTMLButtonElement {
  host = document.createElement('div')
  host.style.padding = '40px'
  document.body.append(host)
  app = createApp(() => h(UiIconButton, props, () => 'x'))
  app.mount(host)
  const button = host.querySelector('button')!
  button.style.transition = 'none'

  return button
}

// A canvas turns any CSS colour, color-mix() included, into plain RGB.
function rgb(color: string): number[] {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)

  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
}

function luminance(color: string): number {
  const [r, g, b] = rgb(color).map(value => value / 255).map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(button: HTMLElement): number {
  const style = getComputedStyle(button)
  const [light, dark] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a)

  return (light + 0.05) / (dark + 0.05)
}

afterEach(() => {
  app.unmount()
  host.remove()
})

describe('UiIconButton', () => {
  for (const variant of VARIANTS) {
    for (const tone of TONES) {
      it(`filled ${variant} ${tone} keeps its fill and a readable icon on hover`, async () => {
        const button = mount({ variant, tone, isFilled: true })
        const look = () => [getComputedStyle(button).backgroundColor, getComputedStyle(button).color]
        const before = look()
        expect(contrast(button)).toBeGreaterThanOrEqual(tone === 'neutral' || tone === 'primary' ? 4.5 : 3)

        await userEvent.hover(button)
        expect(button.matches(':hover')).toBe(true)
        expect(look()).toEqual(before)
        expect(getComputedStyle(button).filter).not.toBe('none')
        await userEvent.unhover(button)
      })
    }
  }

  it('a disabled filled button does not react to hover', async () => {
    const button = mount({ tone: 'primary', isFilled: true, disabled: true })
    const before = getComputedStyle(button).backgroundColor
    await userEvent.hover(button, { force: true })
    expect(getComputedStyle(button).backgroundColor).toBe(before)
  })

  it('a plain button still gets the pale tone fill on hover', async () => {
    const button = mount({ tone: 'danger' })
    const before = getComputedStyle(button).backgroundColor
    await userEvent.hover(button)
    expect(getComputedStyle(button).backgroundColor).not.toBe(before)
    expect(contrast(button)).toBeGreaterThanOrEqual(3)
  })
})
