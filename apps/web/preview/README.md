# Static UI preview

Renders the real React components (landing page, desktop, windows, case file)
to static HTML using live view models from a running server, then copies the
built CSS and fonts beside them. It exists so the visual design can be reviewed
where no browser driver is available. It ships nothing to players.

```bash
pnpm build && pnpm run worlds:build
WORLDS_DIR=$PWD/dist/worlds ... node apps/server/dist/index.js   # see README
pnpm --filter @iz/web preview:static                              # -> apps/web/preview-dist/site
```

The pages have no JavaScript: CSS motion (colour drift, scanlines, glitch type)
runs, but nothing is clickable. Five scenes from "The Last Release": landing,
forge, mail, forum, build node.
