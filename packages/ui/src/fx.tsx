import { create } from "zustand";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Atmosphere (2026-12 redesign): the glitch, scanlines, film noise, hue drift
 * and whispers that make the desktop feel like a network that is not quite
 * dead. Everything here is decoration and can be switched off:
 *
 * - Calm mode (a menu-bar toggle, remembered in localStorage) turns every
 *   effect off and freezes the accent hue.
 * - prefers-reduced-motion starts the player in Calm mode and the CSS also
 *   drops the moving layers on its own.
 *
 * The state is mirrored onto <html data-fx="calm|live"> so plain CSS can
 * react without every component subscribing.
 */

const FX_KEY = "iz.fx";

type FxMode = "live" | "calm";

interface FxState {
  mode: FxMode;
  setMode: (mode: FxMode) => void;
  toggle: () => void;
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function initialMode(): FxMode {
  try {
    const stored = typeof localStorage !== "undefined" ? localStorage.getItem(FX_KEY) : null;
    if (stored === "live" || stored === "calm") return stored;
  } catch {
    /* storage blocked: fall through */
  }
  return prefersReducedMotion() ? "calm" : "live";
}

function applyMode(mode: FxMode): void {
  if (typeof document !== "undefined") document.documentElement.dataset.fx = mode;
}

export const useFxStore = create<FxState>((set, get) => ({
  mode: initialMode(),
  setMode: (mode) => {
    try {
      localStorage.setItem(FX_KEY, mode);
    } catch {
      /* not persisted, still applied */
    }
    applyMode(mode);
    set({ mode });
  },
  toggle: () => get().setMode(get().mode === "calm" ? "live" : "calm"),
}));

applyMode(useFxStore.getState().mode);

/** True when decorative motion should run (live mode and no OS reduced-motion). */
export function useFxLive(): boolean {
  const mode = useFxStore((s) => s.mode);
  return mode === "live" && !prefersReducedMotion();
}

/** Screen-wide decorative layers. Purely visual: hidden from assistive tech. */
export function FxLayers(): ReactNode {
  return (
    <>
      <div className="iz-fx-layer iz-fx-vignette" aria-hidden="true" />
      <div className="iz-fx-layer iz-fx-scanlines" aria-hidden="true" />
      <div className="iz-fx-layer iz-fx-noise" aria-hidden="true" />
      <div className="iz-fx-layer iz-fx-roll" aria-hidden="true" />
    </>
  );
}

/** Text with RGB-split ghosts that tear for a moment every few seconds. */
export function GlitchText({ text, className, shiver = false }: { text: string; className?: string; shiver?: boolean }): ReactNode {
  return (
    <span className={["iz-glitch", shiver ? "iz-glitch--shiver" : "", className ?? ""].filter(Boolean).join(" ")} data-text={text}>
      {text}
    </span>
  );
}

/** The small red eye in the menu bar. Someone is always reading along. */
export function Watcher({ label = "Someone else is on this network" }: { label?: string }): ReactNode {
  return (
    <span className="iz-watcher" role="img" aria-label={label} title={label}>
      <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <g className="iz-watcher__lid">
          <path d="M1 7c2.4-3.6 5.4-5.4 9-5.4S16.6 3.4 19 7c-2.4 3.6-5.4 5.4-9 5.4S3.4 10.6 1 7Z" />
          <circle cx="10" cy="7" r="2.6" fill="currentColor" />
        </g>
      </svg>
    </span>
  );
}

/** Menu-bar switch between the full atmosphere and Calm mode. */
export function CalmToggle(): ReactNode {
  const mode = useFxStore((s) => s.mode);
  const toggle = useFxStore((s) => s.toggle);
  return (
    <button
      type="button"
      className="iz-btn iz-btn--quiet"
      aria-pressed={mode === "calm"}
      title="Calm mode turns off glitches, scanlines, flicker and whispers"
      onClick={toggle}
    >
      Calm mode
    </button>
  );
}

export const DEFAULT_WHISPERS = [
  "who is reading this",
  "they never shut the servers down",
  "the logs remember what you did",
  "you are not the first investigator",
  "do not trust the timestamps",
  "someone deleted their account at 03:14",
  "it is still running",
  "we can see your cursor",
];

/**
 * Faint lines of text that surface somewhere on the desktop, linger and sink.
 * One at a time, every 35 to 75 seconds, only in live mode and only while the
 * tab is visible. Positions avoid the outer edges so they stay subtle.
 */
export function Whispers({ lines = DEFAULT_WHISPERS }: { lines?: readonly string[] }): ReactNode {
  const live = useFxLive();
  const [current, setCurrent] = useState<{ text: string; x: number; y: number; key: number } | undefined>(undefined);
  const counter = useRef(0);

  useEffect(() => {
    if (!live || lines.length === 0) {
      setCurrent(undefined);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay: number): void => {
      timer = setTimeout(() => {
        if (typeof document === "undefined" || document.visibilityState === "visible") {
          counter.current += 1;
          setCurrent({
            text: lines[Math.floor(Math.random() * lines.length)]!,
            x: 8 + Math.random() * 64,
            y: 12 + Math.random() * 62,
            key: counter.current,
          });
        }
        schedule(35_000 + Math.random() * 40_000);
      }, delay);
    };
    schedule(12_000 + Math.random() * 10_000);
    return () => clearTimeout(timer);
  }, [live, lines]);

  if (!live || current === undefined) return null;
  return (
    <span
      key={current.key}
      className="iz-whisper"
      aria-hidden="true"
      style={{ left: `${current.x}%`, top: `${current.y}%` }}
      onAnimationEnd={() => setCurrent(undefined)}
    >
      {current.text}
    </span>
  );
}

export interface BreachEvent {
  key: number;
  kind: "granted" | "denied";
  title: string;
  sub?: string;
}

interface BreachState {
  event: BreachEvent | undefined;
  fire: (kind: BreachEvent["kind"], title: string, sub?: string) => void;
}

let breachKey = 0;

/** Anything in the app can fire the breach overlay (gate solved, guess refused). */
export const useBreachStore = create<BreachState>((set) => ({
  event: undefined,
  fire: (kind, title, sub) => {
    breachKey += 1;
    set({ event: { key: breachKey, kind, title, ...(sub !== undefined ? { sub } : {}) } });
  },
}));

export function fireBreach(kind: BreachEvent["kind"], title: string, sub?: string): void {
  useBreachStore.getState().fire(kind, title, sub);
}

/**
 * A single full-screen fade when a gate opens ("ACCESS GRANTED") or a guess is
 * refused. Decorative: the same news reaches screen readers via announce().
 */
export function Breach(): ReactNode {
  const live = useFxLive();
  const event = useBreachStore((s) => s.event);
  const [shown, setShown] = useState<BreachEvent | undefined>(undefined);
  useEffect(() => {
    if (event === undefined || !live) return;
    setShown(event);
    const timer = setTimeout(() => setShown(undefined), event.kind === "denied" ? 1400 : 2500);
    return () => clearTimeout(timer);
  }, [event, live]);
  if (shown === undefined) return null;
  return (
    <div key={shown.key} className={`iz-breach${shown.kind === "denied" ? " iz-breach--denied" : ""}`} aria-hidden="true">
      <div className="iz-breach__panel">
        <div className="iz-breach__kicker">{shown.kind === "granted" ? "CASE FILE UPDATED" : "DOES NOT HOLD UP"}</div>
        <div className="iz-breach__title">{shown.title}</div>
        {shown.sub !== undefined && <div className="iz-breach__sub">{shown.sub}</div>}
      </div>
    </div>
  );
}
