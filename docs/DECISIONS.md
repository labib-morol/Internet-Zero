# DECISIONS — INTRANET ZERO

Log of deviations, environment-driven choices and open questions. Format: id, status,
decision/options, reason. Master prompt §0.14: when the file and reality disagree, choose
the simplest option that keeps the architecture — except where the owner's rules require
stopping for a decision (version mismatches, private content).

## Open — owner decisions requested

### D5 — Push/CI auth (blocks M0 task 13)
`gh` CLI is not installed. Owner directed (2026-11-02): do NOT push tonight, do NOT open
PRs. Commit locally after every green task; write the CI workflow file and prove it by
running the exact same commands locally; mark "CI green on a PR" partial ("awaiting push auth").

## Recorded (no action needed now)

### D1 — Node.js version — RESOLVED (owner-approved 2026-11-02)
Owner decision: use the installed Node 24 LTS as an approved deviation; `engines.node`
is `>=22`; the Dockerfile uses `node:24-slim`.

### D2 — pnpm installation — RESOLVED
`corepack enable pnpm` failed (EPERM writing to `C:\Program Files\nodejs`), the approved
fallback `npm i -g pnpm` installed pnpm 12.16.1. Pinned in root `package.json`
`packageManager`.

### D3 — TypeScript line — RESOLVED
Pinned typescript 6.0.3 per owner decision. Verified compatible: tsc strict builds pass
and typescript-eslint 8.72.1 + eslint 10.14.0 lint clean (2026-11-02). If a future tool
rejects TS 6, fall back to the newest 5.x and record it here.

### D9 — pnpm build scripts for esbuild — RESOLVED
pnpm 12's policy ignores postinstall scripts for packages not explicitly allowed and
hard-errors on fresh installs. `onlyBuiltDependencies` did NOT satisfy pnpm 12.16.1
(tested empirically); the mechanism that works is `allowBuilds: {esbuild: true}` in
`pnpm-workspace.yaml` (equivalent to `pnpm approve-builds --all`). esbuild is the only
package in the tree with build scripts; it is a required, trusted tool of the
tsx/drizzle-kit/vitest toolchain. Docker and CI use a plain `pnpm install
--frozen-lockfile`, which is now clean.

### D10 — Docker daemon started
Docker Desktop was launched once (owner-approved) and became ready in ~10 s (server
29.6.1). Postgres via docker compose is available for M0 integration tests.

### D12 — Docker runtime stage copies the full workspace node_modules
`pnpm deploy --prod` was deferred: pnpm 12's deploy flow needs extra workspace
configuration and the slim-runtime optimization is deferred to the M2 deploy task
(master prompt §17.3). The M0 image is functional (multi-stage, non-root, compiled
worlds baked in, 589 MB) but not yet minimal.

### D13 — RuntimeState over the wire (server integration)
JSON cannot carry `Set`, so the server serializes `RuntimeState.unlocked` and
`.firedEvents` as sorted arrays (apps/server/src/state-wire.ts) and the response is
validated against the frozen schema before conversion. Clients wrap them in `new Set()`.
Recorded per §19.3's contract-change rule: the schema itself is unchanged.

### D14 — Event store identity column
`events.id` uses `GENERATED ALWAYS AS IDENTITY` (bigint) instead of `bigserial` —
same effect, stricter; §15's `id bigserial` intent preserved.

### D15 — Recovery codes are reusable credentials
"Shown once" is implemented as display-once (users keep the code like a password and
can resume with it repeatedly). api.ts's "only way back into a guest account" reading.

### D16 — packages/terminal exec context parameter
§19.3 freezes `exec(fs, overlay, cwd, line)`; the implementation adds an optional
5th parameter `ctx` ({host, user, now, forge?, verify?}) needed to emit schema-valid
`TerminalRead`/`TerminalOverlayWrite` events (which require `host`) and to serve
`whoami`/`date`/`log`/`verify`. Backwards compatible with the frozen 4-arg signature.
`connect` is intercepted by the server (gate-checked host operation, not a filesystem
one); `clear`/`history`/`logout` are accepted client-side no-ops.

### D18 — view() takes an injected `now`
§10's view signature is `view(bundle, state, host, path)`; the implementation adds a
5th parameter `now: string` so time-based visibility conditions are evaluated with the
server's clock (the same pattern as the runtime's injected Clock). Recorded per §19.3's
contract-change rule.

