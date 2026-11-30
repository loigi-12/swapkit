import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create, waitFor } from "../../src";

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(() => vi.useRealTimers());

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("waitFor", () => {
  it("resolves immediately when the element exists", async () => {
    document.body.innerHTML = `<div id="x"></div>`;
    expect(await waitFor("#x")).toBe(document.getElementById("x"));
  });

  it("resolves when the element appears later", async () => {
    const p = waitFor("#late");
    await tick();
    document.body.insertAdjacentHTML("beforeend", `<div id="late"></div>`);
    expect(await p).toBe(document.getElementById("late"));
  });

  it("rejects with a clear message on timeout", async () => {
    vi.useFakeTimers();
    const p = waitFor("#never", { timeout: 100 });
    const assertion = expect(p).rejects.toThrow('timed out after 100ms waiting for "#never"');
    await vi.advanceTimersByTimeAsync(101);
    await assertion;
  });

  it("respects root", async () => {
    document.body.innerHTML = `<section id="r"></section><i class="t"></i>`;
    const root = document.getElementById("r")!;
    const p = waitFor(".t", { root, timeout: 50 });
    await expect(p).rejects.toThrow(/timed out/);
    const p2 = waitFor(".in", { root });
    root.innerHTML = `<b class="in"></b>`;
    expect(await p2).toBe(root.firstElementChild);
  });

  it("visible waits until the element is shown", async () => {
    document.body.innerHTML = `<div id="v" style="display:none"></div>`;
    const el = document.getElementById("v")!;
    let done = false;
    const p = waitFor("#v", { visible: true }).then((e) => ((done = true), e));
    await tick();
    expect(done).toBe(false);
    el.style.display = "block";
    expect(await p).toBe(el);
  });

  it("visible treats a hidden ancestor as hidden", async () => {
    document.body.innerHTML = `<div id="w" hidden><span id="v"></span></div>`;
    const p = waitFor("#v", { visible: true, timeout: 30 });
    await expect(p).rejects.toThrow(/become visible/);
  });

  it("rejects when the signal aborts, and already-aborted signals", async () => {
    const c = new AbortController();
    const p = waitFor("#nope", { signal: c.signal });
    c.abort();
    await expect(p).rejects.toThrow();
    await expect(waitFor("#nope", { signal: c.signal })).rejects.toThrow();
  });

  it("stops observing after resolving (no leak)", async () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const p = waitFor("#d");
    document.body.innerHTML = `<div id="d"></div>`;
    await p;
    expect(disconnect).toHaveBeenCalled();
    disconnect.mockRestore();
  });
});

describe("instance waitFor", () => {
  it("rejects pending waits on revert so nothing is injected afterwards", async () => {
    const sk = create({ id: "w" });
    const p = sk.waitFor("#later");
    sk.revert();
    await expect(p).rejects.toMatchObject({ name: "SwapRevertedError" });
    document.body.innerHTML = `<div id="later"></div>`;
  });

  it("works normally before revert", async () => {
    const sk = create({ id: "w2" });
    const p = sk.waitFor("#ok");
    document.body.innerHTML = `<div id="ok"></div>`;
    expect(await p).toBe(document.getElementById("ok"));
    sk.revert();
  });
});
