import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { CatalogEntry } from "@iz/schema";
import { Button, CalmToggle, FxLayers, GlitchText, SceneTape, Stamp, useFxLive, useSessionStore } from "@iz/ui";

/**
 * Landing page (§11.3, 2026-12 redesign): a boot console that "finds" a dead
 * network, one primary button that opens the tutorial as a guest (no signup
 * wall), the public case catalogue, a resume path for returning players and
 * the three ways in (play, build, benchmark).
 *
 * The catalogue comes from the public GET /api/catalog (titles, summaries,
 * service kinds; no hosts or canon). If it cannot load, the primary button
 * still opens the tutorial by its stable world id.
 */
const TUTORIAL_WORLD_ID = "tutorial";
const REPO_URL = "https://github.com/labib-morol/internet-zero";

type BootLine = { text: string; tone?: "warn" | "bad" | "hi" };

const BOOT: BootLine[] = [
  { text: "DISPATCH 03:14  call logged, digital crimes unit", tone: "hi" },
  { text: "[ ok ] report: a dissolved company's servers still answer" },
  { text: "[ ok ] scene secured: forge, mail, archive, terminal" },
  { text: "[ ok ] nothing touched. nothing removed." },
  { text: "[warn] power bill still paid by someone", tone: "warn" },
  { text: "[warn] last login by an account deleted weeks ago", tone: "warn" },
  { text: "[ !! ] another session is reading the scene", tone: "bad" },
  { text: "$ awaiting detective", tone: "hi" },
];

const DIFFICULTY_LABEL: Record<string, string> = { tutorial: "tutorial", easy: "easy", medium: "medium", hard: "hard" };

