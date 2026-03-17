export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  delayMs: number,
) {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const wrapped = (...args: Parameters<T>) => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      fn(...args);
      timer = null;
    }, delayMs);
  };

  wrapped.cancel = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
  };

  return wrapped;
}
