import '@testing-library/jest-dom/vitest';

// Some components measure themselves with ResizeObserver, which jsdom lacks.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom does not implement media playback; sounds are silent no-ops under test.
HTMLMediaElement.prototype.play = () => Promise.resolve();
