// @vitest-environment-options { "runScripts": "outside-only" }
import { describe, expect, it } from "vitest";
import { create } from "../../src";

// In this environment jsdom does not run inline scripts, which is what a page with a strict
// Content Security Policy looks like: the tag is added but the code never runs.
describe("sk.js (scripts blocked)", () => {
  it("reports that the code did not run, and leaves no tag", () => {
    const sk = create({ id: "jsb" });
    expect(() => sk.js("document.body.dataset.x = '1';")).toThrow(/did not run.*Content Security Policy/);
    expect(document.querySelectorAll("script[data-swap]")).toHaveLength(0);
    sk.revert();
  });
});
