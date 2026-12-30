import type { FastifyInstance } from 'fastify';
import { hostHeaderValidation } from '@modelcontextprotocol/fastify';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { createGameMcpServer } from '@iz/mcp';
import { and, eq } from 'drizzle-orm';
import type { AppContext } from '../app-context.js';
import { hashToken } from '../auth.js';
import { findLiveAgentToken, touchAgentToken } from '../db/agent-tokens.js';
import { teamMembers, teams } from '../db/schema.js';
import { gameToolBridge } from '../mcp-bridge.js';

const CALLS_PER_MINUTE = 60;
const MAX_BATCH = 20;
/** Bridges are cheap to rebuild; cap the cache so revoked tokens do not pile up. */
const MAX_BRIDGES = 500;

export async function registerMcpRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const counts = new Map<string, number[]>();
  const bridges = new Map<string, ReturnType<typeof gameToolBridge>>();
  await app.register(async (mcp) => {
    mcp.addHook('onRequest', hostHeaderValidation([new URL(ctx.config.publicOrigin).hostname]));
    mcp.post('/mcp', async (request, reply) => {
      const raw = request.headers.authorization;
      const token = typeof raw === 'string' && raw.startsWith('Bearer ') ? raw.slice(7) : undefined;
      const record = token ? await findLiveAgentToken(ctx.db, hashToken(token)) : undefined;
      if (!record) return reply.code(401).send({ error: 'unauthorized' });
      const memberships = await ctx.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, record.teamId), eq(teamMembers.userId, record.userId)));
      const team = (await ctx.db.select().from(teams).where(eq(teams.id, record.teamId)))[0];
      if (!memberships.length || !team) return reply.code(401).send({ error: 'unauthorized' });
      // Count every tools/call, including each element of a JSON-RPC batch, so a
      // batch cannot bypass the 60 calls per minute per token budget.
      const messages: unknown[] = Array.isArray(request.body) ? request.body : [request.body];
      const calls = messages.filter((m) => typeof m === 'object' && m !== null && (m as { method?: unknown }).method === 'tools/call').length;
      if (Array.isArray(request.body) && request.body.length > MAX_BATCH) {
        return reply.code(413).send({ error: `batch too large (max ${MAX_BATCH})` });
      }
      const now = Date.now();
      const recent = (counts.get(record.id) ?? []).filter((at) => now - at < 60_000);
      if (calls > 0) {
        if (recent.length + calls > CALLS_PER_MINUTE) {
          const retry = recent.length > 0 ? Math.max(1, Math.ceil((recent[0]! + 60_000 - now) / 1000)) : 60;
          return reply.code(429).header('Retry-After', String(retry)).send({ error: 'rate limited' });
        }
        for (let i = 0; i < calls; i += 1) recent.push(now);
      }
      if (recent.length > 0) counts.set(record.id, recent); else counts.delete(record.id);
      await touchAgentToken(ctx.db, record.teamId, record.id);
      let bridge = bridges.get(record.id);
      if (!bridge) {
        if (bridges.size >= MAX_BRIDGES) bridges.delete(bridges.keys().next().value!);
        bridge = gameToolBridge(ctx, record.teamId, record.userId, team.worldId);
        bridges.set(record.id, bridge);
      }
      const server = createGameMcpServer(bridge);
      const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      await server.connect(transport);
      reply.hijack();
      reply.raw.on('close', () => { void transport.close(); void server.close(); });
      await transport.handleRequest(request.raw, reply.raw, request.body);
    });
    for (const method of ['GET', 'DELETE'] as const) {
      mcp.route({ method, url: '/mcp', handler: async (_request, reply) => reply.code(405).send({ error: 'method not allowed' }) });
    }
  });
}
