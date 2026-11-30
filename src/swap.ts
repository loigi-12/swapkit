import { createDom } from "./dom";
import { waitFor, type WaitOptions } from "./wait";

export interface Swap {
  readonly id: string;
  waitFor<T extends Element = Element>(selector: string, opts?: WaitOptions): Promise<T>;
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
  /** Undo everything this variation did, newest change first. */
  revert(): void;
}

const instances = new Map<string, Swap>();

/**
 * Create the toolkit for one variation. Every change made through it is undone by its own revert(),
 * so two variations on a page never undo each other. Calling create() again with an id that is
 * already live returns the same instance, which makes a snippet that loads twice harmless.
 */
export function create(opts: { id: string }): Swap {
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

    once(key, fn) {
      if (fired.has(key)) return undefined;
      fired.add(key);
      return fn();
    },

    onRevert: register,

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
