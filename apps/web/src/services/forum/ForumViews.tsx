import { type ReactNode } from "react";
import type { Collectible, ForumView, SafeNode } from "@iz/schema";
import { SafeAst } from "@iz/ui";
import { CollectButton, EmptyNote, GameLink, IdentityChip, ServiceFrame, shortDate } from "../shared/chrome.js";

/**
 * GHOSTBOARD UI (§10.7): board list, board threads, thread posts and a post's
 * edit history. Deleted posts render as tombstones. An edited post links to
 * its earlier revisions: what someone wrote first is often the evidence.
 */

export interface ForumPageProps {
  view: ForumView;
  host: string;
  collectibles: Collectible[];
  onCollect: (artifactId: string, label?: string) => void;
}

export function ForumPage({ view, host, collectibles, onCollect }: ForumPageProps): ReactNode {
  const collectible = (artifactId: string) => collectibles.find((c) => c.artifactId === artifactId);
  switch (view.view) {
    case "forum-board-list":
      return (
        <ServiceFrame brand="GHOSTBOARD" host={host} crumbs={[{ label: "boards" }]}>
          <h1 style={{ marginTop: 4 }}>Boards</h1>
          {view.boards.length === 0 ? (
            <EmptyNote>No boards on this host.</EmptyNote>
          ) : (
            <ul className="iz-rows">
              {view.boards.map((b) => (
                <li key={b.boardId}>
                  <div className="iz-row__main">
                    <GameLink host={host} path={`/${b.boardId}`}>{b.name}</GameLink>
                  </div>
                  <span className="iz-row__side">
                    {b.threads} thread{b.threads === 1 ? "" : "s"} · {b.posts} post{b.posts === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ServiceFrame>
      );
    case "forum-board":
      return (
        <ServiceFrame brand="GHOSTBOARD" host={host} crumbs={[{ label: "boards", path: "/" }, { label: view.boardName }]}>
          <h1 style={{ marginTop: 4 }}>{view.boardName}</h1>
          {view.threads.length === 0 ? (
            <EmptyNote>No threads yet.</EmptyNote>
          ) : (
            <ul className="iz-rows">
              {[...view.threads]
                .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastAt.localeCompare(a.lastAt))
                .map((t) => (
                  <li key={t.threadId}>
                    <div className="iz-row__main">
                      <GameLink host={host} path={`/${view.boardId}/${t.threadId}`} ariaLabel={`Thread: ${t.title}`}>
                        {t.pinned && <span className="iz-badge iz-badge--accent">pinned</span>} {t.title}
                      </GameLink>
                    </div>
                    <span className="iz-row__side">
                      {t.posts} post{t.posts === 1 ? "" : "s"} · <time dateTime={t.lastAt}>{shortDate(t.lastAt)}</time>
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </ServiceFrame>
      );
    case "forum-thread":
      return (
        <ServiceFrame
          brand="GHOSTBOARD"
          host={host}
          crumbs={[{ label: "boards", path: "/" }, { label: view.title }]}
        >
          <h1 style={{ marginTop: 4 }}>
            {view.pinned && <span className="iz-badge iz-badge--accent">pinned</span>} {view.title}
          </h1>
          {view.posts.map((post) => (
            <article
              key={post.artifactId}
              className="iz-nb__doc"
              style={post.deleted ? { opacity: 0.75, borderLeftColor: "var(--iz-faint)" } : undefined}
            >
              <p className="iz-nb__chips">
                <IdentityChip identity={post.author} />
                <time dateTime={post.at}>{shortDate(post.at)}</time>
                {post.edits > 0 && (
                  <GameLink host={host} path={`/${view.boardId}/${view.threadId}/${post.artifactId}/history`} ariaLabel={`Edit history of the post by ${post.author.displayName}`}>
                    edited ×{post.edits}: view history
                  </GameLink>
                )}
                {post.deleted && <span className="iz-chip">deleted</span>}
                {collectible(post.artifactId) !== undefined && (
                  <CollectButton artifactId={post.artifactId} label={collectible(post.artifactId)!.label} onCollect={onCollect} />
                )}
              </p>
              {post.deleted ? (
                <p className="iz-nb__note-text" style={{ color: "var(--iz-faint)" }}>[post deleted]</p>
              ) : (
                <SafeAst node={post.ast as SafeNode} />
              )}
            </article>
          ))}
        </ServiceFrame>
      );
    case "forum-post-history":
      return (
        <ServiceFrame
          brand="GHOSTBOARD"
          host={host}
          crumbs={[{ label: "boards", path: "/" }, { label: view.threadTitle, path: `/${view.boardId}/${view.threadId}` }, { label: "history" }]}
          {...(collectible(view.artifactId) !== undefined
            ? { collect: { artifactId: view.artifactId, label: collectible(view.artifactId)!.label, onCollect } }
            : {})}
        >
          <h1 style={{ marginTop: 4 }}>Edit history</h1>
          <p className="iz-svc-meta">
            Post by <IdentityChip identity={view.author} /> in “{view.threadTitle}”. Oldest revision first.
          </p>
          {view.revisions.map((rev, i) => (
            <article key={`${rev.at}-${i}`} className="iz-nb__doc iz-forum__revision">
              <p className="iz-nb__chips">
                <span className="iz-chip">revision {i + 1}</span>
                <span>replaced <time dateTime={rev.at}>{shortDate(rev.at)}</time></span>
              </p>
              <SafeAst node={rev.ast as SafeNode} />
            </article>
          ))}
          <article className="iz-nb__doc">
            <p className="iz-nb__chips">
              <span className="iz-chip">current</span>
            </p>
            <SafeAst node={view.current.ast as SafeNode} />
          </article>
        </ServiceFrame>
      );
  }
}
