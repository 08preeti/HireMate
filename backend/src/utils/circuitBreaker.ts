export type BreakerState = "closed" | "open" | "half_open";

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  resetTimeoutMs?: number;
  successThreshold?: number;
}

export class CircuitOpenError extends Error {
  readonly code = "CIRCUIT_OPEN";
  readonly breaker: string;
  constructor(name: string) {
    super(`Service temporarily unavailable (${name} circuit open)`);
    this.name = "CircuitOpenError";
    this.breaker = name;
  }
}

export class CircuitBreaker {
  readonly name: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly successThreshold: number;
  private state: BreakerState = "closed";
  private failures = 0;
  private successes = 0;
  private openedAt = 0;
  private totalFailures = 0;
  private totalShortCircuits = 0;

  constructor(name: string, opts: CircuitBreakerOptions = {}) {
    this.name = name;
    this.failureThreshold = opts.failureThreshold ?? 5;
    this.resetTimeoutMs = opts.resetTimeoutMs ?? 30_000;
    this.successThreshold = opts.successThreshold ?? 2;
  }

  getState(): BreakerState {
    if (this.state === "open" && Date.now() - this.openedAt >= this.resetTimeoutMs) {
      this.state = "half_open";
      this.successes = 0;
    }
    return this.state;
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.getState();
    if (state === "open") {
      this.totalShortCircuits += 1;
      throw new CircuitOpenError(this.name);
    }
    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure();
      throw err;
    }
  }

  private onSuccess() {
    if (this.state === "half_open") {
      this.successes += 1;
      if (this.successes >= this.successThreshold) {
        this.state = "closed";
        this.failures = 0;
        this.successes = 0;
      }
      return;
    }
    this.failures = 0;
  }

  private onFailure() {
    this.totalFailures += 1;
    this.failures += 1;
    if (this.state === "half_open" || this.failures >= this.failureThreshold) {
      this.state = "open";
      this.openedAt = Date.now();
      this.successes = 0;
    }
  }

  reset() {
    this.state = "closed";
    this.failures = 0;
    this.successes = 0;
    this.openedAt = 0;
  }

  snapshot() {
    return {
      name: this.name,
      state: this.getState(),
      consecutiveFailures: this.failures,
      totalFailures: this.totalFailures,
      totalShortCircuits: this.totalShortCircuits,
    };
  }
}

const registry = new Map<string, CircuitBreaker>();

export function getCircuitBreaker(
  name: string,
  opts?: CircuitBreakerOptions,
): CircuitBreaker {
  let b = registry.get(name);
  if (!b) {
    b = new CircuitBreaker(name, opts);
    registry.set(name, b);
  }
  return b;
}

export function circuitBreakerSnapshot() {
  return [...registry.values()].map((b) => b.snapshot());
}

export function resetAllCircuitBreakers() {
  for (const b of registry.values()) b.reset();
}
