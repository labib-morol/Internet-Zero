import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { CatalogEntry } from "@iz/schema";
import { Button, CalmToggle, FxLayers, GlitchText, useFxLive, useSessionStore } from "@iz/ui";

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
  { text: "$ iz-link --probe 0.0.0.0/dead", tone: "hi" },
  { text: "[ ok ] routing through 3 decommissioned relays" },
  { text: "[ ok ] found hosts that should not answer" },
  { text: "[ ok ] forge, mail, archive, terminal: still serving" },
  { text: "[warn] company dissolved. power bill still paid.", tone: "warn" },
  { text: "[warn] last login 03:14 by a deleted account", tone: "warn" },
  { text: "[ !! ] another session is reading this network", tone: "bad" },
  { text: "$ awaiting investigator", tone: "hi" },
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
    <pre className="iz-boot" aria-label="Connection log">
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
        <span className="iz-landing__tagline">the internet is your crime scene</span>
        <span className="iz-menubar__spacer" />
        <nav aria-label="Site links" className="iz-landing__nav">
          <a href={REPO_URL}>Source</a>
          <a href={`${REPO_URL}/tree/main/docs/world-format`}>Write a world</a>
          <a href={`${REPO_URL}/blob/main/docs/mcp/connect.md`}>MCP for agents</a>
        </nav>
        <CalmToggle />
      </header>

      <main className="iz-landing__main">
        <div className="iz-landing__hero">
          <div>
            <p className="iz-landing__kicker">Case 0 · signal detected</p>
            <h1 className="iz-landing__title">
              <GlitchText text="INTRANET" shiver />
              <span className="iz-landing__title-zero">ZERO</span>
            </h1>
            <p className="iz-landing__lede">A dead company's servers just woke up. Find out why.</p>
            <p className="iz-landing__sub">
              Browse what they left behind: git repos, inboxes, archives, a forum and live terminals. Collect
              evidence, link it into claims, and file the report that proves what happened. Every case is a
              fictional internet; every answer is hidden in it.
            </p>
          </div>
          <BootConsole />
        </div>

        <div className="iz-landing__filecard">
          <span className="iz-landing__filetab">OPEN CASE</span>
          <div className="iz-landing__filebody">
            <h2 className="iz-landing__case-title">{tutorial?.title ?? "Lost and Found"}</h2>
            <p className="iz-landing__worldnote">
              {tutorial?.summary ?? "An intern lost the office printer password. Find it."} Start here: a short first case
              that teaches every tool.
            </p>
            <dl className="iz-landing__facts">
              <dt>Mode</dt>
              <dd>solo, or a team of up to six on one shared case</dd>
              <dt>Services</dt>
              <dd>{tutorial !== undefined ? tutorial.services.join(" · ") : "forge · mail · terminal · forum"}</dd>
              <dt>Agents</dt>
              <dd>the same case is playable over MCP</dd>
            </dl>
            <div className="iz-landing__cta-row">
              <Button variant="primary" className="iz-landing__cta" onClick={() => void startGuest(TUTORIAL_WORLD_ID)} disabled={starting}>
                {starting ? "Opening…" : "Open the case"}
              </Button>
              <span className="iz-landing__note">Runs as a guest. No account: a recovery code is your only key.</span>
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
              Open cases
            </h2>
            <div className="iz-landing__case-grid">
              {others.map((world) => (
                <article key={world.worldId} className="iz-casecard">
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
            <h2>Play with friends</h2>
            <p>
              Up to six investigators share one live case stream. Mint an invite code from the Teams panel and
              everyone sees the same evidence board.
            </p>
          </section>
          <section className="iz-landing__section">
            <span className="iz-landing__section-num">02</span>
            <h2>Build your own world</h2>
            <p>
              Worlds are YAML and Markdown, compiled and checked by the engine. Fork it and make your own dead
              company. <a href={`${REPO_URL}/tree/main/docs/world-format`}>World format →</a>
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
