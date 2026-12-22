/**
 * Typed async state machine, single-flight retryable loader, monotonic serial
 * runner, and prototype-safe own-property dictionary helpers.
 * Side-effect free on import.
 */

export type AsyncState<T, E = unknown> =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly serial: number }
  | { readonly status: "loaded"; readonly data: T; readonly serial: number }
  | { readonly status: "failed"; readonly error: E; readonly serial: number };

interface SerialTaskRunner {
  next(): number;
  isLatest(serial: number): boolean;
  invalidate(): void;
}

/** Monotonic serial tracker to discard stale async responses. */
export function createSerialTaskRunner(): SerialTaskRunner {
  let current = 0;
  return {
    next(): number {
      current += 1;
      return current;
    },
    isLatest(serial: number): boolean {
      return serial === current;
    },
    invalidate(): void {
      current += 1;
    },
  };
}

interface SingleFlightLoader<T> {
  load(): Promise<T>;
  getState(): AsyncState<T>;
  reset(): void;
}

/**
 * Deduplicate concurrent async loads, cache resolved values, allow retries
 * after transient failures, and ignore stale completions after `reset()`.
 */
export function createSingleFlightLoader<T>(
  loader: () => Promise<T>,
): SingleFlightLoader<T> {
  let state: AsyncState<T> = { status: "idle" };
  let inFlight: Promise<T> | null = null;
  let currentSerial = 0;

  return {
    load(): Promise<T> {
      if (state.status === "loaded") {
        return Promise.resolve(state.data);
      }
      if (inFlight !== null) {
        return inFlight;
      }
      currentSerial += 1;
      const serial = currentSerial;
      state = { status: "loading", serial };
      const promise = loader().then(
        (data) => {
          if (serial === currentSerial) {
            state = { status: "loaded", data, serial };
            inFlight = null;
          }
          return data;
        },
        (error: unknown) => {
          if (serial === currentSerial) {
            state = { status: "failed", error, serial };
            inFlight = null;
          }
          throw error;
        },
      );
      inFlight = promise;
      return promise;
    },
    getState(): AsyncState<T> {
      return state;
    },
    reset(): void {
      currentSerial += 1;
      inFlight = null;
      state = { status: "idle" };
    },
  };
}

/** Check own property existence without matching `Object.prototype` keys. */
export function hasOwnKey(
  obj: object | null | undefined,
  key: PropertyKey,
): boolean {
  return obj != null && Object.hasOwn(obj, key);
}

/** Read an own property value from a record without prototype collisions. */
export function ownGet<T>(
  record: Readonly<Record<string, T>> | null | undefined,
  key: string,
): T | undefined {
  return record != null && Object.hasOwn(record, key) ? record[key] : undefined;
}
