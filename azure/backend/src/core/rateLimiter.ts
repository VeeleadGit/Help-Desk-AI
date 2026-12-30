import { systemClock, type Clock } from "./clock";

/**
 * Fixed-window counter in the memory of one instance. It protects against bursts only; limits that control cost are stored in
 * Table storage and are shared by all instances. Keys are never logged.
 */
export class MemoryRateLimiter {
  private readonly windows = new Map<string, { startedAt: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly clock: Clock = systemClock,
    private readonly maxKeys = 10_000,
  ) {}

  /** Returns undefined when the call is allowed, otherwise the seconds to wait. */
  hit(key: string): number | undefined {
    const now = this.clock().getTime();
    const current = this.windows.get(key);
    if (current === undefined || now - current.startedAt >= this.windowMs) {
      if (this.windows.size >= this.maxKeys) this.evict(now);
      this.windows.set(key, { startedAt: now, count: 1 });
      return undefined;
    }
    current.count += 1;
    if (current.count <= this.limit) return undefined;
    return Math.max(1, Math.ceil((current.startedAt + this.windowMs - now) / 1000));
  }

  private evict(now: number): void {
    for (const [key, window] of this.windows) {
      if (now - window.startedAt >= this.windowMs) this.windows.delete(key);
    }
    for (const key of this.windows.keys()) {
      if (this.windows.size < this.maxKeys) break;
      this.windows.delete(key);
    }
  }
}
