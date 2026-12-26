// Unity Editor.log path resolution + tail, for the read_compile_errors tool.
//
// When the bridge assembly itself fails to compile, every in-bridge channel
// (read_console, editor_status, an in-bridge CompilationPipeline listener) is
// dead with it, and batch compile_check can't run either (the batch entry
// point lives in the same broken assembly, and Unity's per-project lock blocks
// a second instance). The ONE channel that survives is the live Editor's
// platform Editor.log — Unity writes CSxxxx diagnostics there regardless of
// bridge health. This module resolves that path per-OS (porting the logic from
// hub/src-tauri/src/config/logs.rs) and reads a bounded tail.
//
// Unity 6000.5 moved the Editor.log to a PROJECT-RELATIVE path
// (<project>/Logs/Editor.log) and stops writing to the global per-user log.
// resolveEditorLogPath() prefers the project-relative log when it exists, so
// the tool reads the authoritative log on both old (global-only) and new
// (project-relative) Unity versions without a version check.
//
// No runtime deps beyond node built-ins (mcp-server/AGENTS.md).

import { existsSync, openSync, readSync, fstatSync, closeSync, statSync, readdirSync, readFileSync } from "node:fs";
import type { Dirent } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { toolHintReference } from "./tool-hint.js";
import { extractStructuredCompilerErrors, type CompilerError } from "./compiler-errors.js";

export type UnityLogPlatform = "win32" | "darwin" | "linux";

/** Resolve the live Editor.log directory for the current platform. Mirrors
 *  hub/src-tauri/src/config/logs.rs (editor_logs_dir_*).
 *  - macOS: ~/Library/Logs/Unity
 *  - Windows: %LOCALAPPDATA%\Unity\Editor
 *  - Linux: $XDG_CONFIG_HOME/unity3d or ~/.config/unity3d
 */
export function editorLogsDir(
  platform: UnityLogPlatform = process.platform as UnityLogPlatform,
): string {
  switch (platform) {
    case "darwin":
      return join(homedir(), "Library", "Logs", "Unity");
    case "win32": {
      const local = process.env.LOCALAPPDATA;
      if (local) return join(local, "Unity", "Editor");
      // LOCALAPPDATA is effectively always set on Windows; fall back to the
      // Public user profile if it is somehow missing.
      return join(
        "C:\\Users\\Public\\AppData\\Local",
        "Unity",
        "Editor",
      );
    }
    case "linux": {
      const xdg = process.env.XDG_CONFIG_HOME;
      if (xdg) return join(xdg, "unity3d");
      return join(homedir(), ".config", "unity3d");
    }
    default:
      return join(homedir(), "Library", "Logs", "Unity");
  }
}

/** Resolve the global (per-user) Editor.log file path for the current platform. */
export function editorLogPath(
  platform: UnityLogPlatform = process.platform as UnityLogPlatform,
): string {
  return join(editorLogsDir(platform), "Editor.log");
}

/**
 * Resolve the project-relative Editor.log path Unity 6000.5+ writes
 * (`<project>/Logs/Editor.log`). Returns null when no project path is given.
 */
export function projectEditorLogPath(
  projectPath: string | null | undefined,
): string | null {
  if (!projectPath) return null;
  return join(projectPath, "Logs", "Editor.log");
}

/**
 * The rotated previous log. Unity renames the live Editor.log to
 * Editor-prev.log on every fresh launch (a new Editor start, AND a failed
 * batch spawn against an already-open project). When a live editor holds the
 * project and a batch invocation rotates the log, the live editor keeps its
 * open handle and writes to Editor-prev.log from then on, while Editor.log is
 * frozen at a tiny startup size — reading it returns "no errors" forever
 * (feedback-fable-31-07 §5).
 *
 * Returns the GLOBAL prev-log path. On Unity 6000.5+ the rotated prev log
 * lives next to the project-relative live log (`<project>/Logs/Editor-prev.log`),
 * not in the global dir — use {@link projectEditorPrevLogPath} when the
 * project-relative live log is the resolved candidate.
 */
export function editorPrevLogPath(
  platform: UnityLogPlatform = process.platform as UnityLogPlatform,
): string {
  return join(editorLogsDir(platform), "Editor-prev.log");
}

/**
 * Resolve the project-relative Editor-prev.log path Unity 6000.5+ rotates the
 * live log into (`<project>/Logs/Editor-prev.log`). Returns null when no
 * project path is given. Mirrors {@link projectEditorLogPath}: on 6000.5+ the
 * prev log follows the live log into the project's Logs dir, so the prev-log
 * fallback must read THAT file, not the stale global Editor-prev.log left over
 * from a pre-6000.5 session.
 */
export function projectEditorPrevLogPath(
  projectPath: string | null | undefined,
): string | null {
  if (!projectPath) return null;
  return join(projectPath, "Logs", "Editor-prev.log");
}

/** Outcome of resolveEditorLogPath: the chosen path plus a short machine/
 *  agent-facing reason so callers can surface WHY a non-obvious file was read
 *  (e.g. "Editor.log frozen at 2.5KB while a live editor holds the project;
 *  fell back to Editor-prev.log"). */
