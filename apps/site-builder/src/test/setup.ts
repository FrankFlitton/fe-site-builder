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
