import { MAX_OUTPUT, ParseError, parseLine, type Pipeline } from "./parser.js";
import {
  isDir,
  listDir,
  normalizePath,
  overlayAsAbsolute,
  readForCommand,
  splitLines,
  type Overlay,
  type VirtualFs,
} from "./vfs.js";

/**
 * The simulated NODE TERMINAL interpreter (§10.5). Pure: no I/O, no host
 * execution — everything below operates on the world's virtual filesystem
 * and the team's overlay. `connect` is handled by the server (it is a
 * host-level, gate-checked operation), and `clear`, `history` and `logout`
 * are client-side; exec accepts them as no-ops so they are not errors.
 */

export type ForgeCommitRow = { sha: string; date: string; message: string; authorName: string };
export type ForgeRepoIndex = {
  owner: string;
  name: string;
  /** Repo root path on this host, e.g. "/pinecone/office-scripts". */
  path: string;
  commits: ForgeCommitRow[];
};

export type ExecContext = {
  host: string;
  user: string;
  /** In-fiction account name for whoami (host metadata), if the world sets one. */
  login?: string;
  now: string;
  /** Git-style history inside a repo directory (from the forge data). */
  forge?: ForgeRepoIndex[];
  /** Signed-artifact verification for `verify` (server supplies). */
  verify?: (name: string) => { valid: boolean; fingerprint: string; keyId: string } | undefined;
};

export type ExecResult = {
  output: string;
  cwd: string;
  /** Files the command wrote to the team overlay (path -> content). */
  overlayPatch: Record<string, string>;
  /** TerminalRead / TerminalOverlayWrite events (server fills at/by/actorKind). */
  events: Array<{ type: "TerminalRead"; host: string; path: string } | { type: "TerminalOverlayWrite"; host: string; path: string }>;
};

export const MAX_FILE_SIZE = 64 * 1024;
export const MAX_OVERLAY_FILES = 100;

class ExecError extends Error {}

