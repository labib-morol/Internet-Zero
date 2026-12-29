# Threat model (master prompt §16)

Last reviewed: 2026-12-29 (review and redesign pass; earlier audit 2026-11-03). Auditor: intranet-zero-dev (agent run). Evidence pointers
reference tests that exist in the repo at commit `1067d03` or later — verify with
`pnpm test` before citing externally.

## Requirement table

| # | Requirement | Control | Evidence |
| --- | --- | --- | --- |
| 1 | No host command execution from game input | ESLint + import-scan ban `child_process`/`vm`/`eval`/`Function` in runtime, services, terminal, mcp; terminal is a pure reducer over world files | `test/security-import-scan.spec.ts`, `packages/terminal/test/security.test.ts`, `packages/terminal/test/terminal.test.ts` |
| 2 | Locked artifacts never leave the server | Visibility filter before every view/search/MCP projection; gated terminal files hidden until connectGate solved | `test/leak-suite.spec.ts`, `apps/server/test/terminal-visibility.test.ts`, `apps/server/test/visibility-m1.test.ts`, `apps/server/test/mcp-permissions.test.ts` |
| 3 | Canon never leaves the server | Bundle `canon` section is server-only; answer hashes replace plaintext at compile; response-shape assertions | `test/leak-suite.spec.ts`, `apps/server/test/security.test.ts`, `apps/server/test/mcp-permissions.test.ts` |
| 4 | No cross-team/user leakage | Team-scoped repositories; WS team rooms; isolation tests; other users' private claims filtered from `/api/state`; private claims rejected on the shared stream | `apps/server/test/isolation.test.ts`, `apps/server/test/notes-m1.test.ts`, `apps/server/test/terminal-visibility.test.ts` |
| 5 | XSS | Markdown allowlist compiled to safe AST at build; renderer escapes; compiler rejects HTML/event handlers/`javascript:` | `packages/services/test/markdown.test.ts`, `packages/ui/test/safe-ast.test.tsx`, compiler check 11 |
| 6 | SSRF | No network modules in game-logic packages (row 1); in-game URLs resolved only by the router; page-side code never touches `window.location` | `test/security-import-scan.spec.ts`, `apps/web/test/browser.test.tsx` |
| 7 | Path traversal | Asset ids are sha256 with strict regex; `../`/encoded/absolute paths rejected; overlay redirections relative-only | `apps/server/test/assets-m1.test.ts`, `packages/runtime/test/integrity.test.ts`, `packages/terminal/test/terminal.test.ts` |
| 8 | SQL injection | Drizzle query builder only; no raw SQL outside migrations | `apps/server/src/db/**`, review |
| 9 | Malicious world bundles | Loader verifies integrity hash, dangling references, connectGate/completion markers, asset size/type, AST size, gate cycles; compiler checks 1–12 | `apps/server/test/bundle-integrity.test.ts`, `apps/server/test/bundle-references.test.ts`, `packages/compiler/test/invalid-worlds.test.ts` |
| 10 | Prompt injection against agents | Fiction warning in every tool description; agent tokens are player-rights only | `apps/server/test/mcp-m2.test.ts`, `packages/mcp/src/tools.ts` |
| 11 | Brute force | 10 attempts / rolling 10 min per team per gate; `retryAfter` is the honest time until the oldest attempt leaves the window; throttled submissions are not counted as attempts; rejections are events (survive restart) | `packages/runtime/test/runtime.test.ts`, `apps/server/test/security.test.ts` |
| 12 | Denial of service | MCP: every `tools/call` inside a JSON-RPC batch counts against the token budget (60/min), batches over 20 calls get 413; 256 KB REST body, 64 KB WS message, 120 req/min per IP, 64 KB terminal output, 1 KB command, 20 actions/s WS | `apps/server/test/security.test.ts`, `apps/server/test/ws.test.ts` |
| 13 | Secrets | `.env` git-ignored + CI guard; gitleaks in CI; tokens hashed; logs redact auth headers | `.github/workflows/ci.yml`, `apps/server/src/game.ts` logging |
| 14 | Headers | Strict CSP (no inline scripts), HSTS for https origins, nosniff, no-referrer, frame-ancestors none | `apps/server/test/security.test.ts`, `apps/server/src/security.ts` |

## In-game terminal specifics

- grep patterns are bounded (no repetition/groups/alternation → no ReDoS);
- overlay writes are relative-only, ≤ 64 KB/file, ≤ 100 files;
- overlay reads never emit `TerminalRead` (world-file gates cannot be satisfied by
  player-written files);
- redirects (`>`) resolve against the cwd and refuse to overwrite a world file;
- pipes chain only the bounded filters (grep, head, tail, sort, uniq, wc, cut);
- `verify` needs a unique commit prefix of 7+ hex characters;
- fixed-redaction text never reaches any client projection, and since December
  2026 it never reaches the compiled bundle either (only block characters do).

## Acceptance runs

- Accessibility: `test/e2e/tutorial.spec.ts` runs axe (WCAG 2.0/2.1/2.2 A+AA) on
  landing, desktop, case file and compact mode — zero serious/critical findings.
- Keyboard-only: same spec completes the tutorial without pointer events.
- Mobile: 390×844 compact shell with app switcher.

## Known gaps (honest)

- Render deployment is prepared (`infra/render.yaml`) but not live; it needs an
  account, a `SESSION_SECRET` and GitHub OAuth credentials.
- Invite codes do not expire on a timer. The owner revokes one by minting a new
  code, and teams are capped in size.
- WebSocket action limits are per connection (20/s). A user who opens many sockets
  gets many budgets, and an open socket is not re-checked when its session expires;
  both are capped by the per-IP connect limit only.
- The real-browser Playwright and axe suite was not re-run after the December 2026
  redesign (no browser in that environment). The redesign keeps a Calm mode that
  disables motion, and colour contrast was kept at AA by design, but that is not a
  substitute for the axe run.
- The CSP allows `style-src 'unsafe-inline'` (needed for window geometry); no inline
  scripts are permitted.
- `pnpm audit --prod` reports 2 moderate advisories in dev-transitive `minimatch`/
  `glob` (no fix adopted yet; not in the production runtime path).
