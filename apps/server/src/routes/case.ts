import type { FastifyInstance } from "fastify";
import { CaseFileResponse } from "@iz/schema";
import type { AppContext } from "../app-context.js";
import { loadTeamState } from "../game.js";
import { hostReachable } from '@iz/runtime';

/**
 * GET /api/case (M1): the desktop shell's case file side panel data — gates
 * that are available but unsolved (open), and the definition of reports whose
 * gates are visible to this team. Slot ANSWER data never leaves the server.
 */
export function registerCaseRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get("/api/case", async (request, reply) => {
    const auth = request.auth;
    if (auth === undefined) return reply.code(401).send({ error: "unauthorized" });
    const bundle = ctx.bundles.get(auth.team.worldId);
    if (bundle === undefined || bundle.bundleHash !== auth.team.bundleHash) {
      return reply.code(409).send({ error: "world build no longer matches the team" });
    }
    const { state } = await loadTeamState(ctx.db, bundle, auth.team.id);
    const now = ctx.clock.now();
    // A gate is "open" when its requires condition is satisfied in state.
    const { evaluateCondition } = await import("@iz/runtime");
    const openGates = bundle.gates
      .filter(
        (gate) =>
          state.solvedGates[gate.id] === undefined &&
          (gate.requires === undefined || evaluateCondition(gate.requires, state, bundle, now)) &&
          (gate.check.kind !== 'terminal' || bundle.world.hosts.some((h) => h.host === ('host' in gate.check ? gate.check.host : undefined) && hostReachable(bundle, h, state, (id) => state.unlocked.has(id), now)))
      )
      .map((gate) => ({
        gateId: gate.id,
        title: gate.title,
        kind: gate.check.kind,
        ...(gate.prompt !== undefined ? { prompt: gate.prompt } : {}),
        ...(gate.check.kind === "terminal" ? { host: gate.check.host } : {}),
        ...(gate.check.kind === "report" ? { reportId: gate.check.report } : {}),
        hints: bundle.hints
          .filter((hint) => hint.gate === gate.id)
          .map((hint) => ({ tier: hint.tier, cost: hint.cost }))
          .sort((a, b) => a.tier - b.tier),
      }));
    const openGateIds = new Set(openGates.map((g) => g.gateId));
    const solvedGateIds = new Set(Object.keys(state.solvedGates));
    const reports = bundle.reports.filter((report) =>
      bundle.gates.some(
        (gate) =>
          gate.check.kind === "report" &&
          gate.check.report === report.id &&
          (openGateIds.has(gate.id) ||
            solvedGateIds.has(gate.id) ||
            gate.requires === undefined ||
            evaluateCondition(gate.requires, state, bundle, now))
      )
    );
    return CaseFileResponse.parse({
      solvedGates: bundle.gates.filter((gate) => solvedGateIds.has(gate.id)).map((gate) => ({ gateId: gate.id, title: gate.title })),
      openGates,
      reports: reports.map((report) => ({
        reportId: report.id,
        title: report.title,
        groups: report.groups.map((group) => ({
          id: group.id,
          slots: group.slots.map((slot) => ({
            id: slot.id,
            label: slot.label,
            type: slot.type,
            ...(slot.options !== undefined ? { options: slot.options } : {}),
          })),
        })),
      })),
    });
  });
}