export interface ResolvedEditorLog {
  path: string;
  reason:
    | "project_log"
    | "global_log"
    | "global_log_fresher"
    | "prev_log_live_editor"
    | "prev_log_fallback";
}

/**
 * Pick the authoritative Editor.log to read for compile-error extraction.
 *
 * Unity 6000.5+ redirects the Editor.log to a project-relative path
 * (`<project>/Logs/Editor.log`) and stops writing to the global per-user log.
 * On those versions the global file is stale (left over from pre-6000.5
 * sessions) and reading it returns "0 errors" even when the Editor is in Safe
 * Mode with real compile errors.
 *
 * Resolution order (no version check needed — just prefer whichever log is
 * available, with the project log winning ties):
 *   1. project-relative `<project>/Logs/Editor.log` — when it exists
 *   2. global `editorLogPath()` — fallback for pre-6000.5 Unity
 *
 * When the project path is unknown (no `--project`), or the project-relative
 * log doesn't exist, the global log is used as before.
 *
 * feedback-fable-31-07 §5 — Editor-prev.log fallback. When a live editor
 * holds the project (a known `livePid` is alive) and the resolved Editor.log
 * looks frozen (implausibly small, e.g. < 4KB — the tell-tale sign of a
 * rotated log the live editor is no longer writing to), fall back to
 * Editor-prev.log, which is where the live editor keeps writing after the
 * rotation. `livePid` is optional; when absent the prev.log fallback only
 * triggers on a frozen-looking log, which is conservative.
 */
export function resolveEditorLogPath(
  projectPath: string | null | undefined,
  platform: UnityLogPlatform = process.platform as UnityLogPlatform,
  livePid?: number,
  globalLogPathOverride?: string,
): ResolvedEditorLog {
  const project = projectEditorLogPath(projectPath);
  const global = globalLogPathOverride ?? editorLogPath(platform);
  const projectExists = !!(project && existsSync(project));
  const globalExists = existsSync(global);

  // Choose the base candidate. Unity 6000.5+ writes a project-relative log
  // (<project>/Logs/Editor.log) and stops touching the global log; pre-6000.5
  // writes only the global log. Existence alone is NOT enough, though: a
  // project opened in 6000.5+ at some point leaves a STALE project-relative
  // Editor.log on disk forever, and if the same project is later opened under
  // a pre-6000.5 Unity the live editor writes the GLOBAL log while the stale
  // project log lingers. Picking the project log on existence alone then reads
  // errors from an unrelated older session (feedback-fable-04-08 §2b/§4: the
  // field report's 31 phantom CS0619s came from a project log last written at
  // 11:39 while the live editor wrote the global log at 19:36).
  //
  // When BOTH exist, prefer the FRESHEST (newest mtime). A genuinely-live
  // project log on 6000.5+ is newer than the stale global log, so the common
  // 6000.5+ case is unaffected; the fix only redirects the cross-version stale
  // case where the global log is newer.
  let candidate: string;
  let candidateReason: ResolvedEditorLog["reason"];
  if (projectExists && globalExists) {
    const projectMtime = statMtimeMs(project as string);
    const globalMtime = statMtimeMs(global);
    if (globalMtime > projectMtime) {
      candidate = global;
      candidateReason = "global_log_fresher";
    } else {
      candidate = project as string;
      candidateReason = "project_log";
    }
  } else if (projectExists) {
    candidate = project as string;
    candidateReason = "project_log";
  } else {
    candidate = global;
    candidateReason = "global_log";
  }

  // On 6000.5+ the rotated prev log lives next to the project-relative live
  // log (<project>/Logs/Editor-prev.log), not in the global dir. When the
  // resolved candidate is the project log, the prev-log fallback must read the
  // project prev log; otherwise (pre-6000.5 global candidate) fall back to the
  // global prev log as before. Reading the stale global prev log here would
  // return compile errors from an unrelated older session.
  const usingProjectLog = candidateReason === "project_log";
  const prev =
    usingProjectLog && project
      ? projectEditorPrevLogPath(projectPath) ?? editorPrevLogPath(platform)
      : editorPrevLogPath(platform);
  const prevExists = existsSync(prev);
  const candidateFrozen = isLogFrozen(candidate);

  // Strong signal: a live editor is known to hold the project AND Editor.log
  // is frozen/small. This is exactly the log-rotation scenario — a batch spawn
  // rotated Editor.log while the live editor keeps writing to Editor-prev.log.
  // Prefer Editor-prev.log when it exists.
  //
  // The frozen check is ONLY meaningful with a live PID: a machine that is not
  // currently running Unity naturally has a small stale global Editor.log and a
  // recent Editor-prev.log, which is the NORMAL state, not a rotation in
  // progress. Without a live PID we never fall back on frozen-ness alone.
  if (prevExists && livePid && livePid > 0 && candidateFrozen) {
    return { path: prev, reason: "prev_log_live_editor" };
  }
  // No live PID context: only fall back when the resolved candidate does not
  // exist at all but Editor-prev.log does (a hard missing-log case).
  if (!livePid && !existsSync(candidate) && prevExists) {
    return { path: prev, reason: "prev_log_fallback" };
  }
  return { path: candidate, reason: candidateReason };
}

