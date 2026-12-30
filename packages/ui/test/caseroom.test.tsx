import { describe, expect, it } from "vitest";
import { caseNumber, exhibitFor, exhibits } from "../src/caseroom.js";

const ev = (id: string, artifactId: string, collectedAt: string, archived = false) => ({
  id,
  artifactId,
  collectedBy: "u1",
  collectedAt,
  provenance: { host: "forge.x.crv", path: "/a", service: "forge" },
  archived,
});

describe("case-room vocabulary", () => {
  it("numbers exhibits in the order they were bagged and keeps numbers when one is archived", () => {
    const state = {
      evidence: {
        b: ev("b", "a.two", "2026-12-01T09:05:00Z"),
        a: ev("a", "a.one", "2026-12-01T09:01:00Z", true),
        c: ev("c", "a.three", "2026-12-01T09:09:00Z"),
      },
    };
    expect(exhibits(state).map((e) => `${e.label} ${e.artifactId}`)).toEqual(["EXHIBIT 02 a.two", "EXHIBIT 03 a.three"]);
    expect(exhibitFor(state, "a.one")?.label).toBe("EXHIBIT 01");
    expect(exhibitFor(state, "a.none")).toBeUndefined();
  });

  it("gives a team a stable case number", () => {
    const a = caseNumber("last-release", "team-1", "2026-12-01T09:00:00Z");
    expect(a).toMatch(/^IZ-2026-[0-9A-F]{4}$/);
    expect(caseNumber("last-release", "team-1", "2026-12-01T09:00:00Z")).toBe(a);
    expect(caseNumber("last-release", "team-2", "2026-12-01T09:00:00Z")).not.toBe(a);
  });
});
