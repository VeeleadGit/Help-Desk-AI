const util = require('util');
const { webcrypto } = require('crypto');
for (const name of ['TextEncoder', 'TextDecoder']) {
  if (!globalThis[name]) {
    globalThis[name] = util[name];
  }
}
if (!globalThis.crypto || !globalThis.crypto.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}
if (typeof window !== 'undefined') {
  window.matchMedia = window.matchMedia || (query => ({
    matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
  }));
  window.scrollTo = () => undefined;
  window.HTMLElement.prototype.scrollIntoView = window.HTMLElement.prototype.scrollIntoView || (() => undefined);
}
// Fluent UI 8 reads the old `which` and `keyCode`. Browsers fill them; the simulated events of the test library do not.
if (typeof KeyboardEvent !== 'undefined') {
  const codes = {
    Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, Home: 36, End: 35, ' ': 32,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40
  };
  for (const name of ['keyCode', 'which']) {
    Object.defineProperty(KeyboardEvent.prototype, name, {
      configurable: true,
      get() {
        return codes[this.key] || (this.key && this.key.length === 1 ? this.key.toUpperCase().charCodeAt(0) : 0);
      }
    });
  }
}
