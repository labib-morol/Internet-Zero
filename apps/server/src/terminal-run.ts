import { exec as terminalExec, type ExecContext, type ForgeRepoIndex } from "@iz/terminal";
import type { GameEvent, RuntimeState, WorldBundle } from "@iz/schema";
import { hostReachable, visibleArtifacts } from "@iz/runtime";

/**
 * Server-side terminal command execution (M1 task 7, server half). The
 * runtime only gates the terminal action (§9); this module runs
 * packages/terminal's simulated interpreter against the world filesystem and
 * the team's overlay, then returns the events to append. No player input is
 * ever executed on the host — the interpreter is a pure reducer over
 * in-world files.
 */

export type TerminalRunResult =
  | {
      ok: true;
      output: string;
      cwd: string;
      events: GameEvent[];
      /** Present when the command was `connect <host>`; carries the passphrase gate. */
      connect?: { target: string; gateId?: string; connected: boolean };
    }
  | { ok: false; code: "not_found" | "locked" | "invalid_input"; message: string };

export function buildWorldFs(bundle: WorldBundle, host: string): Record<string, string> {
  const fs: Record<string, string> = {};
  for (const artifact of bundle.artifacts) {
    if (artifact.host === host && artifact.kind === "terminal-file") {
      fs[artifact.path.startsWith("/") ? artifact.path : `/${artifact.path}`] = artifact.body;
    }
  }
  return fs;
}

function overlayForHost(state: RuntimeState, host: string): Record<string, string> {
  const overlay: Record<string, string> = {};
  const prefix = `${host}:`;
  for (const [key, content] of Object.entries(state.overlayFs)) {
    if (key.startsWith(prefix)) {
      overlay[key.slice(prefix.length).replace(/^\/+/, "")] = content;
    }
  }
  return overlay;
}

function forgeIndex(bundle: WorldBundle): ForgeRepoIndex[] {
  return bundle.forge.map((repo) => ({
    owner: repo.owner,
    name: repo.name,
    path: `/${repo.owner}/${repo.name}`,
    commits: repo.commits.filter((c) => bundle.artifacts.some((a) => a.id === `a.${c.sha}`)).map((c) => ({
      sha: c.sha,
      date: c.date,
      message: c.message,
      authorName: c.author.name,
    })),
  }));
}

/** `verify <sha>`: a full commit sha, a unique sha prefix (7+ hex chars) or the artifact id. */
function verifier(bundle: WorldBundle) {
  return (name: string): { valid: boolean; fingerprint: string; keyId: string } | undefined => {
    const needle = name.trim().toLowerCase().replace(/^a\./, "");
    if (!/^[0-9a-f]{7,40}$/.test(needle)) return undefined;
    const matches = bundle.artifacts.filter((a) => a.kind === "commit" && a.id.replace(/^a\./, "").startsWith(needle));
    if (matches.length !== 1) return undefined;
    const signature = findSignatureNode(matches[0]!.ast);
    return signature === undefined ? undefined : { valid: signature.valid, fingerprint: signature.fingerprint, keyId: signature.keyId };
  };
}

function findSignatureNode(node: { type: string; [k: string]: unknown }): { valid: boolean; fingerprint: string; keyId: string } | undefined {
  if (node.type === "signature") {
    return {
      valid: node.valid as boolean,
      fingerprint: node.fingerprint as string,
      keyId: node.keyId as string,
    };
  }
  for (const child of (node.children as Array<{ type: string; [k: string]: unknown }> | undefined) ?? []) {
    const hit = findSignatureNode(child);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export function runTerminalCommand(
  bundle: WorldBundle,
  state: RuntimeState,
  host: string,
  cwd: string,
  line: string,
  actorUserId: string,
  now: string,
  actorKind: "human" | "agent" = "human"
): TerminalRunResult {
  const hostDef = bundle.world.hosts.find((h) => h.host === host);
  if (hostDef === undefined || hostDef.service !== "terminal") {
    return { ok: false, code: "not_found", message: "Host not found." };
  }
  const isUnlocked = (id: string) => state.unlocked.has(id);
  if (!hostReachable(bundle, hostDef, state, isUnlocked, now)) {
    return { ok: false, code: "locked", message: "This host is not available." };
  }

  // The host's own passphrase gate (§10.5): until solved, only the prompt is served.
  const terminalArtifact = bundle.artifacts.find((a) => a.host === host && a.kind === "terminal-file");
  const connectGate = typeof terminalArtifact?.meta.connectGate === "string" ? terminalArtifact.meta.connectGate : undefined;
  if (connectGate !== undefined && state.solvedGates[connectGate] === undefined) {
    return {
      ok: true,
      output: `connecting to ${host}…
passphrase: `,
      cwd,
      events: [],
      connect: { target: host, gateId: connectGate, connected: false },
    };
  }

  // `connect <target>` is a host-level, gate-checked operation (§10.5) — the
  // interpreter never sees it. A passphrase prompt is the host's connectGate.
  const connectMatch = /^connect\s+(\S+)\s*$/.exec(line.trim());
  if (connectMatch !== null) {
    const target = connectMatch[1]!;
    const targetDef = bundle.world.hosts.find((h) => h.host === target && h.service === "terminal");
    const targetUnlocked = targetDef !== undefined && hostReachable(bundle, targetDef, state, isUnlocked, now);
    if (targetDef === undefined || targetDef.host === host) {
      return { ok: false, code: "not_found", message: "Host not found." };
    }
    if (!targetUnlocked) return { ok: false, code: "not_found", message: "Host not found." };
    return { ok: true, output: `already connected to ${target}`, cwd, events: [], connect: { target, connected: true } };
  }

  const visibleBundle = { ...bundle, artifacts: visibleArtifacts(bundle, state, now) };
  const fs = buildWorldFs(visibleBundle, host);
  const overlay = overlayForHost(state, host);
  const login = bundle.artifacts.find((a) => a.host === host && a.kind === "terminal-file" && typeof a.meta.login === "string")?.meta.login;
  const ctx: ExecContext = {
    host,
    user: actorUserId,
    ...(typeof login === "string" ? { login } : {}),
    now,
    forge: forgeIndex(visibleBundle),
    verify: verifier(visibleBundle),
  };

  let result;
  try {
    result = terminalExec(fs, overlay, cwd, line, ctx);
  } catch (error) {
    const message = error instanceof Error ? error.message : "command failed";
    if (message.includes("command too long")) return { ok: false, code: "invalid_input", message };
    return { ok: true, output: `${message}`, cwd, events: [] };
  }

  const events: GameEvent[] = result.events.map((e) =>
    e.type === "TerminalOverlayWrite"
      ? {
          type: "TerminalOverlayWrite",
          host: e.host,
          path: e.path,
          content: result.overlayPatch[e.path] ?? "",
          at: now,
          by: actorUserId,
          actorKind,
        }
      : { type: "TerminalRead", host: e.host, path: e.path, at: now, by: actorUserId, actorKind }
  );
  return { ok: true, output: result.output, cwd: result.cwd, events };
}
