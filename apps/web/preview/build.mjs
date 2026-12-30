// Static preview of the redesigned UI. Needs: `pnpm build` (client CSS +
// fonts in dist/assets) and a server on IZ_PREVIEW_ORIGIN (default
// http://localhost:8080) with the public worlds loaded. Writes preview-dist/site.
/* global process, fetch */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const origin = process.env.IZ_PREVIEW_ORIGIN ?? "http://localhost:8080";
const out = resolve("preview-dist/site");
execFileSync("pnpm", ["exec", "vite", "build", "--config", "preview/vite.config.mjs"], { stdio: "inherit" });
const ssr = await import(pathToFileURL(resolve("preview-dist/ssr/render.js")).href);

rmSync(out, { recursive: true, force: true });
mkdirSync(resolve(out, "assets"), { recursive: true });
let cssFile = "";
for (const file of readdirSync("dist/assets")) {
  if (file.endsWith(".js")) continue;
  cpSync(resolve("dist/assets", file), resolve(out, "assets", file));
  if (file.endsWith(".css")) {
    cssFile = file;
    // The app is served from "/", the preview from wherever it is opened: make font URLs relative.
    const css = readFileSync(resolve(out, "assets", file), "utf8").replaceAll("url(/assets/", "url(./");
    writeFileSync(resolve(out, "assets", file), css);
  }
}

