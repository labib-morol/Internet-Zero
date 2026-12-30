import { useEffect, useRef, type ReactNode } from "react";
import { create } from "zustand";

/**
 * First-run briefing (2026-12): five animated cards over the desk that show a
 * newcomer the loop of the game: open the case, walk the scene, bag evidence,
 * pin and connect it, file the report. It opens once per browser (after the
 * recovery-code modal), can be skipped with Esc, and is replayable from the
 * menu bar and the Field manual. The pictures are inline SVG animated with CSS
 * and hold still in Calm mode.
 */

const SEEN_KEY = "iz.briefing.v1";

function readSeen(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Storage can be unavailable (private mode); the briefing just shows again next time.
  }
}

interface BriefingState {
  open: boolean;
  step: number;
  /** Open on first run only. */
  showIfNew: () => void;
  /** Replay from the start. */
  replay: () => void;
  go: (step: number) => void;
  close: () => void;
}

export const useBriefingStore = create<BriefingState>((set) => ({
  open: false,
  step: 0,
  showIfNew: () => {
    if (!readSeen()) set({ open: true, step: 0 });
  },
  replay: () => set({ open: true, step: 0 }),
  go: (step) => set({ step: Math.max(0, Math.min(STEPS.length - 1, step)) }),
  close: () => {
    writeSeen();
    set({ open: false, step: 0 });
  },
}));

interface Step {
  title: string;
  line: string;
  keys?: string;
  art: ReactNode;
}

/* Each picture is a tiny looping scene. Class names drive the CSS motion. */
const STEPS: Step[] = [
  {
    title: "Open the case",
    line: "A dead company's servers are still answering. Find out why.",
    art: (
      <svg viewBox="0 0 220 140" className="iz-brief__art iz-brief__art--case" aria-hidden="true">
        <rect x="40" y="38" width="140" height="88" rx="3" className="b-folder-back" />
        <path d="M40 38h44l8 -10h28l8 10" className="b-folder-tab" />
        <g className="b-folder-flap">
          <rect x="40" y="46" width="140" height="80" rx="3" className="b-folder-front" />
          <text x="110" y="92" textAnchor="middle" className="b-stamp-text">UNSOLVED</text>
        </g>
        <g className="b-seal">
          <rect x="30" y="80" width="160" height="12" className="b-seal-l" />
        </g>
      </svg>
    ),
  },
  {
    title: "Walk the scene",
    line: "Repos, inboxes, forums, terminals. Read everything.",
    keys: "Alt+1",
    art: (
      <svg viewBox="0 0 220 140" className="iz-brief__art iz-brief__art--scene" aria-hidden="true">
        <rect x="24" y="20" width="172" height="104" rx="4" className="b-window" />
        <rect x="24" y="20" width="172" height="16" rx="4" className="b-window-head" />
        <path d="M40 54h110 M40 68h130 M40 82h90 M40 96h120 M40 110h70" className="b-lines" />
        <rect x="38" y="76" width="96" height="12" className="b-highlight" />
        <g className="b-lens">
          <circle cx="0" cy="0" r="16" className="b-lens-glass" />
          <path d="M11 11l14 14" className="b-lens-handle" />
        </g>
      </svg>
    ),
  },
  {
    title: "Bag the evidence",
    line: "Found something? Bag it. It becomes a numbered exhibit.",
    keys: "C",
    art: (
      <svg viewBox="0 0 220 140" className="iz-brief__art iz-brief__art--bag" aria-hidden="true">
        <g className="b-page">
          <rect x="88" y="6" width="44" height="54" rx="2" className="b-paper" />
          <path d="M96 20h28 M96 30h28 M96 40h18" className="b-lines" />
        </g>
        <path d="M62 62h96l-8 70H70z" className="b-bagbody" />
        <path d="M62 62h96" className="b-bagzip" />
        <g className="b-tag">
          <rect x="132" y="92" width="70" height="22" rx="2" className="b-tag-rect" />
          <text x="167" y="107" textAnchor="middle" className="b-tag-text">EXHIBIT 01</text>
        </g>
      </svg>
    ),
  },
  {
    title: "Pin and connect",
    line: "Pin exhibits on the board. Red string shows what proves what.",
    keys: "Alt+4 · L",
    art: (
      <svg viewBox="0 0 220 140" className="iz-brief__art iz-brief__art--board" aria-hidden="true">
        <rect x="6" y="6" width="208" height="128" rx="4" className="b-cork" />
        <g className="b-card b-card--a">
          <rect x="22" y="28" width="62" height="44" className="b-paper" />
          <circle cx="53" cy="28" r="5" className="b-pin" />
        </g>
        <g className="b-card b-card--b">
          <rect x="136" y="70" width="62" height="44" className="b-note" />
          <circle cx="167" cy="70" r="5" className="b-pin" />
        </g>
        <path d="M53 28 C 100 90, 120 20, 167 70" className="b-string" pathLength="1" />
      </svg>
    ),
  },
  {
    title: "File the report",
    line: "Name who did it. Every right answer gets stamped.",
    art: (
      <svg viewBox="0 0 220 140" className="iz-brief__art iz-brief__art--file" aria-hidden="true">
        <rect x="52" y="14" width="116" height="116" rx="2" className="b-paper" />
        <path d="M66 36h88 M66 52h60 M66 68h88 M66 84h48" className="b-lines" />
        <g className="b-stamp">
          <rect x="92" y="88" width="80" height="28" rx="3" className="b-stamp-rect" transform="rotate(-8 132 102)" />
          <text x="132" y="108" textAnchor="middle" className="b-stamp-big" transform="rotate(-8 132 102)">FILED</text>
        </g>
      </svg>
    ),
  },
];