function useCatalog(): CatalogEntry[] {
  const [worlds, setWorlds] = useState<CatalogEntry[]>([]);
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/catalog", { headers: { accept: "application/json" } })
      .then(async (response) => (response.ok ? ((await response.json()) as { worlds: CatalogEntry[] }) : { worlds: [] }))
      .then((body) => {
        if (!cancelled && Array.isArray(body.worlds)) setWorlds(body.worlds);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return worlds;
}

/** The boot console types itself out in live mode and appears whole in Calm mode. */
function BootConsole(): ReactNode {
  const live = useFxLive();
  const [count, setCount] = useState(live ? 0 : BOOT.length);
  useEffect(() => {
    if (!live) {
      setCount(BOOT.length);
      return;
    }
    if (count >= BOOT.length) return;
    const timer = setTimeout(() => setCount((c) => c + 1), count === 0 ? 350 : 420 + Math.random() * 380);
    return () => clearTimeout(timer);
  }, [count, live]);
  return (
    <pre className="iz-boot" aria-label="Dispatch log">
      {BOOT.slice(0, count).map((line, i) => (
        <div key={i} className={line.tone !== undefined ? `iz-boot__line--${line.tone}` : undefined}>
          {line.text}
          {i === BOOT.length - 1 && <span className="iz-boot__cursor" aria-hidden="true" />}
        </div>
      ))}
      {count < BOOT.length && <span className="iz-boot__cursor" aria-hidden="true" />}
    </pre>
  );
}

export function LandingPage(): ReactNode {
  const status = useSessionStore((s) => s.status);
  const error = useSessionStore((s) => s.error);
  const startGuest = useSessionStore((s) => s.startGuest);
  const resume = useSessionStore((s) => s.resume);
  const catalog = useCatalog();
  const [recoveryCode, setRecoveryCode] = useState("");

  const tutorial = catalog.find((w) => w.worldId === TUTORIAL_WORLD_ID);
  const others = catalog.filter((w) => w.worldId !== TUTORIAL_WORLD_ID);
  const starting = status === "starting";

  const onResume = (event: FormEvent): void => {
    event.preventDefault();
    if (recoveryCode.trim().length > 0) void resume(recoveryCode);
  };

  return (
    <div className="iz-root iz-landing iz-fx-live">
      <header className="iz-landing__top">
        <span className="iz-menubar__brand">
          <GlitchText text="INTRANET ZERO" />
        </span>
        <span className="iz-landing__tagline">digital crimes unit · precinct zero</span>
        <span className="iz-menubar__spacer" />
        <nav aria-label="Site links" className="iz-landing__nav">
          <a href={REPO_URL}>Source</a>
          <a href={`${REPO_URL}/tree/main/docs/world-format`}>Write a world</a>
          <a href={`${REPO_URL}/blob/main/docs/mcp/connect.md`}>MCP for agents</a>
        </nav>
        <CalmToggle />
      </header>

      <SceneTape />
      <main className="iz-landing__main">
        <div className="iz-landing__hero">
          <div>
            <p className="iz-landing__kicker">The internet is the crime scene</p>
            <h1 className="iz-landing__title">
              <GlitchText text="INTRANET" shiver />
              <span className="iz-landing__title-zero">ZERO</span>
            </h1>
            <p className="iz-landing__lede">A dead company's servers are still answering. Work out what happened there.</p>
            <p className="iz-landing__sub">
              Walk the scene they left behind: git repos, inboxes, archives, a forum and live terminals. Bag what
              matters as numbered exhibits, pin them to the case board, connect them with string, and file the
              report that proves it. Every case is a fictional internet, and every answer is somewhere in it.
            </p>
          </div>
          <BootConsole />
        </div>

        <div className="iz-landing__filecard">
          <span className="iz-landing__filetab">CASE No. IZ-0001 · TRAINING FILE</span>
          <div className="iz-landing__filebody">
            <div className="iz-landing__stamps">
              <Stamp>UNSOLVED</Stamp>
              <Stamp tone="black">ASSIGNED: YOU</Stamp>
            </div>
            <p className="iz-landing__formlabel">Incident report</p>
            <h2 className="iz-landing__case-title">{tutorial?.title ?? "Lost and Found"}</h2>
            <p className="iz-landing__worldnote">
              {tutorial?.summary ?? "An intern lost the office printer password. Find it."} A short first case
              that teaches every tool in the kit.
            </p>
            <dl className="iz-landing__facts">
              <dt>Scene</dt>
              <dd>{tutorial !== undefined ? tutorial.services.join(" · ") : "forge · mail · terminal · forum"}</dd>
              <dt>Detectives</dt>
              <dd>solo, or a squad of up to six on one shared case file</dd>
              <dt>Agents</dt>
              <dd>the same case can be worked over MCP</dd>
            </dl>
            <div className="iz-landing__seal">
              <span className="iz-landing__seal-strip" aria-hidden="true">EVIDENCE · SEALED · DO NOT OPEN WITHOUT AUTHORITY · EVIDENCE · SEALED</span>
              <div className="iz-landing__cta-row">
                <Button variant="primary" className="iz-landing__cta" onClick={() => void startGuest(TUTORIAL_WORLD_ID)} disabled={starting}>
                  {starting ? "Breaking the seal…" : "Open the case"}
                </Button>
                <span className="iz-landing__note">Breaks the seal as a guest. No account: a recovery code is your only key.</span>
              </div>
            </div>
            {error !== undefined && (
              <p role="alert" style={{ color: "var(--iz-bad)", fontSize: 13, marginBottom: 0 }}>
                {error}
              </p>
            )}
            <form onSubmit={onResume} className="iz-landing__resume">
              <label htmlFor="iz-resume-code">Returning? Resume with a recovery code:</label>
              <input
                id="iz-resume-code"
                className="iz-input"
                style={{ width: 230, fontFamily: "var(--iz-font-mono)" }}
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="16-character code"
                autoComplete="off"
                spellCheck={false}
              />
              <Button type="submit" disabled={starting || recoveryCode.trim().length < 8}>
                Resume
              </Button>
            </form>
          </div>
        </div>

        {others.length > 0 && (
          <section aria-labelledby="iz-cases-heading" className="iz-landing__cases">
            <h2 id="iz-cases-heading" className="iz-landing__cases-title">
              Open cases on the board
            </h2>
            <div className="iz-landing__case-grid">
              {others.map((world) => (
                <article key={world.worldId} className="iz-casecard">
                  <span className="iz-casecard__pin" aria-hidden="true" />
                  <Stamp>UNSOLVED</Stamp>
                  <div className="iz-casecard__meta">
                    {world.difficulty !== undefined && <span className={`iz-casecard__diff iz-casecard__diff--${world.difficulty}`}>{DIFFICULTY_LABEL[world.difficulty]}</span>}
                    {world.minutes !== undefined && <span>~{world.minutes} min</span>}
                    <span>{world.services.join(" · ")}</span>
                  </div>
                  <h3 className="iz-casecard__title">{world.title}</h3>
                  <p className="iz-casecard__summary">{world.summary}</p>
                  {world.notes !== undefined && <p className="iz-casecard__notes">{world.notes}</p>}
                  <Button onClick={() => void startGuest(world.worldId)} disabled={starting} aria-label={`Open case: ${world.title}`}>
                    Open case
                  </Button>
                </article>
              ))}
            </div>
          </section>
        )}

        <div className="iz-landing__sections">
          <section className="iz-landing__section">
            <span className="iz-landing__section-num">01</span>
            <h2>Work it as a squad</h2>
            <p>
              Up to six detectives share one live case file. Mint an invite code from the Team panel and everyone
              sees the same exhibits, the same board and the same string.
            </p>
          </section>
          <section className="iz-landing__section">
            <span className="iz-landing__section-num">02</span>
            <h2>Stage your own scene</h2>
            <p>
              Cases are YAML and Markdown, compiled and checked by the engine so every clue is reachable and no
              answer leaks. Fork it and build your own dead company. <a href={`${REPO_URL}/tree/main/docs/world-format`}>World format →</a>
            </p>
          </section>
          <section className="iz-landing__section">
            <span className="iz-landing__section-num">03</span>
            <h2>For agent researchers</h2>
            <p>
              Agents play over MCP with exactly a player's permissions, graded against canon by replay. A benchmark
              you can actually score. <a href={`${REPO_URL}/blob/main/docs/mcp/connect.md`}>MCP docs →</a>
            </p>
          </section>
        </div>
      </main>

      <footer className="iz-landing__foot">
        <span>Engine Apache-2.0 · sample worlds CC BY 4.0</span>
        <a href={REPO_URL}>Source</a>
        <a href={`${REPO_URL}/tree/main/docs`}>Documentation</a>
        <span>Everything here is fiction. No real systems are touched.</span>
      </footer>
      <FxLayers />
    </div>
  );
}
