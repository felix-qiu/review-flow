import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'

// jsdom 缺失的 API（radix Select 需要）
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}
if (!('ResizeObserver' in globalThis)) {
  class ResizeObserver { observe() {} unobserve() {} disconnect() {} }
  vi.stubGlobal('ResizeObserver', ResizeObserver)
}

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
})