/** Read a file's mtime in epoch ms, or 0 on any failure (missing/unreadable).
 *  Used to compare log freshness without throwing. */
export function statMtimeMs(path: string): number {
  try {
    return existsSync(path) ? statSync(path).mtimeMs : 0;
  } catch {
    return 0;
  }
}

/** Threshold below which Editor.log is "frozen" — a freshly-rotated log the
 *  live editor stopped writing to is typically a few hundred bytes to ~2.5KB
 *  (just the batch spawn's startup banner before it died on the project lock). */
const FROZEN_LOG_BYTES = 4096;

function isLogFrozen(path: string): boolean {
  // A frozen log is implausibly small. The real live log is usually tens of KB
  // minimum once the editor has compiled anything.
  return statSize(path) < FROZEN_LOG_BYTES;
}

function statSize(path: string): number {
  try {
    return existsSync(path) ? statSync(path).size : 0;
  } catch {
    return 0;
  }
}

/** Default tail size. Bounded so a multi-MB log can't blow up the tool
 *  response; 256KB is ample for a compile-error burst (Unity writes the
 *  diagnostics in a contiguous block near the end of the log). */
export const DEFAULT_LOG_TAIL_BYTES = 256 * 1024;

export interface ReadLogTailResult {
  /** Absolute path that was read. */
  path: string;
  /** Whether the file existed and was read. */
  exists: boolean;
  /** The tail content. Empty when the file is missing or unreadable. */
  content: string;
  /** Bytes read (content.length in UTF-8 bytes). 0 when missing. */
  bytes: number;
  /** Error message when the file existed but could not be read. */
  error?: string;
}

/**
 * Read up to `maxBytes` from the END of a file, as a UTF-8 string. Returns
 * { exists: false } when the file is absent. Never throws — read failures
 * (permissions, vanished mid-read) surface as { exists, error }.
 *
 * The tail is read by seeking to (size - maxBytes) and reading forward, so a
 * multi-MB log is not loaded in full.
 */
