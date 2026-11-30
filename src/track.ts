export type TrackCallback = (event: { event: string; [key: string]: unknown }) => void;

/**
 * Send one event to everything that is present: window.dataLayer, GA4 (gtag), a `swap:track`
 * window event and your own callback. The event name is prefixed with `swap_` (or the `eventPrefix` given to create()).
 * A failure in any one destination never stops the others or reaches the page.
 */
export function sendTrack(name: string, data: Record<string, unknown> = {}, callback?: TrackCallback, prefix = "swap_"): void {
  const entry = { event: prefix + name, ...data };
  const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void };

  try {
    (w.dataLayer = Array.isArray(w.dataLayer) ? w.dataLayer : []).push(entry);
  } catch {
    /* ignore */
  }
  try {
    if (typeof w.gtag === "function") w.gtag("event", entry.event, data);
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent("swap:track", { detail: entry }));
  } catch {
    /* ignore */
  }
  try {
    callback?.(entry);
  } catch {
    /* ignore */
  }
}