const json = async (path, init) => {
  const res = await fetch(origin + path, init);
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
};
const session = await json("/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ worldId: "last-release" }) });
const auth = { authorization: `Bearer ${session.sessionToken}`, "content-type": "application/json" };
const act = (action) => json("/api/actions", { method: "POST", headers: auth, body: JSON.stringify({ action }) });
const view = (host, path) => json(`/api/view?host=${encodeURIComponent(host)}&path=${encodeURIComponent(path)}`, { headers: auth });

const POISON = "159315a072f4a2109c38ffce02cedf8b39dd7fc9";
await act({ type: "open", url: "forge.corvid.crv/corvid/quill" });
await act({ type: "collect", artifactId: `a.${POISON}` });
await act({ type: "requestHint", gateId: "g.keyholder", tier: 1 });
await act({ type: "submitAnswer", gateId: "g.keyholder", answer: "Juno Park" });
await act({ type: "submitAnswer", gateId: "g.keyholder", answer: "Dev Malhotra" });
await act({ type: "collect", artifactId: "a.m-confession" });
await act({ type: "submitAnswer", gateId: "g.ci-pass", answer: "magpie2041" });
const commands = ["whoami", "cat /etc/motd", "grep 2041 /var/log/ci/builds.log", "grep 10.0.4.17 /etc/ci/hosts", "tail -n 2 /var/log/ci/auth.log"];
const termLines = [{ kind: "sys", text: "connected to ci.corvid.crv as ci" }];
for (const line of commands) {
  const r = await act({ type: "terminal", host: "ci.corvid.crv", cwd: "/home/ci", line });
  termLines.push({ kind: "cmd", text: line });
  if (r.result?.output) termLines.push({ kind: "out", text: r.result.output });
}
// Pin the alibi on the board: bag the repair receipt and the custody note,
// write a claim and string them together.
const receipt = await act({ type: "collect", artifactId: "a.m-fixpoint-1" });
const poisonEv = Object.values((await json("/api/state", { headers: auth })).state.evidence).find((e) => e.artifactId === `a.${POISON}`);
await act({ type: "collect", artifactId: "a.quill.issue.88" });
await act({ type: "collect", artifactId: "a.ci.corvid.crv.var-log-ci-builds.log" });
const claim = await act({ type: "claim", text: "Juno's laptop was in a locked repair cage when the poisoned commit was signed." });
if (receipt.result?.evidenceId && poisonEv) {
  await act({ type: "link", from: receipt.result.evidenceId, to: poisonEv.id, relation: "contradicts", confidence: 3 });
  if (claim.result?.claimId) await act({ type: "link", from: receipt.result.evidenceId, to: claim.result.claimId, relation: "supports", confidence: 3 });
}
const state = (await json("/api/state", { headers: auth })).state;
const caseFile = await json("/api/case", { headers: auth });
const worldsBody = await json("/api/worlds", { headers: auth });
const world = (Array.isArray(worldsBody) ? worldsBody : worldsBody.worlds).find((w) => w.worldId === "last-release");

const pane = async (title, host, path, service, geometry) => {
  const v = await view(host, path);
  return { title, address: `${host}/${path}`, service, view: v.view, collectibles: v.collectibles ?? [], geometry };
};

const page = (title, body) => `<!doctype html>
<html lang="en" data-fx="live">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>INTRANET ZERO preview: ${title}</title>
<meta name="claude:search" content="Static preview of the INTRANET ZERO game interface after its dark hacker redesign. Five scenes from the case The Last Release: landing page, a git forge commit, a mailbox, a forum edit history and a build-node terminal, each with the case file panel. Neon-on-black desktop with scanlines, colour drift and glitch type.">
<link rel="stylesheet" href="assets/${cssFile}">
<style>
  html, body, #root { height: 100%; margin: 0; }
  .iz-preview-nav { position: fixed; left: 50%; bottom: 76px; transform: translateX(-50%); z-index: 9999; display: flex; gap: 8px;
    padding: 6px 10px; border-radius: 999px; background: rgba(5, 6, 12, .82); border: 1px solid rgba(255,255,255,.14); font: 12px var(--iz-font-mono, monospace); }
  .iz-preview-nav a { color: #9ff; text-decoration: none; padding: 2px 8px; border-radius: 999px; }
  .iz-preview-nav a[aria-current] { background: rgba(0,255,224,.16); color: #fff; }
</style>
</head>
<body><div id="root">${body}</div>${nav(title)}${title === "Briefing" ? BRIEF_SCRIPT : ""}</body>
</html>
`;
// The static briefing pages are one file per step; this wires Next / Back / Skip between them.
const BRIEF_SCRIPT = `<script>{const f=["briefing.html","briefing-2.html","briefing-3.html","briefing-4.html","briefing-5.html"];const here=f.indexOf(location.pathname.split("/").pop());for(const b of document.querySelectorAll(".iz-brief button")){b.addEventListener("click",()=>{const t=b.textContent.trim();location.href=t==="Next"?f[here+1]:t==="Back"?f[here-1]:"forge.html";});}}</script>`;
const SCENES = [
  ["index.html", "Landing"],
  ["forge.html", "Forge: the poisoned commit"],
  ["mail.html", "Mail: the forged confession"],
  ["forum.html", "Forum: the rewritten statement"],
  ["terminal.html", "Build node"],
  ["board.html", "Case board"],
  ["briefing.html", "Briefing"],
];
function nav(current) {
  return `<nav class="iz-preview-nav" aria-label="Preview scenes">${SCENES.map(([href, label]) => `<a href="${href}"${label === current ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav>`;
}

const desktop = (panes, extra = {}) =>
  ssr.renderDesktop({ worldTitle: "The Last Release", startedAt: state.startedAt, state, world, caseFile, panes, focus: panes.length - 1, ...extra });

writeFileSync(resolve(out, "index.html"), page("Landing", ssr.renderLanding()));
writeFileSync(resolve(out, "forge.html"), page("Forge: the poisoned commit", desktop([
  await pane("Browser: corvid/quill", "forge.corvid.crv", "corvid/quill/issues/91", "forge", { x: 24, y: 20, w: 620, h: 520 }),
  await pane("Browser: telemetry commit", "forge.corvid.crv", `corvid/quill/commit/${POISON}`, "forge", { x: 150, y: 70, w: 820, h: 640 }),
])));
writeFileSync(resolve(out, "mail.html"), page("Mail: the forged confession", desktop([
  await pane("Browser: DEADLETTER", "mail.corvid.crv", "", "mail", { x: 24, y: 20, w: 560, h: 480 }),
  await pane("Browser: I'm sorry", "mail.corvid.crv", "mb.juno/sent/a.m-confession", "mail", { x: 170, y: 80, w: 780, h: 600 }),
])));
writeFileSync(resolve(out, "forum.html"), page("Forum: the rewritten statement", desktop([
  await pane("Browser: GHOSTBOARD", "talk.corvid.crv", "b.announcements/th.incident", "forum", { x: 24, y: 20, w: 700, h: 620 }),
  await pane("Browser: edit history", "talk.corvid.crv", "b.announcements/th.incident/a.tb-incident/history", "forum", { x: 300, y: 120, w: 660, h: 540 }),
])));
writeFileSync(resolve(out, "terminal.html"), page("Build node", desktop([
  await pane("Browser: release runbook", "vault.corvid.crv", "documents/a.doc-runbook", "archive", { x: 24, y: 20, w: 640, h: 560 }),
], { terminal: { host: "ci.corvid.crv", lines: termLines, geometry: { x: 180, y: 110, w: 820, h: 520 } }, focus: 1 })));
writeFileSync(resolve(out, "board.html"), page("Case board", desktop([
  await pane("Browser: Repair ticket", "mail.corvid.crv", "mb.juno/inbox/a.m-fixpoint-1", "mail", { x: 24, y: 20, w: 560, h: 520 }),
], {
  board: { geometry: { x: 140, y: 60, w: 900, h: 600 } },
  focus: 1,
  notes: [
    { key: "exhibit", title: "Exhibit logged", text: "Pin it on the Board (Alt+4).", icon: "bag" },
    { key: "string", title: "String attached", text: "Linked exhibits can close a question.", icon: "string" },
  ],
})));
for (const [i, name] of ["briefing.html", "briefing-2.html", "briefing-3.html", "briefing-4.html", "briefing-5.html"].entries()) {
  writeFileSync(resolve(out, name), page("Briefing", desktop([
    await pane("Browser: corvid/quill", "forge.corvid.crv", "corvid/quill", "forge", { x: 24, y: 20, w: 760, h: 600 }),
  ], { briefingStep: i, focus: 0 })));
}
process.stdout.write(`preview written to ${out}\n`);
