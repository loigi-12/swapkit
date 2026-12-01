import { debugLog } from "./debug";
import { createDom } from "./dom";
import { antiFlicker, type AntiFlicker } from "./flicker";
import { bucket } from "./bucket";
import { sendTrack, type TrackCallback } from "./track";
import { loadScript, runInline, type ScriptOptions } from "./script";
import { waitFor, waitForGlobal, type WaitGlobalOptions, type WaitOptions } from "./wait";

export interface Swap {
  readonly id: string;
  waitFor<T extends Element = Element>(selector: string, opts?: WaitOptions): Promise<T>;
  /** Wait for a script to define a global, such as "jQuery.fn.slick". Cancelled by revert(). */
  waitForGlobal<T = unknown>(source: string | (() => unknown), opts?: WaitGlobalOptions): Promise<T>;
  css(text: string): HTMLStyleElement;
  /**
   * Run a string of JavaScript on the page, like css() for CSS. It runs now, inside a function. The tag is
   * removed on revert(), but what the code already did stays. Throws if the code throws, or if the page's
   * Content Security Policy blocks inline scripts.
   */
  js(code: string): HTMLScriptElement;
  /**
   * Load an external script and resolve once it has run. The tag is removed on revert(), but code that
   * already ran stays. Asking for the same URL again returns the same promise.
   */
  script(src: string, opts?: ScriptOptions): Promise<HTMLScriptElement>;
  insert(ref: Element, position: InsertPosition, content: string | Element): Element;
  text(el: Element, value: string): Element;
  attr(el: Element, name: string, value: string | null): Element;
  classes(el: Element, change: { add?: string[]; remove?: string[] }): Element;
  style(el: HTMLElement, props: Record<string, string>): Element;
  /** Print a message when debugging is on (?swap_debug=1 or localStorage.swap_debug = "1"). Silent otherwise. */
  log(...args: unknown[]): void;
  /**
   * Call fn(matches) now and whenever the media query starts or stops matching, for example
   * "(max-width: 749px)". Stops on revert(). Returns a function that stops it earlier.
   */
  onMedia(query: string, fn: (matches: boolean) => void): () => void;
  /** Run fn the first time for this id; later calls do nothing until revert(). */
  once<T>(id: string, fn: () => T): T | undefined;
  /** Register your own cleanup, for example to remove an event listener. */
  onRevert(fn: () => void): void;
  /** Record an event, for example track("exposure", { test, variant }). Sent as `swap_<name>`. */
  track(name: string, data?: Record<string, unknown>): void;
  /** Pick a sticky variant letter. `?swap=testId:B` forces one. */
  bucket(testId: string, split?: number[]): string;
  /** Hide CSS until done(); always removed after the timeout, and on revert(). */
  antiFlicker(css: string, opts?: { timeout?: number }): AntiFlicker;
  /** Undo everything this variation did, newest change first. */
  revert(): void;
}

const instances = new Map<string, Swap>();

/**
 * Create the toolkit for one variation. Every change made through it is undone by its own revert(),
 * so two variations on a page never undo each other. Calling create() again with an id that is
 * already live returns the same instance, which makes a snippet that loads twice harmless.
 */
export function create(opts: { id: string; onTrack?: TrackCallback; eventPrefix?: string }): Swap {
  const id = opts?.id;
  if (!id || typeof id !== "string") throw new Error("swapkit: create() needs an id");
  const existing = instances.get(id);
  if (existing) return existing;

  const cleanups: Array<() => void> = [];
  const fired = new Set<string>();
  const scripts = new Map<string, Promise<HTMLScriptElement>>();
  const register = (undo: () => void) => void cleanups.push(undo);
  let controller = new AbortController();

  const log = (...args: unknown[]) => debugLog(id, args);
  const swap: Swap = {
    id,
    ...createDom(id, register),

    waitFor<T extends Element = Element>(selector: string, wopts: WaitOptions = {}) {
      const signal = wopts.signal ? anySignal(controller.signal, wopts.signal) : controller.signal;
      return waitFor<T>(selector, { ...wopts, signal }).then(
        (el) => {
          log(`waitFor "${selector}" found`);
          return el;
        },
        (err) => {
          log(`waitFor "${selector}" failed: ${(err as Error).message}`);
          throw err;
        },
      );
    },

    waitForGlobal<T = unknown>(source: string | (() => unknown), wopts: WaitGlobalOptions = {}) {
      const signal = wopts.signal ? anySignal(controller.signal, wopts.signal) : controller.signal;
      const label = typeof source === "string" ? `"${source}"` : "check";
      return waitForGlobal<T>(source, { ...wopts, signal }).then(
        (value) => {
          log(`waitForGlobal ${label} found`);
          return value;
        },
        (err) => {
          log(`waitForGlobal ${label} failed: ${(err as Error).message}`);
          throw err;
        },
      );
    },

    js(code) {
      log("js: running inline code");
      return runInline(id, code, register);
    },

    script(src, sopts = {}) {
      let loading = scripts.get(src);
      if (!loading) {
        loading = loadScript(id, src, sopts, controller.signal, register);
        scripts.set(src, loading);
        loading.then(
          () => log(`script ${src} loaded`),
          (err) => {
            scripts.delete(src); // a failed load can be tried again
            log(`script ${src} failed: ${(err as Error).message}`);
          },
        );
      }
      return loading;
    },

    log,

    onMedia(query, fn) {
      if (!query || typeof query !== "string") throw new Error("swapkit: onMedia() needs a media query string");
      const mq = window.matchMedia(query);
      const onChange = (event: MediaQueryListEvent) => {
        try {
          fn(event.matches);
        } catch (err) {
          console.error("swapkit: an onMedia callback failed", err);
        }
      };
      mq.addEventListener("change", onChange);
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        mq.removeEventListener("change", onChange);
      };
      register(stop); // registered first, so a throwing first call still gets cleaned up
      log(`onMedia "${query}" matches: ${mq.matches}`);
      fn(mq.matches);
      return stop;
    },

    once(key, fn) {
      if (fired.has(key)) {
        log(`once "${key}" skipped, already ran`);
        return undefined;
      }
      fired.add(key);
      return fn();
    },

    onRevert: register,

    track(name, data) {
      log(`track ${name}`, data ?? {});
      sendTrack(name, data, opts.onTrack, opts.eventPrefix);
    },

    bucket,

    antiFlicker(css, fopts) {
      const af = antiFlicker(css, fopts);
      register(af.done);
      return af;
    },

    revert() {
      // Stop pending waits first, so nothing is injected after the page was put back.
      log(`revert: running ${cleanups.length} undo${cleanups.length === 1 ? "" : "s"}`);
      const c = controller;
      controller = new AbortController();
      c.abort(Object.assign(new Error("swapkit: variation was reverted"), { name: "SwapRevertedError" }));
      while (cleanups.length) {
        const undo = cleanups.pop() as () => void;
        try {
          undo();
        } catch (err) {
          console.warn("swapkit: a cleanup failed, continuing", err);
        }
      }
      fired.clear();
      scripts.clear();
      instances.delete(id);
    },
  };

  instances.set(id, swap);
  log("created");
  return swap;
}

function anySignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  const c = new AbortController();
  for (const s of [a, b]) {
    if (s.aborted) {
      c.abort(s.reason);
      break;
    }
    s.addEventListener("abort", () => c.abort(s.reason), { once: true });
  }
  return c.signal;
}
