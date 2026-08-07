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
