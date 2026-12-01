import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create, waitForGlobal } from "../../src";

const w = window as unknown as Record<string, unknown>;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  delete w.jQuery;
  delete w.myTool;
});

describe("waitForGlobal", () => {
  it("resolves at once when the global already exists", async () => {
    w.jQuery = { fn: {} };
    await expect(waitForGlobal("jQuery")).resolves.toBe(w.jQuery);
  });

  it("resolves when a script defines it later, polling every 50 ms", async () => {
    const p = waitForGlobal("jQuery");
    await vi.advanceTimersByTimeAsync(120);
    w.jQuery = { fn: {} };
    await vi.advanceTimersByTimeAsync(60);
    await expect(p).resolves.toBe(w.jQuery);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads a dotted path and waits for the deepest part", async () => {
    w.jQuery = { fn: {} };
    const p = waitForGlobal<() => void>("jQuery.fn.slick");
    await vi.advanceTimersByTimeAsync(100);
    const slick = () => {};
    (w.jQuery as { fn: Record<string, unknown> }).fn.slick = slick;
    await vi.advanceTimersByTimeAsync(60);
    await expect(p).resolves.toBe(slick);
  });

  it("accepts a function, and a function that throws counts as not ready", async () => {
    const p = waitForGlobal(() => (w.myTool as { $: unknown }).$);
    await vi.advanceTimersByTimeAsync(100); // myTool is undefined, so the function throws
    w.myTool = { $: 42 };
    await vi.advanceTimersByTimeAsync(60);
    await expect(p).resolves.toBe(42);
  });

  it("rejects with a readable message on timeout, naming the path", async () => {
    const p = waitForGlobal("jQuery.fn.slick", { timeout: 200 });
    const assertion = expect(p).rejects.toThrow('timed out after 200ms waiting for global "jQuery.fn.slick"');
    await vi.advanceTimersByTimeAsync(250);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("names a custom check in the timeout message", async () => {
    const p = waitForGlobal(() => undefined, { timeout: 100 });
    const assertion = expect(p).rejects.toThrow("waiting for global a custom check");
    await vi.advanceTimersByTimeAsync(150);
    await assertion;
  });

  it("rejects when the signal aborts, and for an already aborted signal", async () => {
    const c = new AbortController();
    const p = waitForGlobal("nope", { signal: c.signal });
    c.abort();
    await expect(p).rejects.toThrow();
    expect(vi.getTimerCount()).toBe(0);
    await expect(waitForGlobal("nope", { signal: c.signal })).rejects.toThrow();
  });

  it("rejects bad input at once", async () => {
    await expect(waitForGlobal("")).rejects.toThrow(/dotted path or a function/);
    await expect(waitForGlobal(5 as unknown as string)).rejects.toThrow(/dotted path or a function/);
  });
});

describe("instance waitForGlobal", () => {
  it("is cancelled by revert() so nothing continues afterwards", async () => {
    const sk = create({ id: "wg1" });
    const p = sk.waitForGlobal("jQuery");
    const assertion = expect(p).rejects.toMatchObject({ name: "SwapRevertedError" });
    sk.revert();
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("works normally before revert", async () => {
    const sk = create({ id: "wg2" });
    const p = sk.waitForGlobal("jQuery");
    await vi.advanceTimersByTimeAsync(80);
    w.jQuery = 1;
    await vi.advanceTimersByTimeAsync(60);
    await expect(p).resolves.toBe(1);
    sk.revert();
  });
});