export const BRIEFING_STEP_COUNT = STEPS.length;

export function Briefing(): ReactNode {
  const open = useBriefingStore((s) => s.open);
  const step = useBriefingStore((s) => s.step);
  const go = useBriefingStore((s) => s.go);
  const close = useBriefingStore((s) => s.close);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) nextRef.current?.focus();
  }, [open, step]);

  if (!open) return null;
  const current = STEPS[step]!;
  const last = step === STEPS.length - 1;

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      if (last) close();
      else go(step + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(step - 1);
    }
  };

  return (
    <div className="iz-brief" role="dialog" aria-modal="true" aria-labelledby="iz-brief-title" aria-describedby="iz-brief-line" onKeyDown={onKeyDown}>
      <div className="iz-brief__card" key={step}>
        <p className="iz-brief__kicker">
          Briefing {step + 1}/{STEPS.length}
        </p>
        <div className="iz-brief__stage">{current.art}</div>
        <h2 id="iz-brief-title" className="iz-brief__title">
          {current.title}
        </h2>
        <p id="iz-brief-line" className="iz-brief__line">
          {current.line}
        </p>
        {current.keys !== undefined && <p className="iz-brief__keys">{current.keys}</p>}
        <div className="iz-brief__dots" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} className={i === step ? "is-on" : undefined} />
          ))}
        </div>
        <div className="iz-brief__row">
          <button type="button" className="iz-btn iz-btn--quiet" onClick={close}>
            Skip briefing
          </button>
          <span style={{ flex: 1 }} />
          {step > 0 && (
            <button type="button" className="iz-btn" onClick={() => go(step - 1)}>
              Back
            </button>
          )}
          <button ref={nextRef} type="button" className="iz-btn iz-btn--primary" onClick={() => (last ? close() : go(step + 1))}>
            {last ? "Start investigating" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Small menu-bar button that replays the briefing. */
export function BriefingButton(): ReactNode {
  const replay = useBriefingStore((s) => s.replay);
  return (
    <button type="button" className="iz-btn iz-btn--quiet iz-iconbtn" aria-label="Replay briefing" title="Briefing" onClick={replay}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.6 M8 11.6v.4" />
      </svg>
    </button>
  );
}
