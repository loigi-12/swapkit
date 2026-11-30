import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bucket } from "../../src";
import { _resetBucketMemory } from "../../src/bucket";

const setUrl = (qs: string) => history.replaceState({}, "", "/" + qs);
const clearCookies = () =>
  document.cookie.split(";").forEach((c) => {
    const n = c.split("=")[0]?.trim();
    if (n) document.cookie = `${n}=; max-age=0; path=/`;
  });

beforeEach(() => {
  localStorage.clear();
  clearCookies();
  _resetBucketMemory();
  setUrl("");
});
afterEach(() => {
  vi.restoreAllMocks();
  // @ts-expect-error remove the per-test override
  delete document.cookie;
});

function blockStorage() {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
}
function blockCookies() {
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get() {
      throw new Error("blocked");
    },
    set() {
      throw new Error("blocked");
    },
  });
}

describe("bucket", () => {
  it("splits by weight", () => {
    const r = vi.spyOn(Math, "random");
    r.mockReturnValue(0.2);
    expect(bucket("a")).toBe("A");
    r.mockReturnValue(0.7);
    expect(bucket("b")).toBe("B");
    r.mockReturnValue(0.15);
    expect(bucket("c", [10, 90])).toBe("B");
    r.mockReturnValue(0.05);
    expect(bucket("d", [10, 90])).toBe("A");
    r.mockReturnValue(0.99);
    expect(bucket("e", [1, 1, 1])).toBe("C");
  });

  it("is sticky", () => {
    const r = vi.spyOn(Math, "random").mockReturnValue(0.9);
    expect(bucket("t")).toBe("B");
    r.mockReturnValue(0.1);
    expect(bucket("t")).toBe("B");
  });

  it("falls back to the cookie when localStorage is gone", () => {
    const r = vi.spyOn(Math, "random").mockReturnValue(0.9);
    expect(bucket("t")).toBe("B");
    localStorage.clear();
    r.mockReturnValue(0.1);
    expect(bucket("t")).toBe("B");
    expect(localStorage.getItem("swap_t")).toBe("B"); // stores are re-synced
  });

  it("stays stable within the page when storage and cookies are both blocked", () => {
    blockStorage();
    blockCookies();
    const r = vi.spyOn(Math, "random").mockReturnValue(0.9);
    expect(bucket("t")).toBe("B");
    r.mockReturnValue(0.1);
    expect(bucket("t")).toBe("B");
  });

  it("does not throw when only storage is blocked", () => {
    blockStorage();
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    expect(bucket("t")).toBe("B");
  });

  it("can be forced with ?swap=testId:B and does not save the forced value", () => {
    setUrl("?swap=t:B");
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    expect(bucket("t")).toBe("B");
    expect(localStorage.getItem("swap_t")).toBeNull();
    setUrl("");
    expect(bucket("t")).toBe("A");
  });

  it("ignores a forced letter for another test or outside the split", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    setUrl("?swap=other:B");
    expect(bucket("t")).toBe("A");
    setUrl("?swap=t:Z");
    expect(bucket("t2")).toBe("A");
    setUrl("?swap=t3:C");
    expect(bucket("t3")).toBe("A"); // C is not in a two-way split
  });

  it("ignores a saved value that is no longer valid", () => {
    localStorage.setItem("swap_t", "H");
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    expect(bucket("t")).toBe("A");
  });

  it("rejects bad input with a clear message", () => {
    expect(() => bucket("")).toThrow(/test id/);
    expect(() => bucket("t", [])).toThrow(/split/);
    expect(() => bucket("t", [0, 0])).toThrow(/split/);
    expect(() => bucket("t", [-1, 2])).toThrow(/split/);
  });
});
