/**
 * Debug logging is off unless it is switched on in this browser, so real visitors never see it.
 * Switch it on with ?swap_debug=1 in the page address, or localStorage.swap_debug = "1" in the console.
 */
export function isDebug(): boolean {
  try {
    const flag = new URLSearchParams(window.location.search).get("swap_debug");
    if (flag !== null) return flag !== "" && flag !== "0" && flag !== "false";
  } catch {
    /* no location */
  }
  try {
    return window.localStorage.getItem("swap_debug") === "1";
  } catch {
    return false;
  }
}

export function debugLog(id: string, args: unknown[]): void {
  if (isDebug()) console.log(`[swapkit:${id}]`, ...args);
}
