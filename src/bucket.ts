const LETTERS = "ABCDEFGH";
const PARAM = "swap";
const YEAR = 60 * 60 * 24 * 365;

const memory = new Map<string, string>();

function validLetters(split: number[]): string {
  return LETTERS.slice(0, split.length);
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage blocked */
  }
}

function readCookie(key: string): string | null {
  try {
    const name = encodeURIComponent(key) + "=";
    for (const part of document.cookie.split(";")) {
      const p = part.trim();
      if (p.startsWith(name)) return decodeURIComponent(p.slice(name.length));
    }
  } catch {
    /* cookies blocked */
  }
  return null;
}

function writeCookie(key: string, value: string): void {
  try {
    document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(value)}; max-age=${YEAR}; path=/; SameSite=Lax`;
  } catch {
    /* cookies blocked */
  }
}

function forced(testId: string): string | null {
  try {
    const value = new URLSearchParams(window.location.search).get(PARAM);
    if (value && value.startsWith(testId + ":")) return value.slice(testId.length + 1);
  } catch {
    /* no location */
  }
  return null;
}

/**
 * Pick a variant letter for this visitor and remember it (localStorage, then a cookie, then memory).
 * `?swap=testId:B` forces a letter for previewing; a forced letter is never saved.
 * `split` is the weight of each variant in order, default [50, 50].
 */
export function bucket(testId: string, split: number[] = [50, 50]): string {
  if (!testId) throw new Error("swapkit: bucket() needs a test id");
  if (split.length < 1 || split.length > LETTERS.length || split.some((w) => !(w >= 0)) || !(split.reduce((a, b) => a + b, 0) > 0)) {
    throw new Error(`swapkit: bucket() split needs 1 to ${LETTERS.length} non-negative weights that add up to more than 0`);
  }
  const letters = validLetters(split);

  const force = forced(testId);
  if (force && letters.includes(force)) return force;

  const key = "swap_" + testId;
  const saved = readStorage(key) ?? readCookie(key) ?? memory.get(key) ?? null;
  if (saved && letters.includes(saved)) {
    // Keep both stores in step, so a visitor who loses one still keeps their group.
    writeStorage(key, saved);
    writeCookie(key, saved);
    memory.set(key, saved);
    return saved;
  }

  const total = split.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  let pick = split.length - 1;
  for (let i = 0; i < split.length; i++) {
    if (roll < (split[i] as number)) {
      pick = i;
      break;
    }
    roll -= split[i] as number;
  }
  const letter = letters[pick] as string;
  writeStorage(key, letter);
  writeCookie(key, letter);
  memory.set(key, letter);
  return letter;
}

/** Forget remembered assignments held in memory (used by tests and by revert tooling). */
export function _resetBucketMemory(): void {
  memory.clear();
}
