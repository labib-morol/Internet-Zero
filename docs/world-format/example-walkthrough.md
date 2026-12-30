# Contributing a world — example walkthrough

This directory holds the generated JSON Schema reference (see `README.md`).
Two worlds are the canonical examples. `worlds/tutorial/` is the small one:
forge, mail, forum and terminal, three gates, one report. `worlds/last-release/`
exercises everything: all five services (forge, forum, archive, mail,
terminal), all four gate kinds (answer, report, evidenceSet with a
`contradicts` link, terminal), a two-group report, a false statement backed by
a forged mail header, a forum post with edit history, a timed `at` reveal, a
post-gate mail, removable and fixed redactions, and a completion file.

Give each gate a `prompt`: it is the one-line objective the case file shows
(it must not contain the answer; the compiler checks). `difficulty`, `minutes`
and `notes` in `world.yaml` feed the public case list.

Quick compile against your changes:

```bash
pnpm --filter @iz/compiler build
node packages/compiler/dist/cli.js build worlds/my-first-case \
  --salt 0123456789abcdef0123456789abcdef --report dist/report.json
```

Zero errors means the bundle is playable: point the server's `WORLDS_DIR` at
the output folder and start a case.
