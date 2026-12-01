import { beforeEach, describe, expect, it } from "vitest";
import { create } from "../../src";

const tags = () => Array.from(document.querySelectorAll("script[data-swap]"));
beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  delete document.body.dataset.out;
});

describe("sk.js (scripts allowed)", () => {
  it("runs the code now and returns a marked script tag", () => {
    const sk = create({ id: "js1" });
    const el = sk.js("document.body.dataset.out = 'ran';");
    expect(document.body.dataset.out).toBe("ran");
    expect(el.getAttribute("data-swap")).toBe("js1");
    expect(tags()).toHaveLength(1);
    sk.revert();
  });

  it("wires buttons inside inserted HTML, and the wiring disappears with the HTML", () => {
    const sk = create({ id: "js2" });
    sk.insert(document.body, "beforeend", '<div id="box"><button id="b">Add</button><span id="n">0</span></div>');
    sk.js(`
      var n = 0;
      document.getElementById("b").addEventListener("click", function () {
        document.getElementById("n").textContent = String(++n);
      });
    `);
    const button = document.getElementById("b")!;
    button.click();
    button.click();
    expect(document.getElementById("n")!.textContent).toBe("2");
    sk.revert();
    expect(document.getElementById("box")).toBeNull();
    expect(tags()).toHaveLength(0);
  });

  it("keeps its variables out of the page", () => {
    const sk = create({ id: "js3" });
    sk.js("var leaked = 1; document.body.dataset.out = typeof leaked + ':' + ('leaked' in window);");
    expect(document.body.dataset.out).toBe("number:false");
    sk.revert();
  });

  it("throws the error when the code throws, and leaves no tag behind", () => {
    const sk = create({ id: "js4" });
    expect(() => sk.js("throw new Error('boom');")).toThrow("boom");
    sk.revert();
    expect(tags()).toHaveLength(0);
  });

  it("revert() removes the tag but not what the code already did", () => {
    const sk = create({ id: "js5" });
    sk.js("document.body.dataset.out = 'stays';");
    sk.revert();
    expect(tags()).toHaveLength(0);
    expect(document.body.dataset.out).toBe("stays");
  });

  it("rejects empty or non-string code at once", () => {
    const sk = create({ id: "js6" });
    expect(() => sk.js("")).toThrow(/needs a string of code/);
    expect(() => sk.js("   ")).toThrow(/needs a string of code/);
    expect(() => sk.js(5 as unknown as string)).toThrow(/needs a string of code/);
    sk.revert();
  });
});