export function readLogTail(
  path: string,
  maxBytes: number = DEFAULT_LOG_TAIL_BYTES,
): ReadLogTailResult {
  if (!existsSync(path)) {
    return { path, exists: false, content: "", bytes: 0 };
  }
  let fd;
  try {
    fd = openSync(path, "r");
    const stat = fstatSync(fd);
    const size = stat.size;
    const readLen = Math.min(size, Math.max(0, maxBytes));
    const start = size - readLen;
    const buf = Buffer.alloc(readLen);
    // readSync may return fewer bytes than requested if the file is being
    // written concurrently; loop until the buffer is filled or we hit EOF.
    let read = 0;
    while (read < readLen) {
      // openSync's positional read overload (offset) is used so we don't rely
      // on the file pointer's current position.
      const n = readSync(fd, buf, read, readLen - read, start + read);
      if (n === 0) break;
      read += n;
    }
    return {
      path,
      exists: true,
      content: buf.subarray(0, read).toString("utf8"),
      bytes: read,
    };
  } catch (err) {
    return {
      path,
      exists: true,
      content: "",
      bytes: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // best-effort
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Stale-log detection (specs/feedback.md 2026-07-05 entry).
//
// read_compile_errors reads a tail of Editor.log. When an assembly is in a
// failed-compile state, AssetDatabase.Refresh performs an incremental no-op
// (Unity sees no import change) and never rewrites the log's error block, so
// the most recent CSxxxx block in Editor.log can be STALE — referencing an
// on-disk namespace/symbol that has already been fixed. The agent then trusts
// the stale errors as if they were current and burns cycles chasing a
// problem it already solved.
//
// Mitigation: compare the mtime of the source files cited by the parsed
// compiler errors against the mtime of Editor.log itself. If ANY cited
// source file is newer than the log (the file was edited after the log's
// most recent write), the log's most-recent error block predates the latest
// fix and the errors may no longer apply. The router attaches a
// `staleLogSuspected` flag + a recovery hint so the agent knows to force a
// recompile via reimport_package / compile_check before trusting the result.
// ---------------------------------------------------------------------------

export interface StaleLogResult {
  /** True when at least one cited source file is newer than Editor.log. */
  staleLogSuspected: boolean;
  /** Editor.log mtime in epoch ms, when readable. */
  logMtimeMs?: number;
  /**
   * Cited source files (project-relative) whose mtime is newer than the log.
   * Bounded — the agent does not need every offender, just enough to confirm
   * the diagnosis and start a recompile.
   */
  newerFiles: string[];
  /** One-line agent-facing recovery hint. Empty when not stale. */
  hint: string;
}

/** Upper bound on the number of newer files reported. The list is evidence,
 *  not an exhaustive roster — keeping it small avoids a giant payload when
 *  many files were touched together (e.g. a solution-wide rename). */
const MAX_NEWER_FILES = 5;

/**
 * A cited path without its trailing Unity locator `(line)` / `(line,col)` /
 * `(line,col,line,col)`. Only digits at the very end count: a path may have
 * parentheses of its own (`Assets/Characters (Old)/Movement.cs`), and cutting at
 * one of those names a different file or folder.
 */
function stripAssetLocator(raw: string): string {
  return raw.trim().replace(/\(\d+(?:,\d+)*\)$/, "").trim();
}

/**
 * Decide whether the Editor.log at `logPath` is likely stale relative to the
 * on-disk source files cited by the parsed compiler errors.
 *
 * The decision is conservative — it only flags staleness when ALL of:
 *   - the log file exists and has a readable mtime,
 *   - at least one cited source file resolves under `projectRoot` and exists,
 *   - that source file's mtime is strictly newer than the log's mtime.
 *
 * Returns `staleLogSuspected: false` (no hint) whenever the comparison cannot
 * be made (no project root, no log, no cited files, all cited files outside
 * the project). Never throws.
 *
 * Paths in `citedFiles` may be Unity-style asset locators
 * (`Assets/Foo.cs(10,14)`) or already-stripped paths (`Assets/Foo.cs`); this
 * helper strips a trailing `(line,col)` locator and accepts both forms.
 */
export function detectStaleLog(
  logPath: string,
  citedFiles: ReadonlyArray<string>,
  projectRoot: string | null | undefined,
): StaleLogResult {
  const empty: StaleLogResult = {
    staleLogSuspected: false,
    newerFiles: [],
    hint: "",
  };
  if (!projectRoot) return empty;

  let logMtimeMs: number | undefined;
  try {
    if (!existsSync(logPath)) return empty;
    logMtimeMs = statSync(logPath).mtimeMs;
  } catch {
    return empty;
  }
  if (logMtimeMs === undefined) return empty;

  const newerFiles: string[] = [];
  for (const raw of citedFiles) {
    if (newerFiles.length >= MAX_NEWER_FILES) break;
    if (!raw) continue;
    // Strip a trailing Unity asset locator `(line,col)` if present. The
    // structured compiler-error extractor already separates file from line,
    // but defensive stripping keeps this helper callable on raw strings too.
    const rel = stripAssetLocator(raw);
    if (!rel) continue;
    // Only inspect paths that resolve inside the project root. Editor.log
    // sometimes cites files under Library/Temp or a package cache; their
    // mtimes are not under the agent's control and would produce noise.
    const abs = join(projectRoot, rel);
    if (!abs.startsWith(projectRoot)) continue;
    let fileMtimeMs: number;
    try {
      if (!existsSync(abs)) continue;
      fileMtimeMs = statSync(abs).mtimeMs;
    } catch {
      continue;
    }
    // Strictly newer: an equal mtime means the log was rewritten at the same
    // instant the file was saved (a fresh compile just finished writing both)
    // — that is the OPPOSITE of stale, so the > keeps it out of the flag.
    if (fileMtimeMs > logMtimeMs) {
      newerFiles.push(rel);
    }
  }

  if (newerFiles.length === 0) {
    return { staleLogSuspected: false, logMtimeMs, newerFiles: [], hint: "" };
  }
  return {
    staleLogSuspected: true,
    logMtimeMs,
    newerFiles,
    hint:
      "Editor.log appears stale — at least one cited source file was edited " +
      "after the log's most recent write (Unity's incremental compiler likely " +
      "no-op'd a recompile of the broken assembly, so the error block may no " +
      "longer apply). Force a genuine recompile before trusting these errors: " +
      // specs/feedback.md 2026-08-14 (hint regression) — ONE recommended path
      // per situation, and every named tool carries its activation call via
      // toolHintReference. This used to name reimport_package/compile_check
      // while the stale-ASSEMBLY hint (and the tool description) named
      // recompile_scripts, so description and runtime hint prescribed
      // different tools for the same "force a real recompile" need.
      `call ${toolHintReference("unity_open_mcp_recompile_scripts")} for a ` +
      "deterministic force-recompile, then re-read compile errors. With the " +
      "Editor closed (or unreachable), " +
      `${toolHintReference("unity_open_mcp_compile_check")} spawns a fresh ` +
      "headless recompile instead.",
  };
}

// ---------------------------------------------------------------------------
// feedback-01-08-glm §5b — stale-ASSEMBLY detection (distinct from stale-log).
//
// The staleLog heuristic compares source-file mtimes against Editor.log's mtime
// and only runs when there are errors to cite. The field report's deeper
// complaint is that read_compile_errors reports `no_errors_found` against a
// STALE assembly: after a C# edit, AssetDatabase.Refresh no-op'd, the DLL was
// never rebuilt, and the log carries no fresh CSxxxx — so the agent believes
// the code is healthy when the running assembly predates the fix.
//
// Mitigation: compare the newest Library/ScriptAssemblies/*.dll mtime against
// every Assets/**/*.cs source mtime. If ANY source is newer than the newest
// DLL, the running assembly is stale and the healthy signal cannot be trusted.
// This runs unconditionally (even on no_errors_found), bounded by a source-scan
// cap so a huge project does not stall the read.
// ---------------------------------------------------------------------------

export interface StaleAssemblyResult {
  /** True when at least one source .cs is newer than the newest built DLL. */
  staleAssembly: boolean;
  /** Newest Library/ScriptAssemblies/*.dll mtime in epoch ms, when readable. */
  dllMtimeMs?: number;
  /** Project-relative source files newer than the newest DLL (bounded). */
  newerSources: string[];
  /** One-line agent-facing recovery hint. Empty when not stale. */
  hint: string;
}

/** Cap on the number of newer sources reported (evidence, not a roster). */
const MAX_NEWER_SOURCES = 5;
/** Cap on how many .cs files to stat before giving up the scan. A project that
 *  exceeds this likely has a fresh DLL anyway (compile times track source
 *  count); the cap protects pathological trees from stalling the read. */
const MAX_CS_SCAN = 4000;

/**
 * Decide whether the built assembly set under `<project>/Library/ScriptAssemblies`
 * is stale relative to the on-disk C# sources under `<project>/Assets`.
 *
 * Conservative: flags staleness only when ALL of:
 *   - the ScriptAssemblies dir exists and holds at least one .dll,
 *   - at least one C# source under Assets is strictly newer than the newest
 *     .dll mtime.
 * Never throws; returns a clean "not stale" on any resolution failure.
 */
/** Newest `<project>/Library/ScriptAssemblies/*.dll` mtime (epoch ms), or undefined when none is built or readable. */
export function newestScriptAssemblyMtimeMs(projectRoot: string | null | undefined): number | undefined {
  if (!projectRoot) return undefined;
  const dllDir = join(projectRoot, "Library", "ScriptAssemblies");
  try {
    if (!existsSync(dllDir)) return undefined;
    let newest = 0;
    for (const entry of readdirSync(dllDir)) {
      if (!entry.endsWith(".dll")) continue;
      const m = statSync(join(dllDir, entry)).mtimeMs;
      if (m > newest) newest = m;
    }
    return newest > 0 ? newest : undefined; // no DLLs built yet
  } catch {
    return undefined;
  }
}

export function detectStaleAssembly(projectRoot: string | null | undefined): StaleAssemblyResult {
  const empty: StaleAssemblyResult = { staleAssembly: false, newerSources: [], hint: "" };
  if (!projectRoot) return empty;
  const dllMtimeMs = newestScriptAssemblyMtimeMs(projectRoot);
  if (dllMtimeMs === undefined) return empty;

  // Scan Assets/ for .cs sources newer than the newest DLL. Walk top-down,
  // skipping Library/Temp/obj etc. (Assets/ has none of those, but be safe).
  const newerSources: string[] = [];
  let scanned = 0;
  const visit = (dir: string): void => {
    if (newerSources.length >= MAX_NEWER_SOURCES || scanned >= MAX_CS_SCAN) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (newerSources.length >= MAX_NEWER_SOURCES || scanned >= MAX_CS_SCAN) return;
      const full = join(dir, ent.name);
      if (ent.isDirectory()) {
        visit(full);
      } else if (ent.isFile() && ent.name.endsWith(".cs")) {
        scanned++;
        try {
          const m = statSync(full).mtimeMs;
          if (m > (dllMtimeMs as number)) {
            const rel = full.slice((projectRoot as string).length).replace(/^[\\/]+/, "");
            newerSources.push(rel);
          }
        } catch {
          /* file vanished mid-scan */
        }
      }
    }
  };
  try {
    visit(join(projectRoot, "Assets"));
  } catch {
    return empty;
  }

  if (newerSources.length === 0) {
    return { staleAssembly: false, dllMtimeMs, newerSources: [], hint: "" };
  }
  return {
    staleAssembly: true,
    dllMtimeMs,
    newerSources,
    hint:
      "The built assembly appears stale — at least one Assets/**/*.cs source is " +
      "newer than the newest Library/ScriptAssemblies/*.dll (Unity's incremental " +
      "compiler likely no-op'd a recompile, so the running assembly predates the " +
      "latest source). Do NOT trust a no_errors_found signal until the assembly is " +
      // feedback.md issue 6 — recompile_scripts is in the typed-editor group,
      // which is NOT default-enabled; the hint must say how to reach it, not
      // just name it, or the agent falls back to hand-rolled
      // AssetDatabase.Refresh. specs/feedback.md 2026-08-14 — the activation
      // suffix regressed once when it was hand-appended here; it now comes
      // from toolHintReference so no site can drop it.
      `rebuilt: call ${toolHintReference("unity_open_mcp_recompile_scripts")} ` +
      "to force a deterministic recompile, then re-read compile errors.",
  };
}

// ---------------------------------------------------------------------------
// specs/feedback.md 2026-08-14 — "errors that predate my edits".
//
// detectStaleLog compares each cited source's mtime against Editor.log's FILE
// mtime. That comparison cannot catch the reported case: Unity keeps appending
// to Editor.log for unrelated reasons (asset imports, shader compiles), so the
// file is fresh while the error BLOCK inside it is old. Anchoring on the block
// itself is not possible either — Unity writes no timestamp on or around a
// compile block, so there is nothing in the log to compare against.
//
// The anchor that DOES exist is the built assembly set: a cited source newer
// than the newest `Library/ScriptAssemblies/*.dll` proves no compile has
// COMPLETED since that file was edited, so the error block necessarily comes
// from an earlier compile. This is the same evidence detectStaleAssembly
// collects (it scans all of `Assets/`); this helper narrows it to the files
// the reported errors actually cite, which is what the agent is about to
// re-read.
// ---------------------------------------------------------------------------

export interface ErrorsPredateEditsResult {
  /** Cited source files (project-relative) newer than the newest built DLL. */
  files: string[];
  /** Newest `Library/ScriptAssemblies/*.dll` mtime in epoch ms. */
  dllMtimeMs: number;
}

/**
 * Decide whether the reported compiler errors predate the on-disk edits to the
 * files they cite.
 *
 * Returns `null` when the question cannot be answered (no project root, no
 * built DLL mtime, no cited file resolvable inside the project) or when every
 * cited file is older than the newest built assembly — i.e. a compile has run
 * since the edits and the errors are current. Never throws.
 */
export function detectErrorsPredatingEdits(
  citedFiles: ReadonlyArray<string>,
  projectRoot: string | null | undefined,
  dllMtimeMs: number | undefined,
): ErrorsPredateEditsResult | null {
  if (!projectRoot || dllMtimeMs === undefined) return null;

  const files: string[] = [];
  const seen = new Set<string>();
  for (const raw of citedFiles) {
    if (files.length >= MAX_NEWER_FILES) break;
    if (!raw) continue;
    const rel = stripAssetLocator(raw);
    if (!rel || seen.has(rel)) continue;
    seen.add(rel);
    const abs = join(projectRoot, rel);
    // Same containment guard as detectStaleLog: a log can cite files under
    // Library/ or a package cache whose mtimes the agent does not control.
    if (!abs.startsWith(projectRoot)) continue;
    try {
      if (!existsSync(abs)) continue;
      if (statSync(abs).mtimeMs > dllMtimeMs) files.push(rel);
    } catch {
      continue;
    }
  }

  return files.length > 0 ? { files, dllMtimeMs } : null;
}

// ---------------------------------------------------------------------------
// Historical log errors. Editor.log keeps every compile of the session (and,
// for the global log, of earlier sessions), so an error block in the tail can
// describe code that has since compiled. Unity writes no timestamp on a block,
// but it closes every script build with one line:
//
//   *** Tundra build success (0.60 seconds), 10 items updated, 1066 evaluated
//   *** Tundra build failed (2.22 seconds), 106 items updated, 1057 evaluated
//
// An error logged before a later "success" was superseded by a compile that
// built the assemblies — it predates the newest Library/ScriptAssemblies DLL.
// Only the errors after the last successful build can still be current, and of
// those, one whose cited file is gone or shorter than the cited line no longer
// matches the source; a log last written before the newest DLL predates it
// entirely. Such errors are `historical`: kept as evidence, never the verdict.
// ---------------------------------------------------------------------------

export type LogBuildOutcome = "succeeded" | "failed" | "interrupted";

/** Why a log error is historical. */
export type HistoricalReason =
  | "superseded_by_later_build"
  | "log_predates_assemblies"
  | "source_missing"
  | "source_changed";

export type HistoricalCompilerError = CompilerError & { historical: true; historicalReason: HistoricalReason };

export interface ClassifiedLogErrors {
  /** Errors after the log's last successful build whose source still matches. */
  current: CompilerError[];
  /** Errors that cannot describe the current compile, with the reason. */
  historical: HistoricalCompilerError[];
  /** Outcome of the last script build the tail records, or null when it records none. */
  lastBuild: LogBuildOutcome | null;
}

const BUILD_MARKER_RE = /\*\*\* Tundra build (success|failed|interrupted)\b/g;

/** A log last written this long before the newest DLL predates it (filesystem mtime slack). */
const LOG_PREDATES_TOLERANCE_MS = 2_000;
/** Cited sources larger than this are not read for the line check. */
const MAX_SOURCE_CHECK_BYTES = 4 * 1024 * 1024;

/** Where the last successful build line starts, and the last build's outcome. */
export function lastLogBuild(tail: string): { outcome: LogBuildOutcome | null; lastSuccessEnd: number } {
  let outcome: LogBuildOutcome | null = null;
  let lastSuccessEnd = -1;
  BUILD_MARKER_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BUILD_MARKER_RE.exec(tail)) !== null) {
    outcome = m[1] === "success" ? "succeeded" : m[1] === "failed" ? "failed" : "interrupted";
    if (outcome === "succeeded") lastSuccessEnd = m.index + m[0].length;
  }
  return { outcome, lastSuccessEnd };
}

