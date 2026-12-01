import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "../../src";

const setUrl = (qs: string) => history.replaceState({}, "", "/" + qs);

describe("log", () => {
  let spy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    localStorage.clear();
    setUrl("");
    spy = vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    spy.mockRestore();
    localStorage.clear();
    setUrl("");
  });

  it("is silent by default", () => {
    const sk = create({ id: "lg1" });
    sk.log("hello");
    sk.revert();
    expect(spy).not.toHaveBeenCalled();
  });

  it("prints with a prefix when ?swap_debug=1", () => {
    setUrl("?swap_debug=1");
    const sk = create({ id: "lg2" });
    sk.log("hello", 42);
    expect(spy).toHaveBeenCalledWith("[swapkit:lg2]", "hello", 42);
    sk.revert();
  });

  it("prints when localStorage.swap_debug is 1", () => {
    localStorage.setItem("swap_debug", "1");
    const sk = create({ id: "lg3" });
    sk.log("x");
    expect(spy).toHaveBeenCalledWith("[swapkit:lg3]", "x");
    sk.revert();
  });

  it("?swap_debug=0 turns it off even when localStorage is on", () => {
    localStorage.setItem("swap_debug", "1");
    setUrl("?swap_debug=0");
    const sk = create({ id: "lg4" });
    sk.log("x");
    expect(spy).not.toHaveBeenCalled();
    sk.revert();
  });

  it("does not throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const sk = create({ id: "lg5" });
    expect(() => sk.log("x")).not.toThrow();
    sk.revert();
    vi.restoreAllMocks();
  });

  it("logs the library's own actions when on", async () => {
    setUrl("?swap_debug=1");
    const sk = create({ id: "lg6" });
    sk.once("a", () => 1);
    sk.once("a", () => 2);
    sk.track("click", { n: 1 });
    sk.css("p{}");
    const missing = sk.waitFor(".missing", { timeout: 20 }).catch(() => {});
    await missing;
    sk.revert();
    const lines = spy.mock.calls.map((c: unknown[]) => c.slice(1).join(" "));
    expect(lines).toEqual(
      expect.arrayContaining([
        "created",
        'once "a" skipped, already ran',
        "track click [object Object]",
        expect.stringContaining('waitFor ".missing" failed: swapkit: timed out'),
        "revert: running 1 undo",
      ]),
    );
  });
});

describe("onMedia", () => {
  type Listener = (e: { matches: boolean }) => void;
  class FakeMQ {
    listeners = new Set<Listener>();
    constructor(public media: string, public matches: boolean) {}
    addEventListener(_t: string, l: Listener) { this.listeners.add(l); }
    removeEventListener(_t: string, l: Listener) { this.listeners.delete(l); }
    set(matches: boolean) {
      this.matches = matches;
      this.listeners.forEach((l) => l({ matches }));
    }
  }
  let mq: FakeMQ;
  beforeEach(() => {
    mq = new FakeMQ("(max-width: 749px)", false);
    (window as unknown as { matchMedia: unknown }).matchMedia = vi.fn(() => mq);
  });
  afterEach(() => {
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  });

  it("calls fn now with the current match, then on every change", () => {
    const sk = create({ id: "mm1" });
    const fn = vi.fn();
    sk.onMedia("(max-width: 749px)", fn);
    expect(fn).toHaveBeenLastCalledWith(false);
    mq.set(true);
    expect(fn).toHaveBeenLastCalledWith(true);
    mq.set(false);
    expect(fn).toHaveBeenLastCalledWith(false);
    expect(fn).toHaveBeenCalledTimes(3);
    sk.revert();
  });

  it("starts true when the query already matches", () => {
    mq.matches = true;
    const sk = create({ id: "mm2" });
    const fn = vi.fn();
    sk.onMedia("(max-width: 749px)", fn);
    expect(fn).toHaveBeenCalledWith(true);
    sk.revert();
  });

  it("stop() ends it early and is safe to call twice", () => {
    const sk = create({ id: "mm3" });
    const fn = vi.fn();
    const stop = sk.onMedia("(max-width: 749px)", fn);
    stop();
    stop();
    mq.set(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(mq.listeners.size).toBe(0);
    sk.revert();
  });

  it("revert() removes the listener", () => {
    const sk = create({ id: "mm4" });
    const fn = vi.fn();
    sk.onMedia("(max-width: 749px)", fn);
    expect(mq.listeners.size).toBe(1);
    sk.revert();
    expect(mq.listeners.size).toBe(0);
    mq.set(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("a callback that throws on change does not break later changes", () => {
    const sk = create({ id: "mm5" });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    let n = 0;
    sk.onMedia("(max-width: 749px)", () => {
      if (++n === 2) throw new Error("boom");
    });
    mq.set(true); // throws, caught
    mq.set(false);
    expect(n).toBe(3);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
    sk.revert();
  });

  it("a throw on the first call still leaves nothing behind after revert", () => {
    const sk = create({ id: "mm6" });
    expect(() => sk.onMedia("(max-width: 749px)", () => { throw new Error("first"); })).toThrow("first");
    sk.revert();
    expect(mq.listeners.size).toBe(0);
  });

  it("rejects an empty query", () => {
    const sk = create({ id: "mm7" });
    expect(() => sk.onMedia("", () => {})).toThrow(/media query string/);
    sk.revert();
  });
});
