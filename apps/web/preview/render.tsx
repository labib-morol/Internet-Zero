/**
 * Static UI preview (not shipped with the app). Renders the real React
 * components to HTML with real view models fetched from a running server, so
 * the redesign can be looked at without a browser driver. Build and run with
 * `pnpm --filter @iz/web preview:static` (see preview/README.md).
 */
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import type { CaseFileResponse, ViewModel, WorldSummary } from "@iz/schema";
import { CalmToggle, Dock, FxLayers, MenuBar, Window, caseNumber, useSessionStore, type WireRuntimeState } from "@iz/ui";
import { LandingPage } from "../src/landing/LandingPage.js";
import { ViewRenderer } from "../src/browser/ViewRenderer.js";
import { CaseFilePanel } from "../src/shell/CaseFilePanel.js";
import { BoardWindow } from "../src/board/index.js";
import { Briefing, BriefingButton, useBriefingStore } from "../src/shell/Briefing.js";
import { FieldNotes, useFieldNotes, type FieldNote } from "../src/shell/FieldNotes.js";

export interface PreviewPane {
  title: string;
  address: string;
  service: string;
  view: ViewModel;
  collectibles: Array<{ artifactId: string; label: string }>;
  geometry: { x: number; y: number; w: number; h: number };
}

export interface TerminalPane {
  host: string;
  lines: Array<{ kind: "cmd" | "out" | "sys" | "err"; text: string }>;
  geometry: { x: number; y: number; w: number; h: number };
}

const DOCK = [
  { id: "browser", label: "Browser" },
  { id: "terminal", label: "Terminal" },
  { id: "notebook", label: "Notebook" },
  { id: "board", label: "Board" },
  { id: "teams", label: "Team" },
  { id: "help", label: "Help" },
];

export function renderLanding(): string {
  return renderToStaticMarkup(<LandingPage />);
}

function BrowserChrome({ pane }: { pane: PreviewPane }): ReactNode {
  return (
    <div className="iz-browser" style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
      <div className="iz-toolbar" role="toolbar" aria-label="Browser controls">
        <button type="button" className="iz-toolbar__btn" aria-label="Back">←</button>
        <button type="button" className="iz-toolbar__btn" aria-label="Forward">→</button>
        <div className="iz-address">
          <span aria-hidden="true" className="iz-address__label">SCENE</span>
          <input className="iz-address__input" readOnly value={pane.address} aria-label="Address" />
        </div>
        <button type="button" className="iz-toolbar__btn" aria-label="Bookmark">☆</button>
      </div>
      <div className={`iz-browser__content iz-skin-${pane.service}`} style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        <ViewRenderer view={pane.view} collectibles={pane.collectibles} host={pane.address.split("/")[0] ?? ""} onCollect={() => undefined} />
      </div>
    </div>
  );
}

function TerminalChrome({ pane }: { pane: TerminalPane }): ReactNode {
  return (
    <div className="iz-term iz-skin-terminal" style={{ height: "100%", overflow: "auto" }}>
      <ul style={{ margin: 0, padding: "10px 14px", fontFamily: "var(--iz-font-mono)", fontSize: 14, lineHeight: 1.45 }}>
        {pane.lines.map((line, i) => (
          <li key={i} className={`iz-term__l iz-term__l--${line.kind}`} style={{ listStyle: "none", whiteSpace: "pre-wrap" }}>
            {line.kind === "cmd" ? <><span className="iz-term__prompt">ci@{pane.host}:~$ </span>{line.text}</> : line.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function renderDesktop(input: {
  worldTitle: string;
  startedAt: string;
  state: WireRuntimeState;
  world?: WorldSummary;
  caseFile: CaseFileResponse;
  panes: PreviewPane[];
  terminal?: TerminalPane;
  board?: { geometry: { x: number; y: number; w: number; h: number } };
  briefingStep?: number;
  notes?: FieldNote[];
  focus: number;
}): string {
  // Server rendering reads zustand's initial state, so seed it per scene.
  const brief = { open: input.briefingStep !== undefined, step: input.briefingStep ?? 0 };
  Object.assign(useBriefingStore.getInitialState(), brief);
  useBriefingStore.setState(brief);
  Object.assign(useFieldNotes.getInitialState(), { notes: input.notes ?? [] });
  useFieldNotes.setState({ notes: input.notes ?? [] });
  // React renders zustand stores from their initial state on the server, so
  // seed that object (preview only; the live app never does this).
  Object.assign(useSessionStore.getInitialState(), { state: input.state, world: input.world, connection: "online" });
  useSessionStore.setState({ state: input.state, world: input.world, connection: "online" });
  const windows: ReactNode[] = input.panes.map((pane, i) => (
    <Window key={pane.title} title={pane.title} geometry={pane.geometry} focused={i === input.focus} zIndex={i === input.focus ? 50 : 10 + i} tag="SCENE" custody={`UNDER EXAMINATION · ${pane.address}`}>
      <BrowserChrome pane={pane} />
    </Window>
  ));
  if (input.terminal !== undefined) {
    windows.push(
      <Window key="terminal" title={`Terminal: ${input.terminal.host}`} geometry={input.terminal.geometry} focused={input.focus === input.panes.length} zIndex={40} tag="FIELD TERMINAL" custody={`CONNECTED AS ci@${input.terminal.host} · READ ONLY`}>
        <TerminalChrome pane={input.terminal} />
      </Window>
    );
  }
  if (input.board !== undefined) {
    windows.push(
      <Window key="board" title="Board" geometry={input.board.geometry} focused zIndex={60} tag="CASE BOARD">
        <BoardWindow onOpenItem={() => undefined} staticSize={{ width: input.board.geometry.w - 260, height: input.board.geometry.h - 120 }} />
      </Window>
    );
  }
  return renderToStaticMarkup(
    <div className="iz-root iz-desktop iz-fx-live">
      <MenuBar sessionName="guest" worldTitle={input.worldTitle} startedAt={input.startedAt} connection="online" caseNo={caseNumber(input.state.worldId, input.state.teamId, input.state.startedAt)}>
        <BriefingButton />
        <CalmToggle />
        <button type="button" className="iz-btn iz-btn--quiet" aria-pressed>Case file</button>
        <button type="button" className="iz-btn iz-btn--quiet">Sign out</button>
      </MenuBar>
      <div style={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }}>
        <div className="iz-desktop__windows" style={{ position: "relative", flex: 1, minWidth: 0 }}>{windows}</div>
        <CaseFilePanel onClose={() => undefined} initialCase={input.caseFile} />
      </div>
      <Dock apps={DOCK} openIds={new Set(["browser", "terminal"])} onActivate={() => undefined} />
      <FieldNotes />
      <FxLayers />
      <Briefing />
    </div>
  );
}
