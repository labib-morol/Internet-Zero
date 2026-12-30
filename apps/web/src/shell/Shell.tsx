import { useEffect, useRef, useState, type ReactNode } from "react";
import { Breach, CalmToggle, FxLayers, LiveRegion, MenuBar, Whispers, Window, announce, caseNumber, fireBreach, teamSocket, useSessionStore } from "@iz/ui";
import { BrowserWindow } from "../browser/BrowserWindow.js";
import { parseAddress, useBrowserStore } from "../browser/store.js";
import { TerminalWindow } from "../services/index.js";
import { NotebookWindow } from "../notebook/index.js";
import { BoardWindow } from "../board/index.js";
import { NetworkDirectory } from "../network/NetworkDirectory.js";
import { CaseFilePanel } from "./CaseFilePanel.js";
import { HelpContent } from "./HelpContent.js";
import { DOCK_ORDER, activateByHotkey, useWindowsStore, type AppId, type ManagedWindow } from "./windows.js";
import { Dock } from "@iz/ui";
import { RecoveryModal } from "../shared/RecoveryModal.js";
import { Briefing, BriefingButton, useBriefingStore } from "./Briefing.js";
import { FIELD_NOTES, FieldNotes, useFieldNotes } from "./FieldNotes.js";

/**
 * Desktop shell (§11.1): menu bar, dock, window manager, case file panel.
 * Under 900 px: single full-screen window with a switcher bar; drag/resize
 * disabled (compact mode).
 */

export function useCompactMode(): boolean {
  const [compact, setCompact] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 899px)").matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia("(max-width: 899px)");
    const onChange = (event: MediaQueryListEvent): void => setCompact(event.matches);
    query.addEventListener("change", onChange);
    setCompact(query.matches);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return compact;
}

/** Evidence tag per kind of window: the scene, the field kit, the paperwork. */
export const WINDOW_TAGS: Record<AppId, string> = {
  browser: "SCENE",
  terminal: "FIELD TERMINAL",
  notebook: "EVIDENCE LOG",
  board: "CASE BOARD",
  network: "NETWORK MAP",
  case: "CASE REPORTS",
  help: "FIELD MANUAL",
};

function WindowSurface({ win }: { win: ManagedWindow }): ReactNode {
  switch (win.appId) {
    case "browser":
      return <BrowserWindow />;
    case "network":
      return <NetworkDirectory />;
    case "help":
      return <HelpContent />;
    case "case":
      return (
        <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <CaseFilePanel onClose={() => useWindowsStore.getState().close(win.id)} />
        </div>
      );
    case "terminal":
      return <TerminalWindow />;
    case "notebook":
      return <NotebookWindow onOpenInBrowser={({ host, path }) => {
        useWindowsStore.getState().activate('browser');
        void useBrowserStore.getState().navigate(host, path.startsWith('/') ? path : `/${path}`);
      }} />;
    case "board":
      return <BoardWindow onOpenItem={() => useWindowsStore.getState().activate('notebook')} />;
    default:
      return <p>Unknown app.</p>;
  }
}

