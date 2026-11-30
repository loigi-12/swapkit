import { MARK } from "./dom";

export interface AntiFlicker {
  /** Show the page again. Safe to call more than once. */
  done(): void;
}

/**
 * Hide something while the variation loads, for example ".product-form { opacity: 0 !important }".
 * The hiding is always removed after `timeout` milliseconds (default 1500), even if done() is never
 * called, so a bug in the variation can never leave the page blank.
 */
export function antiFlicker(css: string, opts: { timeout?: number } = {}): AntiFlicker {
  const timeout = opts.timeout ?? 1500;
  const style = document.createElement("style");
  style.setAttribute(MARK, "anti-flicker");
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);

  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    style.remove();
  };
  timer = setTimeout(done, timeout);
  return { done };
}
