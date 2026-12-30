import { useEffect, type ReactNode } from "react";
import { create } from "zustand";

/**
 * Field notes (2026-12): one short, animated tip the first time each mechanic
 * shows up (first scene, first exhibit, first string, first finding, first
 * terminal, first refused answer). Each tip shows once per browser, slides in
 * above the dock, leaves by itself, and is read out politely to screen readers.
 */

const SEEN_KEY = "iz.fieldnotes.v1";
const SHOW_MS = 9000;

export type FieldNoteIcon = "lens" | "bag" | "string" | "stamp" | "terminal" | "warn";

export interface FieldNote {
  key: string;
  title: string;
  text: string;
  icon: FieldNoteIcon;
}

function readSeen(): Set<string> {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(SEEN_KEY) : null;
    return new Set(raw !== null ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeSeen(seen: Set<string>): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    // ignore: notes may repeat next visit
  }
}

interface FieldNotesState {
  notes: FieldNote[];
  /** Show a note the first time its key is seen in this browser. */
  noteOnce: (note: FieldNote) => void;
  dismiss: (key: string) => void;
}

export const useFieldNotes = create<FieldNotesState>((set, get) => ({
  notes: [],
  noteOnce: (note) => {
    const seen = readSeen();
    if (seen.has(note.key) || get().notes.some((n) => n.key === note.key)) return;
    seen.add(note.key);
    writeSeen(seen);
    set((s) => ({ notes: [...s.notes, note].slice(-2) }));
  },
  dismiss: (key) => set((s) => ({ notes: s.notes.filter((n) => n.key !== key) })),
}));

/** The tips, by mechanic. Short on purpose. */
export const FIELD_NOTES = {
  scene: { key: "scene", title: "On scene", text: "Read everything. Bag what matters.", icon: "lens" },
  exhibit: { key: "exhibit", title: "Exhibit logged", text: "Pin it on the Board (Alt+4).", icon: "bag" },
  string: { key: "string", title: "String attached", text: "Linked exhibits can close a question.", icon: "string" },
  finding: { key: "finding", title: "Finding confirmed", text: "New questions are in the case file.", icon: "stamp" },
  terminal: { key: "terminal", title: "Field terminal", text: "ls, cat, grep. Connect needs a passphrase.", icon: "terminal" },
  refused: { key: "refused", title: "Didn't hold up", text: "Wrong answers slow you down. Hints cost points.", icon: "warn" },
} satisfies Record<string, FieldNote>;

const ICONS: Record<FieldNoteIcon, ReactNode> = {
  lens: <path d="M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z M10.3 10.3l3.7 3.7" />,
  bag: <path d="M3 4h10l-1 10H4z M5.5 4V2.5h5V4 M5 7.5h6" />,
  string: <path d="M3 4.5a1.5 1.5 0 1 0 0 .01 M13 11.5a1.5 1.5 0 1 0 0 .01 M3 4.5C8 12 9 3 13 11.5" />,
  stamp: <path d="M6 2h4v5H6z M3 9h10v3H3z M2 14h12" />,
  terminal: <path d="M2 3h12v10H2z M4.5 6.5l2 1.5-2 1.5 M8 10h3.5" />,
  warn: <path d="M8 2l6.5 11.5h-13z M8 6.5v3.5 M8 11.8v.4" />,
};

function Note({ note }: { note: FieldNote }): ReactNode {
  const dismiss = useFieldNotes((s) => s.dismiss);
  useEffect(() => {
    const timer = setTimeout(() => dismiss(note.key), SHOW_MS);
    return () => clearTimeout(timer);
  }, [note.key, dismiss]);
  return (
    <li className={`iz-fieldnote iz-fieldnote--${note.icon}`}>
      <svg className="iz-fieldnote__icon" width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        {ICONS[note.icon]}
      </svg>
      <span className="iz-fieldnote__body">
        <strong>{note.title}</strong> {note.text}
      </span>
      <button type="button" className="iz-fieldnote__x" aria-label={`Dismiss tip: ${note.title}`} onClick={() => dismiss(note.key)}>
        ×
      </button>
    </li>
  );
}

export function FieldNotes(): ReactNode {
  const notes = useFieldNotes((s) => s.notes);
  return (
    <ul className="iz-fieldnotes" aria-live="polite" aria-label="Field notes">
      {notes.map((note) => (
        <Note key={note.key} note={note} />
      ))}
    </ul>
  );
}
