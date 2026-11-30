export interface WaitOptions {
  /** Milliseconds before giving up. Default 5000. */
  timeout?: number;
  /** Where to look. Default: the whole document. */
  root?: ParentNode;
  /** Only resolve once the element is not hidden by display, visibility or the hidden attribute. */
  visible?: boolean;
  /** Reject early when this signal aborts. */
  signal?: AbortSignal;
}

function isVisible(el: Element): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.hasAttribute("hidden")) return false;
    const s = view.getComputedStyle(node);
    if (s.display === "none") return false;
    if (node === el && s.visibility === "hidden") return false;
  }
  return true;
}

/**
 * Resolve with the first element matching `selector`, waiting for it to appear.
 * Uses a MutationObserver (no polling) and rejects with a readable message on timeout.
 */
export function waitFor<T extends Element = Element>(selector: string, opts: WaitOptions = {}): Promise<T> {
  const { timeout = 5000, root = document, visible = false, signal } = opts;

  return new Promise<T>((resolve, reject) => {
    const find = (): T | null => {
      const el = root.querySelector<T>(selector);
      return el && (!visible || isVisible(el)) ? el : null;
    };

    const first = find();
    if (first) return resolve(first);
    if (signal?.aborted) return reject(abortError(signal));

    const observeTarget: Node = root.nodeType === 9 ? (root as Document).documentElement : (root as unknown as Node);
    let timer: ReturnType<typeof setTimeout>;

    const finish = () => {
      clearTimeout(timer);
      observer.disconnect();
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      finish();
      reject(abortError(signal as AbortSignal));
    };

    const observer = new MutationObserver(() => {
      const el = find();
      if (el) {
        finish();
        resolve(el);
      }
    });
    observer.observe(observeTarget, {
      childList: true,
      subtree: true,
      ...(visible ? { attributes: true, attributeFilter: ["style", "class", "hidden"] } : {}),
    });
    signal?.addEventListener("abort", onAbort);
    timer = setTimeout(() => {
      finish();
      reject(new Error(`swapkit: timed out after ${timeout}ms waiting for "${selector}"${visible ? " to become visible" : ""}`));
    }, timeout);
  });
}

function abortError(signal: AbortSignal): Error {
  const reason = signal.reason;
  if (reason instanceof Error) return reason;
  const err = new Error("swapkit: wait cancelled");
  err.name = "AbortError";
  return err;
}