export function Shell(): ReactNode {
  const compact = useCompactMode();
  const sessionName = useSessionStore((s) => s.session?.displayName ?? "Guest investigator");
  const worldTitle = useSessionStore((s) => s.world?.title);
  const startedAt = useSessionStore((s) => s.state?.startedAt);
  const connection = useSessionStore((s) => s.connection);
  const pendingRecoveryCode = useSessionStore((s) => s.pendingRecoveryCode);
  const dismissRecoveryCode = useSessionStore((s) => s.dismissRecoveryCode);
  const world = useSessionStore((s) => s.world);
  const teamId = useSessionStore((s) => s.state?.teamId);
  const caseNo = world !== undefined ? caseNumber(world.worldId, teamId, startedAt) : undefined;
  const sceneEntry = useBrowserStore((s) => s.entries[s.index]);
  const sceneCustody = sceneEntry !== undefined ? `UNDER EXAMINATION · ${sceneEntry.host}${sceneEntry.path}` : "NO SCENE OPEN";

  const windows = useWindowsStore((s) => s.windows);
  const focusId = useWindowsStore((s) => s.focusId);
  const focus = useWindowsStore((s) => s.focus);
  const close = useWindowsStore((s) => s.close);
  const toggleMinimize = useWindowsStore((s) => s.toggleMinimize);
  const move = useWindowsStore((s) => s.move);
  const resize = useWindowsStore((s) => s.resize);
  const activate = useWindowsStore((s) => s.activate);

  const [caseOpen, setCaseOpen] = useState(false);

  // First run: the briefing opens once the recovery code has been saved.
  const briefingOpen = useBriefingStore((s) => s.open);
  useEffect(() => {
    if (pendingRecoveryCode === undefined) useBriefingStore.getState().showIfNew();
  }, [pendingRecoveryCode]);

  // Field notes: one tip the first time each mechanic shows up.
  const evidenceCount = useSessionStore((s) => Object.keys(s.state?.evidence ?? {}).length);
  const linkCount = useSessionStore((s) => Object.keys(s.state?.links ?? {}).length);
  const solvedCount = useSessionStore((s) => Object.keys(s.state?.solvedGates ?? {}).length);
  const refusedOpen = useSessionStore((s) =>
    Object.entries(s.state?.attempts ?? {}).some(([gateId, list]) => list.length > 0 && s.state?.solvedGates[gateId] === undefined)
  );
  const terminalOpen = useWindowsStore((s) => s.windows.some((w) => w.appId === "terminal"));
  useEffect(() => {
    if (briefingOpen || pendingRecoveryCode !== undefined) return;
    const { noteOnce } = useFieldNotes.getState();
    if (sceneEntry !== undefined) noteOnce(FIELD_NOTES.scene);
    if (evidenceCount > 0) noteOnce(FIELD_NOTES.exhibit);
    if (linkCount > 0) noteOnce(FIELD_NOTES.string);
    if (solvedCount > 0) noteOnce(FIELD_NOTES.finding);
    if (terminalOpen) noteOnce(FIELD_NOTES.terminal);
    if (refusedOpen) noteOnce(FIELD_NOTES.refused);
  }, [briefingOpen, pendingRecoveryCode, sceneEntry, evidenceCount, linkCount, solvedCount, terminalOpen, refusedOpen]);
  const didEntryNav = useRef(false);

  // ACCESS GRANTED: a gate solved by anyone on the team after the desktop
  // opened plays the breach fade once (decorative; the case file announces it).
  const solvedIds = useSessionStore((s) => Object.keys(s.state?.solvedGates ?? {}).sort().join("|"));
  const seenSolved = useRef<Set<string> | undefined>(undefined);
  useEffect(() => {
    const ids = solvedIds === "" ? [] : solvedIds.split("|");
    if (seenSolved.current === undefined) {
      seenSolved.current = new Set(ids);
      return;
    }
    const fresh = ids.filter((id) => !seenSolved.current!.has(id));
    for (const id of fresh) seenSolved.current.add(id);
    if (fresh.length > 0) fireBreach("granted", "EVIDENCE CONFIRMED", fresh.join(" · "));
  }, [solvedIds]);

  // Live team stream (§12): one socket per session; REST dispatches merge the
  // same events, so the reducer's duplicate guard keeps state consistent.
  useEffect(() => {
    const token = useSessionStore.getState().session?.token;
    if (token === undefined) return;
    teamSocket.start(token);
    return () => {
      // Keep the socket alive across Shell re-renders; stop it only when the
      // session really goes away (store-driven), not on StrictMode remount.
    };
  }, []);

  // Keyboard: Alt+1..7 switches dock apps.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target !== null && target.closest("input, textarea, select") !== null) return;
      if (activateByHotkey(event.key)) event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // First entry: open the browser on the world's entry host/path (§11.3).
  useEffect(() => {
    if (didEntryNav.current || world === undefined) return;
    didEntryNav.current = true;
    const browser = useWindowsStore.getState().windows.find((w) => w.appId === "browser");
    if (browser === undefined) activate("browser");
    const parsed = parseAddress(world.entry);
    const entries = useBrowserStore.getState().entries;
    if (parsed !== undefined && entries.length === 0) {
      void useBrowserStore.getState().navigate(parsed.host, parsed.path);
    }
  }, [world, activate]);

  const onDockActivate = (appId: string): void => {
    if (appId === "case") {
      setCaseOpen((open) => !open);
      return;
    }
    activate(appId as AppId);
  };

  const openIds = new Set<string>(windows.map((w) => w.appId));
  if (caseOpen) openIds.add("case");

  const visibleWindows = compact
    ? windows.filter((w) => !w.minimized && w.id === focusId)
    : windows.filter((w) => !w.minimized);

  return (
    <div className="iz-root iz-desktop iz-fx-live">
      <MenuBar sessionName={sessionName} worldTitle={worldTitle} startedAt={startedAt} connection={connection} {...(caseNo !== undefined ? { caseNo } : {})}>
        <BriefingButton />
        <CalmToggle />
        <button
          type="button"
          className="iz-btn iz-btn--quiet"
          aria-pressed={caseOpen}
          onClick={() => setCaseOpen((open) => !open)}
        >
          Case file
        </button>
        <button
          type="button"
          className="iz-btn iz-btn--quiet"
          onClick={() => {
            useSessionStore.getState().signOut();
            announce("Signed out. Keep your recovery code to return.");
          }}
        >
          Sign out
        </button>
      </MenuBar>

      <div style={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }}>
        <div className="iz-desktop__windows" style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <Whispers />
          {visibleWindows.map((win) => (
            <Window
              key={win.id}
              title={win.title}
              geometry={{ x: win.x, y: win.y, w: win.w, h: win.h }}
              focused={win.id === focusId}
              compact={compact}
              zIndex={win.z}
              ariaLabel={win.title}
              tag={WINDOW_TAGS[win.appId] ?? "FILE"}
              {...(win.appId === "browser" ? { custody: sceneCustody } : {})}
              onFocus={() => focus(win.id)}
              onClose={() => close(win.id)}
              onMinimize={() => toggleMinimize(win.id)}
              onGeometryChange={(g) => {
                move(win.id, g.x, g.y);
                resize(win.id, g.w, g.h);
              }}
            >
              <WindowSurface win={win} />
            </Window>
          ))}
          {windows.length === 0 && (
            <div className="iz-desktop__empty">
              <p className="iz-desktop__empty-title">No scene open.</p>
              <p><kbd className="iz-kbd">Alt</kbd>+<kbd className="iz-kbd">1</kbd></p>
            </div>
          )}
        </div>
        {caseOpen && !compact && <CaseFilePanel onClose={() => setCaseOpen(false)} />}
      </div>

      {compact ? (
        <nav className="iz-switcher" aria-label="Open windows">
          {DOCK_ORDER.map((app) => (
            <button
              key={app.id}
              type="button"
              className="iz-switcher__btn"
              aria-pressed={windows.some((win) => win.appId === app.id && win.id === focusId && !win.minimized)}
              onClick={() => activate(app.id as AppId)}
            >
              {app.label}
            </button>
          ))}
          {windows.length === 0 && (
            <span style={{ color: "var(--iz-faint)", fontSize: 12.5 }}>No windows open</span>
          )}
        </nav>
      ) : (
        <Dock apps={DOCK_ORDER} openIds={openIds} onActivate={onDockActivate} />
      )}

      <FieldNotes />
      <FxLayers />
      <Breach />
      <Briefing />
      {pendingRecoveryCode !== undefined && (
        <RecoveryModal code={pendingRecoveryCode} onConfirm={dismissRecoveryCode} />
      )}
      <LiveRegion />
    </div>
  );
}
