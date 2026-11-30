import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { create, type Swap } from "../../src";

let sk: Swap;
beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = `<div id="a" class="x y">Hello <b>there</b></div><p id="plain">p</p>`;
  sk = create({ id: "t" });
});
afterEach(() => sk.revert());

const html = () => document.documentElement.outerHTML;

describe("undo of every helper", () => {
  it("css adds a marked style and removes it", () => {
    const s = sk.css("p{color:red}");
    expect(s.getAttribute("data-swap")).toBe("t");
    sk.revert();
    expect(document.querySelector("[data-swap]")).toBeNull();
  });

  it("insert adds a marked node and removes it, for each position", () => {
    const before = html();
    const a = document.getElementById("a")!;
    for (const pos of ["beforebegin", "afterbegin", "beforeend", "afterend"] as const) {
      expect(sk.insert(a, pos, "<i>new</i>").getAttribute("data-swap")).toBe("t");
    }
    expect(document.querySelectorAll("[data-swap]").length).toBe(4);
    sk.revert();
    expect(html()).toBe(before);
  });

  it("insert accepts an element and rejects bad input", () => {
    const a = document.getElementById("a")!;
    sk.insert(a, "beforeend", document.createElement("span"));
    expect(() => sk.insert(a, "nope" as InsertPosition, "<i></i>")).toThrow(/position/);
    expect(() => sk.insert(a, "beforeend", "just text")).toThrow(/one HTML element/);
    expect(() => sk.insert(null as unknown as Element, "beforeend", "<i></i>")).toThrow(/needs an element/);
  });

  it("text restores the original markup", () => {
    const before = html();
    sk.text(document.getElementById("a")!, "Changed");
    expect(document.getElementById("a")!.textContent).toBe("Changed");
    sk.revert();
    expect(html()).toBe(before);
  });

  it("attr sets, removes and restores", () => {
    const a = document.getElementById("a")!;
    const before = html();
    sk.attr(a, "title", "new");
    sk.attr(a, "class", null);
    expect(a.hasAttribute("class")).toBe(false);
    sk.revert();
    expect(html()).toBe(before);
    expect(a.hasAttribute("title")).toBe(false);
  });

  it("classes restores the whole attribute", () => {
    const a = document.getElementById("a")!;
    sk.classes(a, { add: ["z"], remove: ["x"] });
    expect(a.className).toBe("y z");
    sk.revert();
    expect(a.getAttribute("class")).toBe("x y");
  });

  it("classes on an element with no class attribute ends with none", () => {
    const p = document.getElementById("plain")!;
    sk.classes(p, { add: ["z"] });
    sk.revert();
    expect(p.hasAttribute("class")).toBe(false);
  });

  it("style on an element with no style attribute ends with none", () => {
    const p = document.getElementById("plain")!;
    sk.style(p, { display: "none" });
    expect(p.style.display).toBe("none");
    sk.revert();
    expect(p.hasAttribute("style")).toBe(false);
  });

  it("style restores an existing style attribute exactly", () => {
    const p = document.getElementById("plain")!;
    p.setAttribute("style", "color: red;");
    sk.style(p, { color: "blue", margin: "1px" });
    sk.revert();
    expect(p.getAttribute("style")).toBe("color: red;");
  });

  it("undoes stacked changes to the same element newest first", () => {
    const p = document.getElementById("plain")!;
    const before = html();
    sk.text(p, "one");
    sk.text(p, "two");
    sk.style(p, { color: "red" });
    sk.style(p, { color: "blue" });
    sk.revert();
    expect(html()).toBe(before);
  });
});

describe("once / onRevert / revert", () => {
  it("once runs fn a single time per id and returns its value", () => {
    let n = 0;
    expect(sk.once("k", () => ++n)).toBe(1);
    expect(sk.once("k", () => ++n)).toBeUndefined();
    expect(sk.once("other", () => ++n)).toBe(2);
  });

  it("once can run again after revert", () => {
    let n = 0;
    sk.once("k", () => ++n);
    sk.revert();
    sk = create({ id: "t" });
    sk.once("k", () => ++n);
    expect(n).toBe(2);
  });

  it("onRevert callbacks run newest first and a throwing one does not stop the rest", () => {
    const order: number[] = [];
    sk.onRevert(() => order.push(1));
    sk.onRevert(() => {
      throw new Error("boom");
    });
    sk.onRevert(() => order.push(3));
    const warn = console.warn;
    console.warn = () => {};
    sk.revert();
    console.warn = warn;
    expect(order).toEqual([3, 1]);
  });

  it("revert twice is harmless", () => {
    sk.css("p{}");
    sk.revert();
    expect(() => sk.revert()).not.toThrow();
  });
});

describe("instances", () => {
  it("two instances do not revert each other", () => {
    const other = create({ id: "other" });
    const p = document.getElementById("plain")!;
    sk.style(p, { color: "red" });
    other.insert(p, "afterend", "<em>other</em>");
    sk.revert();
    expect(p.hasAttribute("style")).toBe(false);
    expect(document.querySelector('[data-swap="other"]')).not.toBeNull();
    other.revert();
    expect(document.querySelector("[data-swap]")).toBeNull();
  });

  it("create with a live id returns the same instance", () => {
    expect(create({ id: "t" })).toBe(sk);
  });

  it("create needs an id", () => {
    expect(() => create({ id: "" })).toThrow(/id/);
  });
});
