# INTRANET ZERO

The internet is your crime scene. An open-source engine and hosted browser game for
investigating fictional internet worlds: browse a dead company's leftover services, collect
evidence, link it into claims, and file case reports that are graded against a canonical truth.

## Quick start

Prerequisites: Node 24 (engines `>=22`), pnpm 12, Docker (for Postgres).

```bash
pnpm install
docker compose -f infra/docker-compose.yml up -d          # Postgres 18
cp .env.example .env                                       # then set SESSION_SECRET
pnpm run worlds:build                                      # compile both public cases
pnpm run dev                                               # API :8080 + web :5173
```

Open http://localhost:5173. **Open the case** starts the tutorial "Lost and Found";
the case list below it opens any other compiled case. Both public cases are CC BY 4.0
and playable in the browser, keyboard-only and over MCP:

| Case | Length | Services |
| --- | --- | --- |
| Lost and Found (`worlds/tutorial`) | 15 min, tutorial | forge, mail, forum, terminal |
| The Last Release (`worlds/last-release`) | 45 min, medium | forge, forum, archive, mail, terminal |

The interface is a dark terminal desktop with colour drift, scanlines and glitch
type. **Calm mode** in the menu bar turns every flicker and animation off, and it is
on by default when the system asks for reduced motion.

Behind a proxy (Render, nginx), set `TRUST_PROXY` to the number of proxy hops so rate
limits see the real client address (`infra/render.yaml` sets 1).

## Tests

```bash
pnpm build && pnpm lint && pnpm typecheck
pnpm test                 # unit + integration (Postgres tests need Docker)
pnpm run test:integration # headless playthroughs of both cases, leak suite, scorer
pnpm exec playwright test --workers=1   # real-browser tutorial + axe
```

## Agents (MCP)

The same worlds are playable over MCP with exactly a player's permissions:
create a token in the Help window (or `pnpm iz agent-token --team <id>`), then
connect a Streamable-HTTP client to `<origin>/mcp`. See `docs/mcp/connect.md` and
run the scripted tutorial oracle with `pnpm exec tsx tools/benchmark.ts`
(scorer JSON lands in `docs/mcp/tutorial-benchmark.json`; policy in
`docs/mcp/benchmark.md`).

## Status

M0 to M2 are built: the engine, five fictional services (forge, mail, archive,
terminal, forum), team invites, GitHub sign-in, the MCP server with agent tokens, the
oracle and the scorer. Two public cases ship. Not done: a public deploy (the Render
blueprint is ready but needs an account and secrets), and the real-browser Playwright
and axe suite has not been re-run since the December redesign. Details and evidence:
`docs/STATUS.md` (ledger), `docs/PLAN.md`, `docs/security/`.

Engine Apache-2.0 · sample worlds CC BY 4.0
