import { createDom } from "./dom";
import { antiFlicker, type AntiFlicker } from "./flicker";
import { bucket } from "./bucket";
import { sendTrack, type TrackCallback } from "./track";
import { waitFor, waitForGlobal, type WaitGlobalOptions, type WaitOptions } from "./wait";

export interface Swap {
  readonly id: string;
  waitFor<T extends Element = Element>(selector: string, opts?: WaitOptions): Promise<T>;
  /** Wait for a script to define a global, such as "jQuery.fn.slick". Cancelled by revert(). */
  waitForGlobal<T = unknown>(source: string | (() => unknown), opts?: WaitGlobalOptions): Promise<T>;
  css(text: string): HTMLStyleElement;
  insert(ref: Element, position: InsertPosition, content: string | Element): Element;
  text(el: Element, value: string): Element;
  attr(el: Element, name: string, value: string | null): Element;
  classes(el: Element, change: { add?: string[]; remove?: string[] }): Element;
  style(el: HTMLElement, props: Record<string, string>): Element;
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
  const register = (undo: () => void) => void cleanups.push(undo);
  let controller = new AbortController();

  const swap: Swap = {
    id,
    ...createDom(id, register),

    waitFor(selector, wopts = {}) {
      const signal = wopts.signal ? anySignal(controller.signal, wopts.signal) : controller.signal;
      return waitFor(selector, { ...wopts, signal });
    },

    waitForGlobal(source, wopts = {}) {
      const signal = wopts.signal ? anySignal(controller.signal, wopts.signal) : controller.signal;
      return waitForGlobal(source, { ...wopts, signal });
    },

    once(key, fn) {
      if (fired.has(key)) return undefined;
      fired.add(key);
      return fn();
    },

    onRevert: register,

    track(name, data) {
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
      instances.delete(id);
    },
  };

  instances.set(id, swap);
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
