import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WorldBundle, type Clock, type Actor, type Action, type GameEvent, type RuntimeState } from "@iz/schema";
import { apply, fold, isWorldComplete, sessionStartEvent, settleEvents } from "@iz/runtime";

/**
 * Headless playthrough of the second public case, "The Last Release": every
 * gate solved by actions only, in the order a player meets them. The bundle
 * must be compiled first: `pnpm run worlds:build`.
 */

const BUNDLE_PATH = resolve("dist/worlds/last-release@1.0.0.json");
const POISON = "a.159315a072f4a2109c38ffce02cedf8b39dd7fc9";
const T0 = Date.parse("2026-12-01T09:00:00.000Z");
const at = (minutes: number): string => new Date(T0 + minutes * 60_000).toISOString();
const clock = (t: string): Clock => ({ now: () => t });
const actor: Actor = { userId: "user-lr", kind: "human" };

function loadBundle(): WorldBundle {
  expect(existsSync(BUNDLE_PATH), `bundle missing — run \`pnpm run worlds:build\` (${BUNDLE_PATH})`).toBe(true);
  return WorldBundle.parse(JSON.parse(readFileSync(BUNDLE_PATH, "utf8")));
}

type Run = (action: Action, t: string) => { state: RuntimeState; result: unknown; rejection?: { code: string } };

function session(bundle: WorldBundle): { run: Run; log: GameEvent[]; state: () => RuntimeState; read: (path: string, t: string) => void } {
  const log: GameEvent[] = [sessionStartEvent(bundle, "team-lr", at(0), actor)];
  let seq = 1;
  let state = fold(bundle, log);
  const run: Run = (action, t) => {
    const r = apply(bundle, state, action, actor, clock(t), seq++);
    // Settle like the server does: gates and world events that became due fire now.
    log.push(...settleEvents(bundle, state, r.events, actor, clock(t)));
    state = fold(bundle, log);
    return { state, result: r.result, rejection: r.rejection };
  };
  const read = (path: string, t: string): void => {
    const read: GameEvent = { type: "TerminalRead", host: "ci.corvid.crv", path, at: t, by: actor.userId, actorKind: actor.kind };
    log.push(...settleEvents(bundle, state, [read], actor, clock(t)));
    state = fold(bundle, log);
  };
  return { run, log, state: () => state, read };
}

const ok = (r: ReturnType<Run>): ReturnType<Run> => {
  expect(r.rejection, JSON.stringify(r.rejection)).toBeUndefined();
  return r;
};

describe("The Last Release: headless playthrough", () => {
  it("plays from the entry repo to world-complete", () => {
    const bundle = loadBundle();
    const s = session(bundle);

    ok(s.run({ type: "open", url: bundle.world.entry }, at(0)));
    // Mail and the build node are locked until the key holder is named.
    expect(s.run({ type: "open", url: "mail.corvid.crv/" }, at(1)).rejection).toBeDefined();

    const poison = ok(s.run({ type: "collect", artifactId: POISON }, at(2))).result as { evidenceId: string };
    expect(s.state().solvedGates["g.release"]).toBeDefined();
    ok(s.run({ type: "open", url: "vault.corvid.crv/" }, at(3)));

    // The git author says Juno; the signature says RK-7, which only Dev held.
    expect(s.run({ type: "submitAnswer", gateId: "g.keyholder", answer: "Juno Park" }, at(4)).rejection?.code).toBe("invalid_input");
    ok(s.run({ type: "submitAnswer", gateId: "g.keyholder", answer: "Dev Malhotra" }, at(5)));

    // The intern's alibi: the repair intake mail contradicts the commit.
    ok(s.run({ type: "open", url: "mail.corvid.crv/" }, at(6)));
    const receipt = ok(s.run({ type: "collect", artifactId: "a.m-fixpoint-1" }, at(7))).result as { evidenceId: string };
    ok(s.run({ type: "link", from: receipt.evidenceId, to: poison.evidenceId, relation: "contradicts", confidence: 3 }, at(8)));
    expect(s.state().solvedGates["g.alibi"]).toBeDefined();

    // The build node passphrase: codename + last signed build number.
    ok(s.run({ type: "submitAnswer", gateId: "g.ci-pass", answer: "Magpie-2041" }, at(9)));
    s.read("/var/log/ci/builds.log", at(10));
    s.read("/etc/ci/hosts", at(11));
    expect(s.state().solvedGates["g.trace"]).toBeDefined();

    // The build bot writes to the intern once build 2041 has been traced.
    expect(s.state().firedEvents.has("e.build-2045")).toBe(true);
    const report = bundle.reports.find((r) => r.id === "r.last-release")!;
    ok(s.run({ type: "submitReport", reportId: report.id, groupId: "A", slots: { "s.pusher": "Dev Malhotra", "s.date": "2026-09-18" } }, at(12)));
    ok(
      s.run(
        {
          type: "submitReport",
          reportId: report.id,
          groupId: "B",
          slots: { "s.blamed": "Juno Park", "s.rewriter": "Halvard Bright", "s.paid": "Northgate Analytics" },
        },
        at(13)
      )
    );
    expect(s.state().solvedGates["g.report"]).toBeDefined();
    expect(isWorldComplete(bundle, s.state())).toBe(false);
    s.read("/var/spool/ci/queue", at(14));
    expect(isWorldComplete(bundle, s.state())).toBe(true);
    expect(s.state().score).toBe(950);

    const serialized = JSON.stringify(s.log);
    expect(serialized).not.toContain("magpie2041");
    expect(serialized).not.toContain("answerHashes");
  });

  it("refuses the blamed intern as the release's builder", () => {
    const bundle = loadBundle();
    const s = session(bundle);
    ok(s.run({ type: "collect", artifactId: POISON }, at(1)));
    ok(s.run({ type: "submitAnswer", gateId: "g.keyholder", answer: "dmalhotra" }, at(2)));
    const r = s.run({ type: "submitReport", reportId: "r.last-release", groupId: "A", slots: { "s.pusher": "Juno Park", "s.date": "2026-09-18" } }, at(3));
    // The report is locked until the trace and alibi gates are solved.
    expect(r.rejection).toBeDefined();
  });

  it("never ships fixed redaction text in the bundle", () => {
    const raw = readFileSync(BUNDLE_PATH, "utf8");
    expect(raw).not.toContain("colocation site");
    expect(raw).not.toContain("The CTO disagrees");
    expect(raw).not.toContain("Northgate's offer");
  });
});
