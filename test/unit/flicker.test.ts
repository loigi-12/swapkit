import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { antiFlicker, create } from "../../src";

const hidden = () => document.querySelector('style[data-swap="anti-flicker"]');

beforeEach(() => {
  document.head.innerHTML = "";
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("antiFlicker", () => {
  it("adds a marked style and removes it on done()", () => {
    const af = antiFlicker(".x{opacity:0!important}");
    expect(hidden()?.textContent).toBe(".x{opacity:0!important}");
    af.done();
    expect(hidden()).toBeNull();
  });

  it("removes itself after the default 1500 ms even if done() is never called", () => {
    antiFlicker(".x{opacity:0}");
    vi.advanceTimersByTime(1499);
    expect(hidden()).not.toBeNull();
    vi.advanceTimersByTime(2);
    expect(hidden()).toBeNull();
  });

  it("honours a custom timeout", () => {
    antiFlicker(".x{opacity:0}", { timeout: 300 });
    vi.advanceTimersByTime(301);
    expect(hidden()).toBeNull();
  });

  it("done() is safe to call twice and cancels the timer", () => {
    const af = antiFlicker(".x{opacity:0}");
    af.done();
    af.done();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is removed by the instance's revert()", () => {
    const sk = create({ id: "af1" });
    sk.antiFlicker(".x{opacity:0}");
    expect(hidden()).not.toBeNull();
    sk.revert();
    expect(hidden()).toBeNull();
  });

  it("the failsafe still applies through an instance", () => {
    const sk = create({ id: "af2" });
    sk.antiFlicker(".x{opacity:0}", { timeout: 50 });
    vi.advanceTimersByTime(51);
    expect(hidden()).toBeNull();
    sk.revert();
  });
});
