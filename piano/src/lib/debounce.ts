export interface DebouncedFn<T extends (...args: never[]) => void> {
  (...args: Parameters<T>): void;
  cancel: () => void;
}

/**
 * Trailing-edge debounce: delays invoking `fn` until `delayMs` have elapsed
 * since the last call.
 */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  delayMs: number
): DebouncedFn<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const debounced = ((...args: Parameters<T>) => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, delayMs);
  }) as DebouncedFn<T>;

  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return debounced;
}

/**
 * Leading-edge cooldown gate: invokes `fn` immediately on the first call,
 * then ignores subsequent calls within `cooldownMs`.
 */
export function createCooldownGate(cooldownMs: number): (fn: () => void) => void {
  let lastTime = 0;
  return (fn: () => void) => {
    const now = performance.now();
    if (now - lastTime < cooldownMs) return;
    lastTime = now;
    fn();
  };
}
