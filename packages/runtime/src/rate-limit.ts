import type { Attempt, RuntimeState } from "@iz/schema";

/** §8: max 10 attempts per team per gate in any rolling 10 minutes. */
export const RATE_WINDOW_MS = 10 * 60 * 1000;
export const RATE_MAX_ATTEMPTS = 10;
/** retryAfterSeconds is never below 1s or above the window length. */
export const RATE_MAX_SECONDS = RATE_WINDOW_MS / 1000;
/** state.attempts entries are capped to the last 50 per key to bound memory. */
export const MAX_TRACKED_ATTEMPTS = 50;

export interface RateVerdict {
  limited: boolean;
  retryAfterSeconds?: number;
  recent: number;
}

/**
 * Rate-limit verdict for one key (gate id, or report id for report gates).
 *
 * Attempts are recorded ONLY as AnswerRejected / ReportRejected events, so
 * fold rebuilds them and the limit survives restarts. A throttled attempt is
 * logged (with retryAfterSeconds) but does NOT count as an attempt: a player
 * who waits exactly as long as we tell them is always let back in.
 *
 * The rolling window uses real session time (the injected clock), not world
 * time: this is an anti-brute-force guard, not fiction. retryAfterSeconds is
 * the honest time until enough attempts leave the window for one more try.
 */
export function rateLimitFor(state: RuntimeState, key: string, now: string): RateVerdict {
  const nowMs = Date.parse(now);
  const attempts = state.attempts[key] ?? [];
  const recentAt: number[] = [];
  if (!Number.isNaN(nowMs)) {
    for (const attempt of attempts) {
      const atMs = Date.parse(attempt.at);
      if (!Number.isNaN(atMs) && atMs > nowMs - RATE_WINDOW_MS) recentAt.push(atMs);
    }
  }
  const recent = recentAt.length;
  if (recent < RATE_MAX_ATTEMPTS) return { limited: false, recent };
  recentAt.sort((a, b) => a - b);
  // After the (recent - MAX + 1) oldest attempts expire, one more try fits.
  const freesAt = recentAt[recent - RATE_MAX_ATTEMPTS]! + RATE_WINDOW_MS;
  const retryAfterSeconds = Math.min(RATE_MAX_SECONDS, Math.max(1, Math.ceil((freesAt - nowMs) / 1000)));
  return { limited: true, retryAfterSeconds, recent };
}

/** fold-side attempt recording with the 50-entry cap (keeps the NEWEST 50). */
export function recordAttempt(attempts: Record<string, Attempt[]>, key: string, at: string, by: string): void {
  const arr = attempts[key] ?? [];
  arr.push({ at, by });
  attempts[key] = arr.length > MAX_TRACKED_ATTEMPTS ? arr.slice(arr.length - MAX_TRACKED_ATTEMPTS) : arr;
}
