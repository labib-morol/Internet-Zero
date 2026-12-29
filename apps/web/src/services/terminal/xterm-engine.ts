import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";

/**
 * Thin seam over @xterm/xterm so the React components stay render-testable:
 * tests replace this module (vi.mock) and drive the component against a stub
 * engine. The engine owns NO game logic — only keystrokes and bytes.
 */

export interface TerminalEngine {
  write(text: string): void;
  clear(): void;
  fit(): void;
  focus(): void;
  dispose(): void;
  onData(callback: (data: string) => void): void;
}

/** Phosphor palette (2026-12 redesign). Literal values: xterm cannot read CSS variables. */
const THEME = {
  background: "#020805",
  foreground: "#c8ffe4",
  cursor: "#3dffa2",
  cursorAccent: "#020805",
  selectionBackground: "#1f6b47",
  black: "#020805",
  red: "#ff5470",
  green: "#3dffa2",
  yellow: "#ffb02e",
  blue: "#7aa2ff",
  magenta: "#e07bff",
  cyan: "#22e6ff",
  white: "#e9eef8",
  brightBlack: "#5d7a6b",
  brightRed: "#ff8197",
  brightGreen: "#9dffcf",
  brightYellow: "#ffd27a",
  brightBlue: "#a8c1ff",
  brightMagenta: "#f0b0ff",
  brightCyan: "#8ff3ff",
  brightWhite: "#ffffff",
};

export function createTerminalEngine(container: HTMLElement): TerminalEngine {
  const term = new Terminal({
    fontSize: 14,
    lineHeight: 1.15,
    fontFamily: '"JetBrains Mono", ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, monospace',
    cursorBlink: false, // §11.4: a subtle cursor, no blink spam
    cursorStyle: "bar",
    scrollback: TERMINAL_SCROLLBACK,
    theme: THEME,
    convertEol: true,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(container);
  requestAnimationFrame(() => fit.fit());
  return {
    write: (text) => term.write(text),
    clear: () => term.clear(),
    fit: () => {
      try {
        fit.fit();
      } catch {
        /* container not measurable yet — next resize retries */
      }
    },
    focus: () => term.focus(),
    dispose: () => term.dispose(),
    onData: (callback) => term.onData(callback),
  };
}

export const TERMINAL_SCROLLBACK = 2000;
