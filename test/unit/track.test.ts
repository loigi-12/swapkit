import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "../../src";

type W = { dataLayer?: unknown[]; gtag?: unknown };
const w = window as unknown as W;

beforeEach(() => {
  delete w.dataLayer;
  delete w.gtag;
});
afterEach(() => vi.restoreAllMocks());

describe("track", () => {
  it("pushes a prefixed event to dataLayer, creating it when missing", () => {
    const sk = create({ id: "tr1" });
    sk.track("exposure", { test: "x", variant: "B" });
    expect(w.dataLayer).toEqual([{ event: "swap_exposure", test: "x", variant: "B" }]);
    sk.revert();
  });

  it("appends to an existing dataLayer", () => {
    w.dataLayer = [{ event: "page" }];
    const sk = create({ id: "tr2" });
    sk.track("click");
    expect(w.dataLayer).toHaveLength(2);
    sk.revert();
  });

  it("calls gtag when present", () => {
    const gtag = vi.fn();
    w.gtag = gtag;
    const sk = create({ id: "tr3" });
    sk.track("click", { a: 1 });
    expect(gtag).toHaveBeenCalledWith("event", "swap_click", { a: 1 });
    sk.revert();
  });

  it("dispatches swap:track and calls the custom callback", () => {
    const cb = vi.fn();
    const seen = vi.fn();
    window.addEventListener("swap:track", (e) => seen((e as CustomEvent).detail));
    const sk = create({ id: "tr4", onTrack: cb });
    sk.track("seen", { n: 2 });
    expect(cb).toHaveBeenCalledWith({ event: "swap_seen", n: 2 });
    expect(seen).toHaveBeenCalledWith({ event: "swap_seen", n: 2 });
    sk.revert();
  });

  it("one failing destination does not stop the others", () => {
    const cb = vi.fn();
    w.gtag = () => {
      throw new Error("gtag broke");
    };
    const sk = create({ id: "tr5", onTrack: cb });
    expect(() => sk.track("x")).not.toThrow();
    expect(w.dataLayer).toHaveLength(1);
    expect(cb).toHaveBeenCalled();
    sk.revert();
  });

  it("a throwing callback does not reach the page", () => {
    const sk = create({
      id: "tr6",
      onTrack() {
        throw new Error("nope");
      },
    });
    expect(() => sk.track("x")).not.toThrow();
    sk.revert();
  });

  it("uses a custom event prefix when one is given", () => {
    const sk = create({ id: "tr7", eventPrefix: "hypo_" });
    sk.track("exposure", { test: "x" });
    expect(w.dataLayer).toEqual([{ event: "hypo_exposure", test: "x" }]);
    sk.revert();
  });
});