function numericArg(argv: string[], flag: string, fallback: number): number {
  const i = argv.indexOf(flag);
  if (i === -1 || i + 1 >= argv.length) return fallback;
  const n = Number.parseInt(argv[i + 1]!, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function cmdOf(argv: string[]): string {
  return argv[0] ?? "";
}

function boundedPattern(pattern: string, ignoreCase: boolean): RegExp {
  // Escaped characters ("\?", "\(") are literals and carry no ReDoS risk; only
  // unescaped repetition, groups, alternation and backreferences are refused.
  const unescaped = pattern.replace(/\\[^1-9]/g, "");
  if (pattern.length > 256 || /[()*+?{}|]|\\[1-9]/.test(unescaped)) {
    throw new ExecError('grep: unsupported pattern; repetition, groups and alternation are not supported (escape them: \\?)');
  }
  try { return new RegExp(pattern, ignoreCase ? 'i' : ''); }
  catch { throw new ExecError('grep: invalid pattern'); }
}

type GrepOpts = { ignoreCase: boolean; invert: boolean; count: boolean; numbers: boolean; recursive: boolean; rest: string[] };

/** grep flags: -i -v -c -n -r, combinable ("-in"). */
function grepOpts(args: string[]): GrepOpts {
  const opts: GrepOpts = { ignoreCase: false, invert: false, count: false, numbers: false, recursive: false, rest: [] };
  for (const a of args) {
    if (/^-[ivcnrR]+$/.test(a)) {
      for (const ch of a.slice(1)) {
        if (ch === "i") opts.ignoreCase = true;
        else if (ch === "v") opts.invert = true;
        else if (ch === "c") opts.count = true;
        else if (ch === "n") opts.numbers = true;
        else opts.recursive = true;
      }
    } else opts.rest.push(a);
  }
  return opts;
}

function grepLines(lines: string[], re: RegExp, opts: GrepOpts, prefix = ""): string[] {
  const out: string[] = [];
  lines.forEach((l, i) => {
    if (re.test(l) !== opts.invert) out.push(`${prefix}${opts.numbers ? `${i + 1}:` : ""}${l}`);
  });
  return out;
}

/** Apply the trailing text filters (§10.5 plus sort/uniq/wc/cut). Pure. */
function applyFilters(text: string, pipeline: Pipeline): string {
  let lines = text.split("\n");
  for (const f of pipeline.filters) {
    if (f.cmd === "grep") {
      const opts = grepOpts(f.argv.slice(1));
      const pattern = opts.rest[0];
      if (pattern === undefined) throw new ExecError("usage: grep [-ivcn] PATTERN");
      const re = boundedPattern(pattern, opts.ignoreCase);
      const hits = grepLines(splitLines(lines.join("\n")), re, opts);
      lines = opts.count ? [String(hits.length)] : hits;
    } else if (f.cmd === "sort") {
      const all = splitLines(lines.join("\n"));
      const numeric = f.argv.some((a) => /^-[a-z]*n/.test(a));
      const reverse = f.argv.some((a) => /^-[a-z]*r/.test(a));
      all.sort((a, b) => (numeric ? (Number.parseFloat(a) || 0) - (Number.parseFloat(b) || 0) || a.localeCompare(b) : a < b ? -1 : a > b ? 1 : 0));
      lines = reverse ? all.reverse() : all;
    } else if (f.cmd === "uniq") {
      const count = f.argv.includes("-c");
      const out: Array<{ line: string; n: number }> = [];
      for (const l of splitLines(lines.join("\n"))) {
        const last = out[out.length - 1];
        if (last !== undefined && last.line === l) last.n += 1;
        else out.push({ line: l, n: 1 });
      }
      lines = out.map((o) => (count ? `${String(o.n).padStart(7)} ${o.line}` : o.line));
    } else if (f.cmd === "wc") {
      const content = lines.join("\n");
      const lineCount = content === "" ? 0 : splitLines(content).length;
      const words = content.split(/\s+/).filter((w) => w.length > 0).length;
      if (f.argv.includes("-l")) lines = [String(lineCount)];
      else if (f.argv.includes("-w")) lines = [String(words)];
      else if (f.argv.includes("-c")) lines = [String(content.length)];
      else lines = [`${lineCount} ${words} ${content.length}`];
    } else if (f.cmd === "cut") {
      const delim = f.argv[f.argv.indexOf("-d") + 1] ?? "\t";
      const fieldsArg = f.argv[f.argv.indexOf("-f") + 1];
      if (!f.argv.includes("-f") || fieldsArg === undefined) throw new ExecError("usage: cut -d DELIM -f N[,M]");
      const fields = fieldsArg.split(",").map((n) => Number.parseInt(n, 10)).filter((n) => n > 0);
      const d = f.argv.includes("-d") ? delim : "\t";
      lines = splitLines(lines.join("\n")).map((l) => {
        const parts = l.split(d);
        return fields.map((n) => parts[n - 1] ?? "").join(d);
      });
    } else if (f.cmd === "head") {
      lines = splitLines(lines.join("\n")).slice(0, numericArg(f.argv, "-n", 10));
    } else {
      const n = numericArg(f.argv, "-n", 10);
      const content = lines.join("\n");
      const all = splitLines(content);
      lines = all.length > n ? all.slice(all.length - n) : all.slice();
    }
  }
  return lines.join("\n");
}

function capOutput(text: string): string {
  if (text.length <= MAX_OUTPUT) return text;
  return `${text.slice(0, MAX_OUTPUT)}\n… output truncated at 64 KB`;
}

const HELP = `NODE TERMINAL — available commands:
  ls [-l], cd, pwd, cat, head, tail, grep [-ivcnr], find [DIR] [-name TEXT]
  file, strings, hexdump, stat, whoami, date
  decode <base64|hex|rot13> <text>, log (in a repo), verify <sha>
  pipes: | grep, | head -n N, | tail -n N, | sort [-nr], | uniq [-c], | wc [-l], | cut -d D -f N
  redirect: command > note.txt (writes a private note to your overlay)
  collect FILE — file a terminal file as evidence
  connect <host>, logout, clear, history — handled by your session
Everything here is a simulation inside the game world.`;

export function exec(
  fs: VirtualFs,
  overlay: Overlay,
  cwd: string,
  line: string,
  ctx: ExecContext
): ExecResult {
  const events: ExecResult["events"] = [];
  const overlayPatch: Record<string, string> = {};
  // Overlay keys are relative; normalize to absolute for path logic below.
  const view = overlayAsAbsolute(overlay);
  let pipeline: Pipeline;
  try {
    pipeline = parseLine(line);
  } catch (e) {
    if (e instanceof ParseError) {
      if (e.kind === "empty") return { output: "", cwd, overlayPatch, events };
      throw e;
    }
    throw e;
  }

  const argv = pipeline.argv;
  const cmd = cmdOf(argv);

  // Client-side commands: accepted, nothing to compute server-side.
  if (cmd === "clear" || cmd === "history" || cmd === "logout") {
    return { output: "", cwd, overlayPatch, events };
  }
  if (cmd === "collect") {
    throw new ExecError("collect is handled by your session; usage: collect FILE (agents: iz_collect)");
  }
  if (cmd === "connect") {
    throw new ExecError("connect is handled by your session; usage: connect <host>");
  }
  if (cmd === "help") return { output: HELP, cwd, overlayPatch, events };

  const cwdN = normalizePath("/", cwd);
  const pathArg = (arg: string | undefined): string => normalizePath(cwdN, arg);
  const readTarget = (arg: string | undefined): { path: string; content: string } => {
    const p = pathArg(arg);
    const r = readForCommand(fs, view, p);
    if (!r.found) throw new ExecError(`${arg ?? ""}: no such file`);
    if (!r.fromOverlay) events.push({ type: "TerminalRead", host: ctx.host, path: p });
    return { path: p, content: r.content };
  };

  let text: string;

  switch (cmd) {
    case "pwd":
      text = cwdN;
      break;

    case "ls": {
      // Listing never counts as reading a file's content.
      const flags = argv.slice(1).filter((a) => a.startsWith("-"));
      const long = flags.some((a) => a.includes("l"));
      const operand = argv.slice(1).find((a) => !a.startsWith("-"));
      const target = pathArg(operand);
      if (!isDir(fs, view, target)) {
        const r = readForCommand(fs, view, target);
        text = r.found ? (long ? `-rw-r--r--  ${String(r.content.length).padStart(7)}  ${operand}` : operand!) : `ls: ${operand}: no such file or directory`;
        break;
      }
      const entries = listDir(fs, view, target);
      text = entries
        .map((e) => {
          if (!long) return e.kind === "dir" ? `${e.name}/` : e.name;
          if (e.kind === "dir") return `drwxr-xr-x        -  ${e.name}/`;
          const r = readForCommand(fs, view, normalizePath(target, e.name));
          const size = r.found ? r.content.length : 0;
          return `${r.found && r.fromOverlay ? "-rw-------" : "-r--r--r--"}  ${String(size).padStart(7)}  ${e.name}`;
        })
        .join("\n");
      break;
    }

    case "cd": {
      const target = pathArg(argv[1] ?? "/");
      if (!isDir(fs, view, target)) throw new ExecError(`cd: ${argv[1] ?? "/"}: no such directory`);
      return { output: "", cwd: target, overlayPatch, events };
    }

    case "cat": {
      if (argv.length < 2) throw new ExecError("usage: cat FILE");
      text = argv
        .slice(1)
        .filter((a) => a !== ">")
        .map((a) => readTarget(a).content)
        .join("");
      break;
    }

    case "head":
    case "tail": {
      const n = numericArg(argv, "-n", 10);
      const file = argv.filter((a, i) => a !== "-n" && argv[i - 1] !== "-n" && i > 0)[0];
      if (file === undefined) throw new ExecError(`usage: ${cmd} [-n N] FILE`);
      const content = readTarget(file).content;
      const lines = splitLines(content);
      text = cmd === "head" ? lines.slice(0, n).join("\n") : lines.slice(Math.max(0, lines.length - n)).join("\n");
      break;
    }

    case "grep": {
      const opts = grepOpts(argv.slice(1));
      const pattern = opts.rest[0];
      if (pattern === undefined) throw new ExecError("usage: grep [-ivcnr] PATTERN [FILE|DIR...]");
      const re = boundedPattern(pattern, opts.ignoreCase);
      const operands = opts.rest.slice(1);
      if (operands.length === 0) throw new ExecError("grep: no input (pipe from a command or name a file)");
      // -r expands directories into the files below them (world + overlay).
      const files: string[] = [];
      for (const op of operands) {
        const p = pathArg(op);
        if (isDir(fs, view, p)) {
          if (!opts.recursive) throw new ExecError(`grep: ${op}: is a directory (use grep -r)`);
          const prefix = p === "/" ? "/" : `${p}/`;
          files.push(...[...new Set([...Object.keys(fs), ...Object.keys(view)])].filter((k) => k.startsWith(prefix)).sort());
        } else files.push(p);
      }
      const multi = files.length > 1 || opts.recursive;
      const chunks: string[] = [];
      let total = 0;
      for (const f of files) {
        const content = readTarget(f).content;
        const hits = grepLines(splitLines(content), re, opts, multi ? `${f}:` : "");
        total += hits.length;
        if (!opts.count) chunks.push(...hits);
        else if (multi) chunks.push(`${f}:${hits.length}`);
      }
      text = opts.count && !multi ? String(total) : chunks.join("\n");
      break;
    }

    case "find": {
      // find [DIR] [-name TEXT]: TEXT (with * wildcards) matches file names.
      // find WORD, where WORD is not a directory, matches anywhere in the path.
      const nameAt = argv.indexOf("-name");
      const nameNeedle = nameAt === -1 ? "" : (argv[nameAt + 1] ?? "").replace(/\*/g, "").toLowerCase();
      let pathNeedle = "";
      const operand = argv.slice(1).find((a, i) => !a.startsWith("-") && argv[i] !== "-name");
      // "find WORD" where WORD is not a directory means "find files named like WORD".
      const operandIsDir = operand !== undefined && isDir(fs, view, pathArg(operand));
      if (operand !== undefined && !operandIsDir) pathNeedle = operand.replace(/\*/g, "").toLowerCase();
      const root = operandIsDir ? pathArg(operand) : operand === undefined ? cwdN : "/";
      const prefix = root === "/" ? "/" : `${root}/`;
      const all = [...new Set([...Object.keys(fs), ...Object.keys(view)])];
      text = all
        .filter((p) => p.startsWith(prefix))
        .filter((p) => nameNeedle === "" || p.slice(p.lastIndexOf("/") + 1).toLowerCase().includes(nameNeedle))
        .filter((p) => pathNeedle === "" || p.toLowerCase().includes(pathNeedle))
        .sort()
        .join("\n");
      break;
    }

    case "file": {
      const p = pathArg(argv[1]);
      const r = readForCommand(fs, view, p);
      if (!r.found) throw new ExecError(`${argv[1] ?? ""}: no such file`);
      const ext = p.slice(p.lastIndexOf(".") + 1);
      const kind =
        /\.(txt|md|log|motd|conf|cfg|ini)$/.test(p) || ext === p
          ? "ASCII text"
          : /\.(json|ya?ml)$/.test(p)
            ? "JSON/YAML data"
            : /\.(png|jpg|jpeg|gif|webp)$/.test(p)
              ? "image data"
              : "data";
      text = `${argv[1]}: ${kind}`;
      break;
    }

    case "strings": {
      const content = readTarget(argv[1]).content;
      const runs = content.match(/[\x20-\x7E]{4,}/g) ?? [];
      text = runs.join("\n");
      break;
    }

    case "hexdump": {
      const content = readTarget(argv[1]).content;
      const out: string[] = [];
      for (let i = 0; i < content.length; i += 16) {
        const slice = [...content.slice(i, i + 16)];
        const hex = slice.map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join(" ");
        const ascii = slice.map((c) => (c.charCodeAt(0) >= 32 && c.charCodeAt(0) < 127 ? c : ".")).join("");
        out.push(`${i.toString(16).padStart(8, "0")}  ${hex.padEnd(47)}  |${ascii}|`);
      }
      text = out.join("\n");
      break;
    }

    case "stat": {
      const p = pathArg(argv[1]);
      const r = readForCommand(fs, view, p);
      if (r.found) {
        text = `  File: ${p}\n  Size: ${r.content.length}\n Type: ${r.fromOverlay ? "overlay file" : "world file"}`;
      } else if (isDir(fs, view, p)) {
        text = `  File: ${p}\n Type: directory`;
      } else {
        throw new ExecError(`stat: ${argv[1] ?? ""}: no such file or directory`);
      }
      break;
    }

    case "whoami":
      text = ctx.login ?? ctx.user;
      break;

    case "date":
      text = ctx.now;
      break;

    case "decode": {
      const mode = argv[1];
      const payload = argv.slice(2).join(" ");
      if (mode === "base64") {
        text = Buffer.from(payload, "base64").toString("utf8");
      } else if (mode === "hex") {
        const hex = payload.replace(/[^0-9a-fA-F]/g, "");
        if (hex.length % 2 !== 0) throw new ExecError("decode: hex input has odd length");
        text = Buffer.from(hex, "hex").toString("utf8");
      } else if (mode === "rot13") {
        text = payload.replace(/[a-zA-Z]/g, (c) => {
          const base = c <= "Z" ? 65 : 97;
          return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
        });
      } else {
        throw new ExecError("usage: decode <base64|hex|rot13> <text>");
      }
      break;
    }

    case "log": {
      const repo = (ctx.forge ?? []).find((r) => cwdN === r.path || cwdN.startsWith(`${r.path.replace(/\/+$/, "")}/`));
      if (!repo) throw new ExecError("log: not inside a repository directory");
      text = repo.commits
        .map((c) => `commit ${c.sha}\nAuthor: ${c.authorName}\nDate:   ${c.date}\n\n    ${c.message.split("\n").join("\n    ")}`)
        .join("\n\n");
      break;
    }

    case "verify": {
      const name = argv[1];
      if (name === undefined) throw new ExecError("usage: verify <name>");
      const result = ctx.verify?.(name);
      if (result === undefined) throw new ExecError(`verify: no signed artifact matching '${name}'`);
      text = result.valid
        ? `${name}: signature VALID\n  key id: ${result.keyId}\n  fingerprint: ${result.fingerprint}`
        : `${name}: signature INVALID`;
      break;
    }

    case "less":
      text = readTarget(argv[1]).content;
      break;

    default:
      throw new ExecError(`${cmd}: command not found (try help)`);
  }

  text = applyFilters(text, pipeline);

  if (pipeline.redirect) {
    // Relative to the current directory, like a real shell.
    const absolute = normalizePath(cwdN, pipeline.redirect.path);
    const target = absolute.replace(/^\/+/, "");
    if (target === "") throw new ExecError("redirection: bad file name");
    // World files are read-only: an overlay copy must never shadow evidence
    // (it would also make a required read impossible forever).
    if (absolute in fs || isDir(fs, {}, absolute)) throw new ExecError(`redirection: ${pipeline.redirect.path}: read-only world file`);
    const existingOverlayCount = Object.keys(overlay).length + Object.keys(overlayPatch).length;
    if (!(target in overlay) && existingOverlayCount >= MAX_OVERLAY_FILES) {
      throw new ExecError(`overlay limit reached (${MAX_OVERLAY_FILES} files)`);
    }
    if (text.length > MAX_FILE_SIZE) throw new ExecError("redirection: file exceeds 64 KB limit");
    overlayPatch[target] = text;
    events.push({ type: "TerminalOverlayWrite", host: ctx.host, path: target });
    return { output: "", cwd: cwdN, overlayPatch, events };
  }

  return { output: capOutput(text), cwd: cwdN, overlayPatch, events };
}
