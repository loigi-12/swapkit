const POSITIONS: InsertPosition[] = ["beforebegin", "afterbegin", "beforeend", "afterend"];

/** Marks everything the library adds, so it can always be found and removed. */
export const MARK = "data-swap";

type Register = (undo: () => void) => void;

function toElement(content: string | Element): Element {
  if (typeof content !== "string") return content;
  const t = document.createElement("template");
  t.innerHTML = content.trim();
  const node = t.content.firstElementChild;
  if (!node) throw new Error("swapkit: insert() needs one HTML element");
  return node;
}

/** Restore a whole attribute: an element that had none ends up without it. */
function restoreAttr(el: Element, name: string, before: string | null): void {
  if (before === null) {
    // Chrome writes the style attribute lazily after el.style.setProperty(). Removing it before it has been
    // read can leave a stray style="" behind, so read it first to force the sync, then remove it.
    el.getAttribute(name);
    el.removeAttribute(name);
  } else el.setAttribute(name, before);
}

export function createDom(id: string, register: Register) {
  return {
    css(text: string): HTMLStyleElement {
      const style = document.createElement("style");
      style.setAttribute(MARK, id);
      style.textContent = String(text);
      document.head.appendChild(style);
      register(() => style.remove());
      return style;
    },

    insert(ref: Element, position: InsertPosition, content: string | Element): Element {
      if (!ref) throw new Error("swapkit: insert() needs an element to insert next to");
      if (!POSITIONS.includes(position)) {
        throw new Error(`swapkit: insert() position must be one of ${POSITIONS.join(", ")}`);
      }
      const node = toElement(content);
      node.setAttribute(MARK, id);
      ref.insertAdjacentElement(position, node);
      register(() => node.remove());
      return node;
    },

    text(el: Element, value: string): Element {
      // Keep the original child nodes (not just their text) so markup comes back intact.
      const before = Array.from(el.childNodes);
      el.textContent = String(value);
      register(() => el.replaceChildren(...before));
      return el;
    },

    attr(el: Element, name: string, value: string | null): Element {
      const before = el.getAttribute(name);
      if (value === null) el.removeAttribute(name);
      else el.setAttribute(name, String(value));
      register(() => restoreAttr(el, name, before));
      return el;
    },

    classes(el: Element, change: { add?: string[]; remove?: string[] }): Element {
      const before = el.getAttribute("class");
      (change.add ?? []).forEach((c) => el.classList.add(c));
      (change.remove ?? []).forEach((c) => el.classList.remove(c));
      register(() => restoreAttr(el, "class", before));
      return el;
    },

    style(el: HTMLElement, props: Record<string, string>): Element {
      const before = el.getAttribute("style");
      for (const [name, value] of Object.entries(props)) el.style.setProperty(name, String(value));
      register(() => restoreAttr(el, "style", before));
      return el;
    },
  };
}