/**
 * Split the compiler errors of a log tail into current and historical ones.
 * Pure over the tail plus filesystem reads of the cited sources (bounded).
 *
 * - `superseded_by_later_build`: logged before the last "Tundra build success".
 * - `log_predates_assemblies`: the log was last written before the newest
 *   `Library/ScriptAssemblies` DLL (`logMtimeMs` < `dllMtimeMs`).
 * - `source_missing`: the cited file under `Assets/` (or an absolute path) is gone.
 * - `source_changed`: the cited line is past the end of the current file.
 *
 * `Packages/…` paths of `file:` packages do not resolve under the project, so
 * they are only line-checked when the file exists there.
 */
export function classifyLogCompileErrors(
  tail: string,
  opts: { projectRoot?: string | null; logMtimeMs?: number; dllMtimeMs?: number } = {},
): ClassifiedLogErrors {
  const { outcome, lastSuccessEnd } = lastLogBuild(tail);
  // Extract the two segments separately: the extractor caps its list, and a
  // long history of old errors must not crowd out the current ones.
  const candidates = lastSuccessEnd >= 0 ? extractStructuredCompilerErrors(tail.slice(lastSuccessEnd)) : extractStructuredCompilerErrors(tail);
  const currentRaw = new Set(candidates.map(e => e.raw));
  const superseded = lastSuccessEnd >= 0
    ? extractStructuredCompilerErrors(tail.slice(0, lastSuccessEnd)).filter(e => !currentRaw.has(e.raw))
    : [];

  const historical: HistoricalCompilerError[] = superseded.map(e => ({ ...e, historical: true, historicalReason: "superseded_by_later_build" }));
  const logPredates = opts.logMtimeMs !== undefined && opts.dllMtimeMs !== undefined
    && opts.logMtimeMs < opts.dllMtimeMs - LOG_PREDATES_TOLERANCE_MS;
  const lineCounts = new Map<string, number | null>();
  const current: CompilerError[] = [];
  for (const error of candidates) {
    const reason: HistoricalReason | null = logPredates ? "log_predates_assemblies" : sourceMismatch(error, opts.projectRoot, lineCounts);
    if (reason) historical.push({ ...error, historical: true, historicalReason: reason });
    else current.push(error);
  }
  return { current, historical, lastBuild: outcome };
}

