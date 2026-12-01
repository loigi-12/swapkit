import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "../../src";

const tags = () => Array.from(document.querySelectorAll<HTMLScriptElement>("script[data-swap]"));
const fire = (type: "load" | "error", index = 0) => tags()[index]!.dispatchEvent(new Event(type));

beforeEach(() => {
  document.head.innerHTML = "";
});
afterEach(() => vi.useRealTimers());

describe("sk.script", () => {
  it("adds a marked script tag and resolves with it once it loads", async () => {
    const sk = create({ id: "sc1" });
    const p = sk.script("https://cdn.test/lib.js");
    expect(tags()).toHaveLength(1);
    expect(tags()[0]!.getAttribute("data-swap")).toBe("sc1");
    expect(tags()[0]!.src).toBe("https://cdn.test/lib.js");
    fire("load");
    await expect(p).resolves.toBe(tags()[0]);
    sk.revert();
  });

  it("removes the tag on revert", async () => {
    const sk = create({ id: "sc2" });
    const p = sk.script("https://cdn.test/lib.js");
    fire("load");
    await p;
    sk.revert();
    expect(tags()).toHaveLength(0);
  });

  it("rejects readably on a load error and removes the tag", async () => {
    const sk = create({ id: "sc3" });
    const p = sk.script("https://cdn.test/missing.js");
    fire("error");
    await expect(p).rejects.toThrow("could not load script https://cdn.test/missing.js (blocked, missing or offline)");
    expect(tags()).toHaveLength(0);
    sk.revert();
  });

  it("times out with a readable message and cleans up", async () => {
    vi.useFakeTimers();
    const sk = create({ id: "sc4" });
    const p = sk.script("https://cdn.test/slow.js", { timeout: 300 });
    const assertion = expect(p).rejects.toThrow("timed out after 300ms loading script https://cdn.test/slow.js");
    await vi.advanceTimersByTimeAsync(301);
    await assertion;
    expect(tags()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    sk.revert();
  });

  it("revert() cancels a pending load, removes the tag and rejects with SwapRevertedError", async () => {
    const sk = create({ id: "sc5" });
    const p = sk.script("https://cdn.test/lib.js");
    const assertion = expect(p).rejects.toMatchObject({ name: "SwapRevertedError" });
    sk.revert();
    await assertion;
    expect(tags()).toHaveLength(0);
  });

  it("asking for the same URL twice adds one tag and returns the same promise", async () => {
    const sk = create({ id: "sc6" });
    const a = sk.script("https://cdn.test/lib.js");
    const b = sk.script("https://cdn.test/lib.js");
    expect(b).toBe(a);
    expect(tags()).toHaveLength(1);
    fire("load");
    await a;
    sk.revert();
  });

  it("a failed load can be tried again", async () => {
    const sk = create({ id: "sc7" });
    const first = sk.script("https://cdn.test/lib.js");
    fire("error");
    await expect(first).rejects.toThrow();
    const second = sk.script("https://cdn.test/lib.js");
    expect(second).not.toBe(first);
    expect(tags()).toHaveLength(1);
    fire("load");
    await second;
    sk.revert();
  });

  it("sets integrity and crossorigin when an integrity hash is given", async () => {
    const sk = create({ id: "sc8" });
    const p = sk.script("https://cdn.test/lib.js", { integrity: "sha384-abc" });
    expect(tags()[0]!.integrity).toBe("sha384-abc");
    expect(tags()[0]!.crossOrigin).toBe("anonymous");
    fire("load");
    await p;
    sk.revert();
  });

  it("rejects a missing URL at once", async () => {
    const sk = create({ id: "sc9" });
    await expect(sk.script("")).rejects.toThrow(/needs a URL/);
    expect(tags()).toHaveLength(0);
    sk.revert();
  });

  it("revert() lets the same URL load again afterwards", async () => {
    const sk = create({ id: "sc10" });
    const p1 = sk.script("https://cdn.test/lib.js");
    fire("load");
    await p1;
    sk.revert();
    const sk2 = create({ id: "sc10" });
    const p2 = sk2.script("https://cdn.test/lib.js");
    expect(tags()).toHaveLength(1);
    fire("load");
    await p2;
    sk2.revert();
  });
});
