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

/**
 * Run a string of JavaScript on the page, like css() does for a string of CSS. It becomes an inline
 * <script data-swap> inside a function, so its variables do not leak. The tag is removed on revert,
 * but anything the code already did stays, so wire buttons inside HTML you inserted: their listeners go
 * away when the inserted elements are removed.
 *
 * A page whose Content Security Policy blocks inline scripts stops the code from running. That is detected,
 * and reported as an error, by a marker the script sets after it has run.
 */
export function runInline(id: string, code: string, register: (undo: () => void) => void): HTMLScriptElement {
  if (typeof code !== "string" || !code.trim()) throw new Error("swapkit: js() needs a string of code");

  const el = document.createElement("script");
  el.setAttribute(MARK, id);
  el.textContent = `(function(){\n${code}\n})();\ndocument.currentScript.setAttribute("data-swap-ran","");`;

  let failure: unknown;
  const onError = (event: ErrorEvent) => {
    failure = event.error ?? new Error(event.message);
    event.preventDefault(); // the caller gets the error, so the browser need not also report it
  };
  window.addEventListener("error", onError);
  try {
    (document.head || document.documentElement).appendChild(el);
  } finally {
    window.removeEventListener("error", onError);
  }
  register(() => el.remove());

  if (failure) throw failure;
  if (!el.hasAttribute("data-swap-ran")) {
    el.remove();
    throw new Error("swapkit: js() code did not run. The page's Content Security Policy probably blocks inline scripts");
  }
  return el;
}
