import { MARK } from "./dom";
import { abortError } from "./wait";

export interface ScriptOptions {
  /** Milliseconds before giving up. Default 10000. */
  timeout?: number;
  /** A Subresource Integrity hash such as "sha384-...". The browser refuses the file if it does not match. */
  integrity?: string;
}

/**
 * Load an external script and resolve with its <script> element once it has run.
 * The tag is built with createElement, so it executes (a tag parsed from an HTML string would not).
 * Removing the tag on revert does not unload code that already ran.
 */
export function loadScript(
  id: string,
  src: string,
  opts: ScriptOptions,
  signal: AbortSignal,
  register: (undo: () => void) => void,
): Promise<HTMLScriptElement> {
  if (!src || typeof src !== "string") return Promise.reject(new Error("swapkit: script() needs a URL"));
  const { timeout = 10000, integrity } = opts;

  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError(signal));

    const el = document.createElement("script");
    el.src = src;
    if (integrity) {
      el.integrity = integrity;
      el.crossOrigin = "anonymous";
    }
    el.setAttribute(MARK, id);

    let timer: ReturnType<typeof setTimeout>;
    const settle = () => {
      clearTimeout(timer);
      el.onload = el.onerror = null;
      signal.removeEventListener("abort", onAbort);
    };
    const fail = (error: Error) => {
      settle();
      el.remove();
      reject(error);
    };
    const onAbort = () => fail(abortError(signal));

    el.onload = () => {
      settle();
      resolve(el);
    };
    el.onerror = () => fail(new Error(`swapkit: could not load script ${src} (blocked, missing or offline)`));
    timer = setTimeout(() => fail(new Error(`swapkit: timed out after ${timeout}ms loading script ${src}`)), timeout);
    signal.addEventListener("abort", onAbort);

    register(() => el.remove());
    (document.head || document.documentElement).appendChild(el);
  });
}
