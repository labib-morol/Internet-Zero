import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Briefing, BRIEFING_STEP_COUNT, useBriefingStore } from "../src/shell/Briefing.js";
import { FIELD_NOTES, FieldNotes, useFieldNotes } from "../src/shell/FieldNotes.js";

describe("first-run briefing", () => {
  beforeEach(() => {
    localStorage.clear();
    useBriefingStore.setState({ open: false, step: 0 });
  });
  afterEach(() => {
    cleanup();
    useBriefingStore.setState({ open: false, step: 0 });
  });

  it("opens once, walks every step, and stays closed after it is finished", () => {
    render(<Briefing />);
    act(() => useBriefingStore.getState().showIfNew());
    expect(screen.getByRole("dialog", { name: "Open the case" })).toBeTruthy();
    for (let i = 1; i < BRIEFING_STEP_COUNT; i += 1) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Start investigating" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => useBriefingStore.getState().showIfNew());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("skips with Escape and can be replayed", () => {
    render(<Briefing />);
    act(() => useBriefingStore.getState().showIfNew());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    expect(screen.getByRole("dialog", { name: "Walk the scene" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => useBriefingStore.getState().replay());
    expect(screen.getByRole("dialog", { name: "Open the case" })).toBeTruthy();
  });
});

describe("field notes", () => {
  beforeEach(() => {
    localStorage.clear();
    useFieldNotes.setState({ notes: [] });
  });

  it("shows each tip once per browser and can be dismissed", () => {
    render(<FieldNotes />);
    act(() => useFieldNotes.getState().noteOnce(FIELD_NOTES.exhibit));
    expect(screen.getByText("Exhibit logged")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss tip: Exhibit logged" }));
    expect(screen.queryByText("Exhibit logged")).toBeNull();
    act(() => useFieldNotes.getState().noteOnce(FIELD_NOTES.exhibit));
    expect(screen.queryByText("Exhibit logged")).toBeNull();
  });
});