/** `source_missing` / `source_changed` for a cited file, or null when it still matches (or cannot be checked). */
function sourceMismatch(
  error: CompilerError,
  projectRoot: string | null | undefined,
  lineCounts: Map<string, number | null>,
): HistoricalReason | null {
  const file = error.file.trim();
  if (!file) return null;
  let abs: string;
  let missingMeansGone: boolean;
  if (isAbsolute(file)) {
    abs = file;
    missingMeansGone = true;
  } else {
    if (!projectRoot) return null;
    abs = join(projectRoot, file);
    missingMeansGone = /^Assets[\\/]/.test(file);
  }
  let lines = lineCounts.get(abs);
  if (lines === undefined) {
    lines = countSourceLines(abs);
    lineCounts.set(abs, lines);
  }
  if (lines === null) return missingMeansGone && !existsSync(abs) ? "source_missing" : null;
  return error.line > lines ? "source_changed" : null;
}

/** Line count of a source file; null when it is missing, unreadable or too large to check. */
function countSourceLines(abs: string): number | null {
  try {
    if (!existsSync(abs)) return null;
    if (statSync(abs).size > MAX_SOURCE_CHECK_BYTES) return null;
    const text = readFileSync(abs, "utf8");
    let count = 1;
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) count++;
    // A trailing newline does not open a line a diagnostic can cite.
    return text.endsWith("\n") ? count - 1 : count;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// feedback-04-08-opus §2 — log-authorship detection (distinct from stale-log
// and stale-assembly). The two existing heuristics cover "my editor wrote the
// log but the errors may be stale" (staleLogSuspected) and "my editor's DLL
// predates my source" (staleAssembly). Neither covers the inverse, more
// dangerous case: the log was written by a DIFFERENT Unity — a batch-mode run
// of a newer Unity version whose errors (e.g. an API deprecation that is only
// an error on that version) cannot occur in the live editor.
//
// Unity prints a header block at the top of Editor.log whose first lines are:
//
//   Unity Editor version:    6000.5.5f1 (d16e074b49fd)
//   Batch mode:              YES
//   Date:                    2026-08-04T08:39:08Z
//   COMMAND LINE ARGUMENTS: ...
//
// We parse that header from the tail (the tail always begins mid-log unless the
// editor just launched, but a -batchmode run writes its header near its end too
// because a batch run is short — and even when the header scrolled past the
// tail, the absence of a parseable header is itself the benign signal "this is
// a live-editor log we cannot fingerprint", so no false mismatch fires).
// ---------------------------------------------------------------------------

export interface LogAuthorship {
  /** Unity version parsed from the log header's "Unity Editor version:" line,
   *  e.g. "6000.5.5f1". null when the header was not present in the tail. */
  logUnityVersion: string | null;
  /** True when the header's "Batch mode:" line is "YES". null when absent. */
  logBatchMode: boolean | null;
  /** ISO timestamp parsed from the header's "Date:" line, when present. */
  logDate: string | null;
}

/**
 * Parse the Unity Editor.log header fields that identify WHO wrote the log.
 * Scans only the tail content already read by the tool (no extra disk I/O).
 *
 * Returns nulls (not throws) when the header lines are absent — a long-running
 * live editor's tail starts mid-log and won't contain the header, which is the
 * benign case (no version to compare against, so no false mismatch).
 */
export function parseLogAuthorship(tail: string): LogAuthorship {
  const empty: LogAuthorship = {
    logUnityVersion: null,
    logBatchMode: null,
    logDate: null,
  };
  if (!tail) return empty;

  // The header is written once per editor launch near the TOP of the log. The
  // tool reads only the tail, so for a long session the header is gone — that
  // is fine (return nulls). For a short -batchmode run the whole log fits in
  // the tail and the header is present. Match the first occurrence only.
  const versionMatch = tail.match(
    /Unity Editor version:\s*([0-9][^\s)]*)/,
  );
  const batchMatch = tail.match(/Batch mode:\s*(YES|NO)/i);
  const dateMatch = tail.match(/Date:\s*([^\r\n]+)/);

  return {
    logUnityVersion: versionMatch ? versionMatch[1].trim() : null,
    logBatchMode: batchMatch
      ? batchMatch[1].trim().toUpperCase() === "YES"
      : null,
    logDate: dateMatch ? dateMatch[1].trim() : null,
  };
}

