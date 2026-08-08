import '@testing-library/jest-dom/vitest'

// jsdom has no layout engine, so it never implements ResizeObserver.
// assistant-ui's Thread/composer components use it to track content size.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
}

// assistant-ui scrolls its viewport after a submitted turn; jsdom omits this
// browser method even though production browsers provide it.
if (typeof HTMLElement.prototype.scrollTo === 'undefined') {
  HTMLElement.prototype.scrollTo = () => undefined
}

// jsdom has no rendering engine, so its getContext() logs a "not
// implemented" error and returns undefined rather than throwing. Components
// like DotWaveIllustration already no-op when getContext() returns nothing,
// but this stub avoids the console noise on every render in tests.
class CanvasContext2DStub {
  fillStyle = ''
  clearRect() {}
  beginPath() {}
  moveTo() {}
  arc() {}
  fill() {}
  setTransform() {}
}

HTMLCanvasElement.prototype.getContext = ((contextType: string) =>
  contextType === '2d' ? (new CanvasContext2DStub() as unknown as CanvasRenderingContext2D) : null) as typeof HTMLCanvasElement.prototype.getContext
