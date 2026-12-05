import { afterEach, describe, expect, it, vi } from 'vitest'
import { scrollToLatest, vScrollToLatest, WIDE_SCREEN } from './scrollToLatest'

const wide = () => ({ matches: true })
const narrow = () => ({ matches: false })

describe('scrollToLatest', () => {
  it('amène la vue au bout du tableau sur grand écran', () => {
    const el = { scrollLeft: 0, scrollWidth: 1800 }
    const media = vi.fn(wide)
    scrollToLatest(el, media)
    expect(media).toHaveBeenCalledWith(WIDE_SCREEN)
    expect(el.scrollLeft).toBe(1800)
  })

  it('laisse le début du tableau sur petit écran', () => {
    const el = { scrollLeft: 0, scrollWidth: 1800 }
    scrollToLatest(el, narrow)
    expect(el.scrollLeft).toBe(0)
  })
})

describe('vScrollToLatest', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** ResizeObserver factice : `resize()` simule un changement de taille. */
  function stubResizeObserver() {
    const observers = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this) }
      observe() {}
      disconnect() { this.disconnected = true }
    })
    return observers
  }

  it('défile quand le tableau devient visible, une fois par apparition', () => {
    vi.stubGlobal('matchMedia', wide)
    const observers = stubResizeObserver()
    const el = { scrollLeft: 0, scrollWidth: 1800, clientWidth: 0 }
    vScrollToLatest.mounted(el)

    observers[0].callback()
    expect(el.scrollLeft).toBe(0) // section repliée : rien à faire

    el.clientWidth = 1000
    observers[0].callback()
    expect(el.scrollLeft).toBe(1800)

    el.scrollLeft = 300 // défilement manuel, puis simple redimensionnement
    el.clientWidth = 900
    observers[0].callback()
    expect(el.scrollLeft).toBe(300)
  })

  it('défile de nouveau quand la période change, pas sinon', () => {
    vi.stubGlobal('matchMedia', wide)
    const el = { scrollLeft: 300, scrollWidth: 1800 }
    vScrollToLatest.updated(el, { value: '2026-11', oldValue: '2026-11' })
    expect(el.scrollLeft).toBe(300)
    vScrollToLatest.updated(el, { value: '2026-12', oldValue: '2026-11' })
    expect(el.scrollLeft).toBe(1800)
  })

  it('arrête l\'observation au démontage', () => {
    const observers = stubResizeObserver()
    const el = { clientWidth: 0 }
    vScrollToLatest.mounted(el)
    vScrollToLatest.unmounted(el)
    expect(observers[0].disconnected).toBe(true)
  })
})
