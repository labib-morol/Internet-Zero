import { z } from "zod";

export const Normalizer = z.enum(["nfkc", "lower", "trim", "collapse", "stripPunct", "isoDate"]);
export type Normalizer = z.infer<typeof Normalizer>;

/**
 * Shared answer normalization. The compiler hashes with this and the runtime
 * hashes submissions with it — a single implementation so the two can never
 * drift. Pure string operations only.
 */
export function normalizeAnswer(input: string, steps: readonly Normalizer[]): string {
  let s = input;
  for (const step of steps) {
    switch (step) {
      case "nfkc":
        s = s.normalize("NFKC");
        break;
      case "lower":
        s = s.toLowerCase();
        break;
      case "trim":
        s = s.trim();
        break;
      case "collapse":
        s = s.replace(/\s+/g, " ");
        break;
      case "stripPunct":
        // Removing punctuation can leave double or edge spaces; tidy them too.
        s = s.replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
        break;
      case "isoDate":
        s = isoDate(s);
        break;
    }
  }
  return s;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function ymd(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1000 || y > 9999) return undefined;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Canonical calendar date for report "date" slots. Accepts unambiguous forms:
 * 2026-10-30, 2026/10/30, 2026-10-30T16:45Z, 30 Oct 2026, October 30th, 2026.
 * Day-first or month-first numeric forms (10/30/2026) are ambiguous across
 * locales and are left as typed (lowercased), so they simply do not match.
 */
function isoDate(input: string): string {
  const t = input.trim().toLowerCase();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[t\s].*)?$/.exec(t);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3])) ?? t;
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\.?,?\s+(\d{4})$/.exec(t);
  if (m) {
    const month = MONTHS.indexOf(m[2]!.slice(0, 3)) + 1;
    if (month > 0) return ymd(Number(m[3]), month, Number(m[1])) ?? t;
  }
  m = /^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(t);
  if (m) {
    const month = MONTHS.indexOf(m[1]!.slice(0, 3)) + 1;
    if (month > 0) return ymd(Number(m[3]), month, Number(m[2])) ?? t;
  }
  return t;
}