### D19 — WorldBundle carries structured forge/mail sources
View building needs structured data (commit changes, mail metadata) that artifact
bodies/ASTs cannot carry losslessly. WorldBundle gains server-side `forge: ForgeRepo[]`
and `mailboxes: Mailbox[]` (with `.default([])` for compatibility). These sections are
world content, not canon, and are still never sent raw to clients — only projected into
view models.
### D17 — Postgres 18 volume layout + compose context bug on this machine
Postgres 18 images expect the volume at `/var/lib/postgresql` (single mount); the
legacy `.../data` mount makes the container exit. Separately, `docker compose` v5.2
on this Windows machine fails to resolve the build context when the repo path
contains a space ("GetFileAttributesEx C:\Users\T14S\infra" — path mangling) even
with absolute `-f`/short paths; plain `docker build` is unaffected. Workaround
committed as `infra/compose.prebuilt.yml` (build with docker build, run compose with
the prebuilt image). Revisit when compose fixes the resolution.

### D10 — Docker daemon started
Docker Desktop was launched once (owner-approved) and became ready in ~10 s (server
29.6.1). Postgres via docker compose is available for M0 integration tests.

### D11 — @playwright/cli installed locally, not globally
Owner safety rule: no global system changes except installing pnpm. `@playwright/cli`
therefore goes into the repo as a devDependency when browser checks start (M1) instead of
a global install; `playwright-cli install --skills` will run via `pnpm exec`.

### D4 — MCP SDK v2 packages verified
`@modelcontextprotocol/server` 2.4.0 and `@modelcontextprotocol/fastify` 2.0.1 exist on
npm — the prompt's SDK v2 requirement is satisfiable as written. `@modelcontextprotocol/sdk`
(1.32.2) is the banned v1 and will not be used. No `@modelcontextprotocol/client` package
exists; the agent-runner client (§14.3) will be resolved from the SDK v2 docs when M2 starts.
MCP work is M2 scope; nothing to do in M0.

### D6 — Postgres driver
Drizzle pairs with either `pg` 8.23.1 (node-postgres) or `postgres` 4.0.0 (postgres.js).
Choice: `pg` (the most common Drizzle/Postgres pairing, MIT). Recorded to avoid a silent swap.

### D7 — Workspace folder name
The workspace folder is still `C:\Users\T14S\BUP Hackathon`. The rename to "Internet Zero"
failed earlier because the open ZCode workspace held a Windows lock on it. Owner step:
close this workspace in ZCode, rename the folder, reopen from the new path. Purely cosmetic;
git and all tooling are unaffected.

### D8 — Interpretation: "playable from start to finish" in M0
Read as headless-playable via runtime actions (§19.1 M0 gate: "a test plays the tutorial
headless by actions only"), plus a persisting server. Browser UI playability is M1 per the
master prompt's milestone table and the owner's "no M1 features yet" instruction. Recorded
in docs/PLAN.md; flag if the owner intended otherwise.

### D20 — WorldSummary carries host metadata
The Network directory (§11.1) needs the world's hosts client-side without the whole
bundle. `WorldSummary.hosts` (additive, defaulted `[]`) exposes `{host, service, title}`
— world metadata a player sees in-game anyway; no canon, no gates, no visibility data.

### D21 — pnpm minimumReleaseAgeExclude for two pinned @tanstack packages
pnpm 12's minimum-release-age supply-chain policy refused the already-pinned
@tanstack/react-query 5.105.1 / @tanstack/query-core 5.105.1 during the web
foundation install. The web agent added a narrow exclusion for exactly those two
versions to pnpm-workspace.yaml (integrator-reviewed: both versions were verified
on npm during the M0 planning audit). Recorded rather than silently accepted.

### D23 — Hint text rides the requestHint result; GET /api/case serves report definitions
requestHint's result now includes the hint `text` (revealed only to the requesting
team via their own action result). The case-file panel needs report slot definitions
(labels, types, options — never answers), served by GET /api/case for gates visible to
the team. Both are additive contract changes recorded per §19.3.

### D24 — Continuation integrity repairs
`fold` now replays only recorded events. `apply` settles implicit gates after effects;
`settleEvents` makes interpreter batches record their gate completions before append.
Server retries broadcast exactly the retried persisted batch. Ending reads are declared
by terminal `completionFiles` metadata; the tutorial requires reading `/etc/motd`.
Public report forms no longer contain canonical `fact` identifiers. World host lists
are filtered to the requesting team's reachable hosts.

### D25 — Browser acceptance and local assets
In-app browser guest could not attach (`browser guest not attached (webview not ready)`).
Project Playwright uses the installed Edge channel instead, with reproducible UI-only tests.
MPL-2.0 @axe-core/playwright 4.14.0 performs accessibility checks. Fonts are self-hosted
OFL-1.1 Inter and IBM Plex Mono 5.3.0. Content-hash assets are emitted to WORLDS_DIR/assets
and served only for visible references. Private notes use their isolated database table.

### D26 — MCP v2 dependency verification correction
Official client 2.4.0 and node transport 2.1.2 are available (Apache-2.0). Prior claim
that the official client package did not exist was incorrect. Installed SDK README and
Fastify adapter README were read before implementation; v1 SDK remains prohibited.

