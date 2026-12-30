import { describe, expect, it } from "vitest";
import { bearer, createGuestSession, createTestApp, postgresUp } from "./helpers.js";

const pgUp = await postgresUp();

describe.skipIf(!pgUp)("review fixes (2026-12): routing, limits, validation", () => {
  it("a recovered session lands in the team the player last joined", async () => {
    const env = await createTestApp();
    try {
      const owner = await createGuestSession(env.app, "tutorial");
      const joiner = await createGuestSession(env.app, "tutorial");
      const code = (await env.app.inject({ method: "POST", url: "/api/teams/invite", headers: bearer(owner.sessionToken) })).json().code as string;
      const joined = await env.app.inject({ method: "POST", url: "/api/teams/join", headers: bearer(joiner.sessionToken), payload: { code } });
      expect(joined.json()).toMatchObject({ teamId: owner.teamId, alreadyMember: false });
      // Joining again is a harmless rebind, even when the team is full later.
      const again = await env.app.inject({ method: "POST", url: "/api/teams/join", headers: bearer(joiner.sessionToken), payload: { code } });
      expect(again.json()).toMatchObject({ teamId: owner.teamId, alreadyMember: true });
      const resumed = await env.app.inject({ method: "POST", url: "/api/sessions/resume", payload: { recoveryCode: joiner.recoveryCode } });
      expect(resumed.statusCode).toBe(201);
      expect(resumed.json().teamId).toBe(owner.teamId);
    } finally { await env.close(); }
  });

  it("counts every tools/call inside a JSON-RPC batch against the per-token budget", async () => {
    const env = await createTestApp({ requestsPerMinute: 500 });
    try {
      const a = await createGuestSession(env.app, "tutorial");
      const token = (await env.app.inject({ method: "POST", url: "/api/agent-tokens", headers: bearer(a.sessionToken), payload: { label: "batch" } })).json().token as string;
      const headers = { ...bearer(token), host: "localhost:8080", accept: "application/json, text/event-stream" };
      let id = 1;
      const call = () => ({ jsonrpc: "2.0", id: id++, method: "tools/call", params: { name: "iz_status", arguments: {} } });
      const tooBig = await env.app.inject({ method: "POST", url: "/mcp", headers, payload: Array.from({ length: 21 }, call) });
      expect(tooBig.statusCode).toBe(413);
      for (let i = 0; i < 3; i++) {
        const ok = await env.app.inject({ method: "POST", url: "/mcp", headers, payload: Array.from({ length: 20 }, call) });
        expect(ok.statusCode).toBe(200);
      }
      const over = await env.app.inject({ method: "POST", url: "/mcp", headers, payload: call() });
      expect(over.statusCode).toBe(429);
    } finally { await env.close(); }
  });

  it("rejects a malformed agent-token id with 400 instead of a database error", async () => {
    const env = await createTestApp();
    try {
      const a = await createGuestSession(env.app, "tutorial");
      const res = await env.app.inject({ method: "DELETE", url: "/api/agent-tokens/not-a-uuid", headers: bearer(a.sessionToken) });
      expect(res.statusCode).toBe(400);
    } finally { await env.close(); }
  });

  it("re-reading a paid hint is free and returns the same text", async () => {
    const env = await createTestApp();
    try {
      const a = await createGuestSession(env.app, "tutorial");
      const ask = () => env.app.inject({ method: "POST", url: "/api/actions", headers: bearer(a.sessionToken), payload: { action: { type: "requestHint", gateId: "g.first-commit", tier: 1 } } });
      const first = (await ask()).json();
      const second = (await ask()).json();
      expect(first.result.cost).toBe(10);
      expect(second.result).toMatchObject({ text: first.result.text, cost: 0 });
      const state = (await env.app.inject({ method: "GET", url: "/api/state", headers: bearer(a.sessionToken) })).json().state;
      expect(state.score).toBe(-10);
    } finally { await env.close(); }
  });
});

describe.skipIf(!pgUp)("case catalogue and case file (2026-12 redesign)", () => {
  it("lists every case publicly without spoiling hosts, gates or canon", async () => {
    const env = await createTestApp();
    try {
      const res = await env.app.inject({ method: "GET", url: "/api/catalog" });
      expect(res.statusCode).toBe(200);
      const worlds = res.json().worlds as Array<{ worldId: string; title: string; difficulty?: string }>;
      expect(worlds.map((w) => w.worldId)).toEqual(expect.arrayContaining(["tutorial", "last-release"]));
      expect(worlds.find((w) => w.worldId === "last-release")).toMatchObject({ title: "The Last Release", difficulty: "medium", minutes: 45 });
      const raw = res.payload;
      for (const banned of ["corvid.crv", "g.release", "answerHashes", "canon", "magpie"]) expect(raw).not.toContain(banned);
    } finally { await env.close(); }
  });

  it("describes each open gate by kind, with its prompt and hint costs, never its answers", async () => {
    const env = await createTestApp();
    try {
      const a = await createGuestSession(env.app, "last-release");
      const res = await env.app.inject({ method: "GET", url: "/api/case", headers: bearer(a.sessionToken) });
      expect(res.statusCode).toBe(200);
      const open = res.json().openGates as Array<{ gateId: string; kind: string; prompt?: string; hints: Array<{ tier: number; cost: number }> }>;
      expect(open.map((g) => g.gateId)).toEqual(["g.release"]);
      expect(open[0]).toMatchObject({ kind: "evidenceSet", hints: [{ tier: 1, cost: 10 }, { tier: 2, cost: 25 }, { tier: 3, cost: 50 }] });
      expect(open[0]!.prompt).toContain("collect it as evidence");
      expect(res.payload).not.toContain("159315a072f4");
      expect(res.payload).not.toContain("answerHashes");
      expect(res.json().solvedGates).toEqual([]);
      await env.app.inject({ method: "POST", url: "/api/actions", headers: bearer(a.sessionToken), payload: { action: { type: "collect", artifactId: "a.159315a072f4a2109c38ffce02cedf8b39dd7fc9" } } });
      const after = (await env.app.inject({ method: "GET", url: "/api/case", headers: bearer(a.sessionToken) })).json();
      expect(after.solvedGates).toEqual([{ gateId: "g.release", title: "The Poisoned Commit" }]);
      expect(after.openGates.map((g: { gateId: string }) => g.gateId)).toEqual(["g.keyholder"]);
      // Commit pages name the signer instead of showing an identity id.
      const commit = (await env.app.inject({ method: "GET", url: "/api/view?host=forge.corvid.crv&path=corvid%2Fquill%2Fcommit%2F159315a072f4a2109c38ffce02cedf8b39dd7fc9", headers: bearer(a.sessionToken) })).json();
      expect(commit.view.commit.signedBy).toMatchObject({ displayName: "Corvid Release Signing" });
    } finally { await env.close(); }
  });
});