export interface LogAuthorshipMismatch {
  /** True when the log's Unity version differs from the live bridge's. */
  versionMismatch: boolean;
  /** The version that wrote the log (from the header). */
  logUnityVersion: string | null;
  /** The live bridge's version, when known. */
  liveUnityVersion: string | null;
  /** True when the log was written by a -batchmode run (not the live editor). */
  logBatchMode: boolean | null;
  /** One-line agent-facing warning. Empty when not a mismatch. */
  hint: string;
}

/**
 * Compare the log's authorship against the live bridge's Unity version. This is
 * the cross-check feedback-04-08-opus §2 asks for: a batch run of a NEWER Unity
 * leaves a log whose errors (e.g. a deprecation that is only an error on that
 * version) cannot occur in the live editor, so surfacing them as "current"
 * sends the agent chasing ghosts (or refusing to continue) for minutes.
 *
 * Two cheap signals, both from data already at hand:
 *   - the log's "Unity Editor version:" vs the live bridge unityVersion
 *   - the log's "Batch mode:" flag (a batch run is never the live editor)
 *
 * Conservative: only flags a mismatch when BOTH the log version parsed AND a
 * live version is known, AND they differ. A null log version (header scrolled
 * past the tail) never fires — there is nothing to compare. When the log is a
 * batch run but the versions agree, we surface the batch-mode flag WITHOUT
 * calling it a mismatch (the agent still benefits from knowing it is a batch
 * log). The router decides how to fold this into the response.
 */
