import { describe, expect, it } from 'vitest'
import { installRipple, rippleGeometry, spawnRipple } from '../../src/helpers/ripple.helper'

// Мінімальний DOM без jsdom: лише те, що чіпає spawnRipple.
type FakeAnimation = { onfinish: (() => void) | null; oncancel: (() => void) | null }

class FakeElement {
  className = ''
  style: Record<string, string> = {}
  children: FakeElement[] = []
  parent: FakeElement | null = null
  attrs: Record<string, string> = {}
  animations: FakeAnimation[] = []

  constructor(public ownerDocument: FakeDocument) {}

  get childElementCount(): number { return this.children.length }
  setAttribute(name: string, value: string): void { this.attrs[name] = value }
  appendChild(child: FakeElement): void { child.parent = this; this.children.push(child) }
  remove(): void {
    if (!this.parent) return
    this.parent.children = this.parent.children.filter((c) => c !== this)
    this.parent = null
  }
  querySelector(): FakeElement | null { return this.children.find((c) => c.className === 'ui-ripple') ?? null }
  getBoundingClientRect() { return { left: 100, top: 50, width: 120, height: 40 } }
  animate(): FakeAnimation {
    const animation = { onfinish: null, oncancel: null }
    this.animations.push(animation)
    return animation
  }
}

class FakeDocument {
  defaultView = {
    getComputedStyle: () => ({ position: 'static', getPropertyValue: () => '' }),
  }
  createElement(): FakeElement { return new FakeElement(this) }
}

describe('ripple', () => {
  it('covers the whole element from the click point', () => {
    const rect = { left: 0, top: 0, width: 100, height: 40 }
    // Клік у лівому верхньому куті: радіус — до правого нижнього.
    const g = rippleGeometry(rect, 0, 0)
    expect(g.size).toBe(2 * Math.ceil(Math.hypot(100, 40)))
    expect(g.left).toBe(-g.size / 2)
    expect(g.top).toBe(-g.size / 2)
  })

  it('adds a wave layer on press and removes it when the wave fades', () => {
    const doc = new FakeDocument()
    const host = new FakeElement(doc)

    const layer = spawnRipple(host as unknown as HTMLElement, 130, 60) as unknown as FakeElement
    expect(host.style.position).toBe('relative')
    expect(host.children).toEqual([layer])
    expect(layer.style.pointerEvents).toBe('none')
    expect(layer.children).toHaveLength(1)

    // Друге натискання поки триває перше — та сама підкладка, друга хвиля.
    spawnRipple(host as unknown as HTMLElement, 200, 80)
    expect(host.children).toHaveLength(1)
    expect(layer.children).toHaveLength(2)

    const [first, second] = layer.children
    first.animations.at(-1)?.onfinish?.()
    expect(layer.children).toEqual([second])
    expect(host.children).toEqual([layer])

    second.animations.at(-1)?.oncancel?.()
    expect(host.children).toHaveLength(0)
  })

  it('skips elements inside the excluded area', () => {
    const doc = new FakeDocument()
    let onPointerDown: ((event: unknown) => void) | undefined
    const listenerDoc = Object.assign(doc, {
      addEventListener: (_: string, handler: (event: unknown) => void) => { onPointerDown = handler },
      removeEventListener: () => {},
    })
    // Дві кнопки: звичайна й у підвалі модалки (закриває її — хвиля обірвалася б).
    const press = (inFooter: boolean): FakeElement => {
      const host = Object.assign(new FakeElement(doc), {
        matches: () => false,
        closest: (selector: string) => (inFooter && selector === '.modal__footer' ? {} : null),
      })
      const target = { closest: () => host }
      onPointerDown?.({ button: 0, target, clientX: 120, clientY: 60 })
      return host
    }

    installRipple({ selector: '.ui-btn', exclude: '.modal__footer' }, listenerDoc as unknown as Document)

    expect(press(false).children).toHaveLength(1)
    expect(press(true).children).toHaveLength(0)
  })
})
