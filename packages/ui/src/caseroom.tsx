import type { ReactNode } from "react";
import type { WireRuntimeState } from "./state/wire.js";

/**
 * Case-room vocabulary (2026-12 "crime scene" pass): the interface frames the
 * fictional internet as a scene under examination. Collected evidence gets a
 * stable exhibit number, the case gets a case number, windows wear evidence
 * tags. Everything here is presentation only: numbers are derived from team
 * state, never stored, so every teammate sees the same labels.
 */

/** Stable, short case number for a team's case: IZ-<year>-<4 hex>. */
export function caseNumber(worldId: string, teamId: string | undefined, startedAt: string | undefined): string {
  const seed = `${worldId}|${teamId ?? ""}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const year = startedAt !== undefined && /^\d{4}/.test(startedAt) ? startedAt.slice(0, 4) : "0000";
  return `IZ-${year}-${(h >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(0, 4)}`;
}

export interface Exhibit {
  number: number;
  label: string;
  evidenceId: string;
  artifactId: string;
  host: string;
  path: string;
  service: string;
  collectedAt: string;
}

export function exhibitLabel(n: number): string {
  return `EXHIBIT ${String(n).padStart(2, "0")}`;
}

/**
 * Exhibits in the order they were bagged. Archived evidence keeps its number
 * (exhibit numbers never shift), it is only left out of the active list.
 */
export function exhibits(state: Pick<WireRuntimeState, "evidence"> | undefined, includeArchived = false): Exhibit[] {
  if (state === undefined) return [];
  const all = Object.values(state.evidence).sort((a, b) => a.collectedAt.localeCompare(b.collectedAt) || a.id.localeCompare(b.id));
  return all
    .map((item, i) => ({
      number: i + 1,
      label: exhibitLabel(i + 1),
      evidenceId: item.id,
      artifactId: item.artifactId,
      host: item.provenance.host,
      path: item.provenance.path,
      service: item.provenance.service,
      collectedAt: item.collectedAt,
      archived: item.archived,
    }))
    .filter((e) => includeArchived || !e.archived)
    .map(({ archived: _archived, ...rest }) => rest);
}

/** First exhibit number given to an artifact, if it has been bagged. */
export function exhibitFor(state: Pick<WireRuntimeState, "evidence"> | undefined, artifactId: string): Exhibit | undefined {
  return exhibits(state, true).find((e) => e.artifactId === artifactId);
}

/** Yellow-and-black scene tape. Decorative only. */
export function SceneTape({ text = "CRIME SCENE · DO NOT CROSS" }: { text?: string }): ReactNode {
  const run = Array.from({ length: 12 }, () => text).join("   ·   ");
  return (
    <div className="iz-tape" aria-hidden="true">
      <span className="iz-tape__text">{run}</span>
    </div>
  );
}

/** A rubber stamp. Decorative unless given a label for screen readers. */
export function Stamp({ children, tone = "red", label }: { children: ReactNode; tone?: "red" | "blue" | "black"; label?: string }): ReactNode {
  return (
    <span className={`iz-stamp iz-stamp--${tone}`} {...(label !== undefined ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {children}
    </span>
  );
}
