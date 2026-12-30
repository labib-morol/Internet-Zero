import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WorldBundle } from "@iz/schema";
import { initialState } from "@iz/runtime";
import { forumView } from "@iz/services";

/** GHOSTBOARD edit history and timed reveals, on "The Last Release". */
const bundle = WorldBundle.parse(JSON.parse(readFileSync(resolve("dist/worlds/last-release@1.0.0.json"), "utf8")));
const HOST = "talk.corvid.crv";
const T0 = "2026-12-01T09:00:00.000Z";
const T30 = "2026-12-01T09:30:00.000Z";

describe("forum edit history", () => {
  it("shows an edited post's earlier text on its own history page", () => {
    const state = initialState(bundle, "team-fh", T0);
    const view = forumView(bundle, state, HOST, "/b.announcements/th.incident/a.tb-incident/history", T0);
    expect(view).toMatchObject({ view: "forum-post-history", artifactId: "a.tb-incident-history", postId: "a.tb-incident" });
    const json = JSON.stringify(view);
    expect(json).toContain("only release engineering holds RK-7");
    expect(json).toContain("intern");
  });

  it("returns not found for the history of a post that was never edited", () => {
    const state = initialState(bundle, "team-fh", T0);
    const view = forumView(bundle, state, HOST, "/b.announcements/th.incident/a.tb-incident-2/history", T0);
    expect("view" in view ? view.view : "not-found").not.toBe("forum-post-history");
  });

  it("hides the timed community thread until its reveal time", () => {
    const state = initialState(bundle, "team-fh", T0);
    const early = JSON.stringify(forumView(bundle, state, HOST, "/b.community", T0));
    const later = JSON.stringify(forumView(bundle, initialState(bundle, "team-fh", T0), HOST, "/b.community", T30));
    expect(early).not.toContain("ci.corvid.crv is still up");
    expect(later).toContain("ci.corvid.crv is still up");
  });
});
