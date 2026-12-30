/** Width that every element reports while the mock is active; a table is narrow up to 640 pixels. Without the mock tests see a wide table. */
export function mockNarrowScreen(isNarrow: boolean): { change: (isNarrow: boolean) => void; restore: () => void } {
  const global = window as unknown as { ResizeObserver?: unknown };
  const original = global.ResizeObserver;
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth') as PropertyDescriptor;
  const listeners = new Set<() => void>();
  let isNarrowNow = isNarrow;
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => (isNarrowNow ? 320 : 1200) });
  global.ResizeObserver = class {
    public constructor(private readonly _listener: () => void) {}
    public observe(): void {
      listeners.add(this._listener);
    }
    public unobserve(): void {
      listeners.delete(this._listener);
    }
    public disconnect(): void {
      listeners.delete(this._listener);
    }
  };
  return {
    change: value => {
      isNarrowNow = value;
      listeners.forEach(listener => listener());
    },
    restore: () => {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', width);
      global.ResizeObserver = original;
    }
  };
}