### D27 — December 2026 review: content-safety fixes (schema-visible)
Fixed redactions are masked in the compiled bundle itself, not only in projections.
Every artifact is collectible (forge users, repos and terminal files were not, which
made required evidence uncollectible over MCP). Report slot normalizers: identity and
text strip punctuation; dates accept common formats via the new `isoDate`
normalizer. `TerminalHostMeta.user` names the in-fiction account. `IzInspectOutput`
gains `layers` so agents can read removable redactions the same way players do.

### D28 — Rate limit and hint semantics
`retryAfter` is the honest time until the oldest attempt leaves the 10-minute window
(cap 600 s); throttled submissions no longer count as attempts. Re-reading a hint
tier already paid for is free and emits no event; asking for a new tier after the
gate is solved is rejected as `already_solved`. World events fire inside
`settleEvents`, so an "after gate" event lands in the same batch as the gate.

### D29 — Redesign: visual system and motion policy
The UI moves to a dark "void" palette with neon accents, a slow hue drift
(`@property --iz-hue`), scanlines, noise, glitch display type and short "breach"
overlays on gate events. All motion is decoration only and sits behind
`html[data-fx]`: **Calm mode** (menu bar toggle, persisted in localStorage) and
`prefers-reduced-motion` both switch it off. Main content stays on solid dark
surfaces so contrast does not depend on the effects. Fonts: Space Grotesk, JetBrains
Mono, VT323, Rubik Glitch (OFL-1.1) and Special Elite (Apache-2.0), self-hosted;
Inter and IBM Plex Mono removed (supersedes the font part of D25).

### D30 — Additive contracts for the redesign
`GET /api/catalog` (public) lists compiled cases with title, summary, difficulty,
minutes, notes and service kinds; it never returns hosts, paths, gates or canon.
`CaseFileResponse.openGates` gains `kind`, `prompt`, `host`, `reportId` and per-tier
hint costs so the case file can show the right control per gate, plus `solvedGates`
(id and title) so solved gates are named, not shown as ids. Forge commit details gain
`signedBy` (the signer's display identity). New view models:
`mail-directory` (mail host root) and `forum-post-history`. Gates gain an optional
`prompt` (≤ 280 chars, must not contain an answer); `world.yaml` gains optional
`difficulty`, `minutes`, `notes`.

### D31 — Second public case
"The Last Release" (`worlds/last-release`, CC BY 4.0) is added as the public
showcase: all five services, all four gate kinds, a forged-header false statement,
a forum edit history, a timed reveal and a completion file. It replaces nothing; the
tutorial stays the entry point. Both compile in CI, the Dockerfile and test fixtures.

### D32 — Case-room framing over the neon layer
Owner feedback on the first redesign: it read as a website, not a crime scene study. The
case-room layer (`apps/web/src/caseroom.css`, `packages/ui/src/caseroom.tsx`) reframes the
same components as an investigation: an evidence-room wall under one lamp, scene tape
under the menu bar, windows as evidence folders with a tag ("SCENE", "FIELD TERMINAL",
"CASE BOARD") and a chain-of-custody line, the case file as a paper dossier with a case
number, stamps, index-card questions and an evidence locker, numbered exhibits (derived
from collection order, never stored), "Bag as evidence" in place of "Collect", a cork case
board with pins and red string, a "FILED" stamp and overlay when a report group is
accepted, and a sealed case folder on the landing page. Accessible names stay unchanged
("Collect evidence: …", "Open the case", "Case file"), so keyboard play and the e2e suite
keep working. The board now renders its nodes on first paint (and on the server for the
static preview) instead of after an effect.

### D33 — Less text, more motion, and a newcomer guide
Owner feedback: too much on-screen text, too little motion, and no guide for newcomers.
Before this pass the only onboarding was the tutorial case itself, gate prompts, paid hints
and a static text "Field manual" in Help. Added: a five-card animated **briefing** on first
run (open the case, walk the scene, bag evidence, pin and connect, file the report),
skippable with Esc and replayable from the menu bar and the Field manual
(`apps/web/src/shell/Briefing.tsx`, localStorage `iz.briefing.v1`); **field notes**, one
short tip the first time each mechanic shows up (`FieldNotes.tsx`, `iz.fieldnotes.v1`).
Text cuts: icon-only dock with a name tag on hover, icon chips for how a question closes,
"hint 1 · −10" buttons, short empty states, a four-icon loop on the landing page.
Motion (CSS only, off under Calm mode and reduced motion): lamp flicker and drifting dust,
folders sliding in, stamps and exhibit tags landing, the bag shaking when you bag evidence,
pins dropping and red string drawing itself on the board, the seal tearing when a case
opens, a stamp slam on findings. Accessible names are unchanged; the e2e suite now skips
the briefing after the recovery-code modal.
