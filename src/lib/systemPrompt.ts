/**
 * System prompts the app opened itself, other than the biometric one (which
 * src/lib/biometric.ts tracks): today, Android's camera and notification
 * permission prompts.
 *
 * Like the biometric prompt, each of these can make the WebView report "hidden" for a
 * moment, and the auto-lock (src/lib/useAutoLock.ts) must not take that for a
 * trip to the background. Unlike the biometric prompt, nothing here is worth holding a lock off
 * for long: a prompt counts as open for SYSTEM_PROMPT_MAX_MS at most.
 */
export const SYSTEM_PROMPT_MAX_MS = 60_000;

/** When each open prompt went up. */
const open = new Set<{ at: number }>();

/** When a prompt was last answered in time; 0 if never. */
let endedAt = 0;

/** A system prompt the app opened is going up. Returns the function to call when it is answered. */
export function beginSystemPrompt(now = Date.now()): (now?: number) => void {
  const prompt = { at: now };
  open.add(prompt);
  return (end = Date.now()) => {
    if (!open.delete(prompt)) return;
    if (end - prompt.at < SYSTEM_PROMPT_MAX_MS) endedAt = end;
  };
}

/** True while one is open and younger than SYSTEM_PROMPT_MAX_MS. */
export function isSystemPromptOpen(now = Date.now()): boolean {
  for (const prompt of open) {
    const age = now - prompt.at;
    // A clock set back must not stretch the limit.
    if (age >= 0 && age < SYSTEM_PROMPT_MAX_MS) return true;
  }
  return false;
}

/** How long until the youngest open prompt reaches SYSTEM_PROMPT_MAX_MS; 0 when none is open. */
export function systemPromptRemainingMs(now = Date.now()): number {
  let left = 0;
  for (const prompt of open) {
    const age = now - prompt.at;
    if (age >= 0 && age < SYSTEM_PROMPT_MAX_MS) left = Math.max(left, SYSTEM_PROMPT_MAX_MS - age);
  }
  return left;
}

/** When a prompt was last answered in time; 0 if never. An answer after the limit does not count. */
export function lastSystemPromptEnd(): number {
  return endedAt;
}