export function compareLogAuthorship(
  authorship: LogAuthorship,
  liveUnityVersion: string | null | undefined,
): LogAuthorshipMismatch {
  const logUnityVersion = authorship.logUnityVersion;
  const logBatchMode = authorship.logBatchMode;
  const live = liveUnityVersion ?? null;

  const versionMismatch =
    logUnityVersion !== null && live !== null && logUnityVersion !== live;

  if (versionMismatch) {
    return {
      versionMismatch: true,
      logUnityVersion,
      liveUnityVersion: live,
      logBatchMode,
      hint:
        `Editor.log was written by Unity ${logUnityVersion}` +
        (logBatchMode ? " (batch mode)" : "") +
        ` but the live editor is ${live}. The errors below CANNOT all occur ` +
        `in the live editor — do NOT treat a compile_failed signal from this ` +
        `log as current. A different Unity wrote it` +
        (logBatchMode ? " (likely a headless -batchmode run)" : "") +
        `. If the live editor is healthy, these errors do not apply.`,
    };
  }

  // No version mismatch, but still surface a batch-mode log so the agent knows
  // the errors are from a headless run, not the interactive editor. This is
  // informational (hint present, versionMismatch false) — the router emits the
  // fields without the "do not trust" framing.
  if (logBatchMode === true) {
    return {
      versionMismatch: false,
      logUnityVersion,
      liveUnityVersion: live,
      logBatchMode,
      hint:
        `Editor.log was written by a -batchmode Unity run` +
        (logUnityVersion ? ` (${logUnityVersion})` : "") +
        (live ? `, not the live editor (${live})` : "") +
        `. The errors are real for that run; confirm they still apply to the ` +
        `live editor before acting.`,
    };
  }

  return {
    versionMismatch: false,
    logUnityVersion,
    liveUnityVersion: live,
    logBatchMode,
    hint: "",
  };
}
