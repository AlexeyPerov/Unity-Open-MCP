import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, openSync, closeSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  editorLogsDir,
  editorLogPath,
  editorPrevLogPath,
  projectEditorLogPath,
  projectEditorPrevLogPath,
  resolveEditorLogPath,
  readLogTail,
  detectStaleLog,
  detectStaleAssembly,
  detectErrorsPredatingEdits,
  parseLogAuthorship,
  compareLogAuthorship,
  classifyLogCompileErrors,
  lastLogBuild,
  DEFAULT_LOG_TAIL_BYTES,
} from "./unity-log.js";

// ---------------------------------------------------------------------------
// editorLogsDir / editorLogPath — platform branches
// ---------------------------------------------------------------------------

test("editorLogsDir resolves the macOS Unity logs folder", () => {
  const dir = editorLogsDir("darwin");
  assert.ok(dir.endsWith(join("Library", "Logs", "Unity")), dir);
});

test("editorLogsDir resolves the Windows Unity Editor folder via LOCALAPPDATA", () => {
  const saved = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = "C:\\Users\\test\\AppData\\Local";
  try {
    const dir = editorLogsDir("win32");
    assert.equal(
      dir,
      join("C:\\Users\\test\\AppData\\Local", "Unity", "Editor"),
    );
  } finally {
    process.env.LOCALAPPDATA = saved;
  }
});

test("editorLogsDir resolves the Linux unity3d folder via XDG_CONFIG_HOME", () => {
  const saved = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = "/home/test/.config";
  try {
    const dir = editorLogsDir("linux");
    assert.equal(dir, join("/home/test/.config", "unity3d"));
  } finally {
    delete process.env.XDG_CONFIG_HOME;
    if (saved !== undefined) process.env.XDG_CONFIG_HOME = saved;
  }
});

test("editorLogPath appends Editor.log to the resolved dir", () => {
  assert.ok(editorLogPath("darwin").endsWith("Editor.log"));
  assert.ok(editorLogPath("darwin").endsWith(join("Unity", "Editor.log")));
});

// ---------------------------------------------------------------------------
// projectEditorLogPath / resolveEditorLogPath — Unity 6000.5+ project log
// ---------------------------------------------------------------------------

test("projectEditorLogPath resolves <project>/Logs/Editor.log", () => {
  const p = projectEditorLogPath("/Users/me/MyProject");
  assert.equal(p, join("/Users/me/MyProject", "Logs", "Editor.log"));
});

test("projectEditorLogPath returns null when projectPath is null/undefined/empty", () => {
  assert.equal(projectEditorLogPath(null), null);
  assert.equal(projectEditorLogPath(undefined), null);
  assert.equal(projectEditorLogPath(""), null);
});

test("resolveEditorLogPath prefers the project-relative log when it exists", () => {
  // Create a fake project with a Logs/Editor.log; the resolver must pick it
  // over the global log. The project log is large enough (>4KB) to not look
  // frozen, so the prev.log fallback must NOT trigger.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  writeFileSync(join(project, "Logs", "Editor.log"), "x".repeat(8192));

  const resolved = resolveEditorLogPath(project, "darwin");
  assert.equal(resolved.path, join(project, "Logs", "Editor.log"));
  assert.equal(resolved.reason, "project_log");
});

// feedback-fable-04-08 §2b/§4 — when BOTH the project log and the global log
// exist, the resolver must pick the FRESHEST. A project opened in 6000.5+ at
// some point leaves a stale <project>/Logs/Editor.log on disk; re-opening it
// under a pre-6000.5 Unity makes the live editor write the GLOBAL log while
// the project log lingers. Existence-only resolution read the stale project
// log and surfaced hours-old phantom errors as the current state.
test("resolveEditorLogPath picks the GLOBAL log when it is fresher than the project log", () => {
  // Both logs exist. The project log is OLDER (stale, from a prior 6000.5
  // session); the global log is NEWER (the live pre-6000.5 editor). The
  // resolver must prefer the global log and report global_log_fresher.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  const globalDir = mkdtempSync(join(tmpdir(), "global-"));
  mkdirSync(join(project, "Logs"));
  const projectLog = join(project, "Logs", "Editor.log");
  const globalLog = join(globalDir, "Editor.log");
  writeFileSync(projectLog, "x".repeat(8192));
  writeFileSync(globalLog, "y".repeat(8192));
  // project log mtime = t=1000, global log mtime = t=2000.
  utimesSync(projectLog, new Date(1000_000), new Date(1000_000));
  utimesSync(globalLog, new Date(2000_000), new Date(2000_000));

  const resolved = resolveEditorLogPath(project, "darwin", undefined, globalLog);
  assert.equal(resolved.path, globalLog);
  assert.equal(resolved.reason, "global_log_fresher");
});

test("resolveEditorLogPath keeps the PROJECT log when it is fresher than the global log", () => {
  // Both logs exist; the project log is NEWER (the common 6000.5+ case where
  // the live editor writes the project log). The resolver must keep it and
  // NOT downgrade to the global log.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  const globalDir = mkdtempSync(join(tmpdir(), "global-"));
  mkdirSync(join(project, "Logs"));
  const projectLog = join(project, "Logs", "Editor.log");
  const globalLog = join(globalDir, "Editor.log");
  writeFileSync(projectLog, "x".repeat(8192));
  writeFileSync(globalLog, "y".repeat(8192));
  // project log mtime = t=2000, global log mtime = t=1000.
  utimesSync(projectLog, new Date(2000_000), new Date(2000_000));
  utimesSync(globalLog, new Date(1000_000), new Date(1000_000));

  const resolved = resolveEditorLogPath(project, "darwin", undefined, globalLog);
  assert.equal(resolved.path, projectLog);
  assert.equal(resolved.reason, "project_log");
});

test("resolveEditorLogPath falls back to the global log when the project log is absent", () => {
  // A project dir with no Logs/Editor.log → resolver returns the global path.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  // No Logs/ folder created → project log does not exist.
  const resolved = resolveEditorLogPath(project, "darwin");
  assert.equal(resolved.path, editorLogPath("darwin"));
  assert.equal(resolved.reason, "global_log");
});

test("resolveEditorLogPath falls back to the global log when projectPath is null", () => {
  // No project context (e.g. the tool was called without --project) → global.
  const resolved = resolveEditorLogPath(null, "darwin");
  assert.equal(resolved.path, editorLogPath("darwin"));
  assert.equal(resolved.reason, "global_log");
});

// feedback-fable-31-07 §5 — Editor-prev.log fallback when the resolved log is
// frozen and a live editor holds the project (the log-rotation scenario: a
// batch spawn rotated Editor.log while the live editor keeps writing to
// Editor-prev.log).
//
// These tests pin the live-PID + frozen branch without depending on the host
// machine's real global Editor.log state (which varies by whether Unity ran
// recently). They use a large (non-frozen) project log for the normal case and
// verify the structured {path, reason} return shape.
test("resolveEditorLogPath returns the project log (not prev.log) when it is non-frozen even with a live editor PID", () => {
  // A healthy, large project log is the authoritative log regardless of PID —
  // the frozen/rotation fallback must NOT trigger.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  writeFileSync(join(project, "Logs", "Editor.log"), "x".repeat(8192));
  const resolved = resolveEditorLogPath(project, "darwin", process.pid);
  assert.equal(resolved.path, join(project, "Logs", "Editor.log"));
  assert.equal(resolved.reason, "project_log");
});

test("projectEditorPrevLogPath resolves <project>/Logs/Editor-prev.log", () => {
  // Mirrors projectEditorLogPath: on 6000.5+ the rotated prev log follows the
  // live log into the project's Logs dir.
  const p = projectEditorPrevLogPath("/Users/me/MyProject");
  assert.equal(p, join("/Users/me/MyProject", "Logs", "Editor-prev.log"));
});

test("projectEditorPrevLogPath returns null when projectPath is null/undefined/empty", () => {
  assert.equal(projectEditorPrevLogPath(null), null);
  assert.equal(projectEditorPrevLogPath(undefined), null);
  assert.equal(projectEditorPrevLogPath(""), null);
});

test("resolveEditorLogPath prefers the PROJECT prev.log (not the global prev.log) on 6000.5+ rotation", () => {
  // The log-rotation scenario: a frozen project-relative Editor.log (<4KB) +
  // a live PID + a project-relative Editor-prev.log the live editor keeps
  // writing to. The fallback MUST read the PROJECT prev log, not the stale
  // global Editor-prev.log from a pre-6000.5 session. Without the project-prev
  // fix the resolver would return the global prev path and read errors from an
  // unrelated older session.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  // Frozen live log (tiny) + a large project prev log.
  writeFileSync(join(project, "Logs", "Editor.log"), "x".repeat(100));
  writeFileSync(join(project, "Logs", "Editor-prev.log"), "y".repeat(8192));

  const resolved = resolveEditorLogPath(project, "darwin", process.pid);
  assert.equal(resolved.reason, "prev_log_live_editor");
  assert.equal(
    resolved.path,
    join(project, "Logs", "Editor-prev.log"),
    "must read the PROJECT prev log, not the global one",
  );
  assert.notEqual(resolved.path, editorPrevLogPath("darwin"));
});

test("resolveEditorLogPath falls back to the global prev.log when the candidate is the global log", () => {
  // Pre-6000.5 case: no project log exists, so the candidate is the global
  // log. The prev-log fallback must then use the GLOBAL prev log (the project
  // prev path does not apply). We cannot easily synthesize a frozen global log
  // on disk here, so this test pins only the project/global dichotomy by
  // confirming a non-project candidate never resolves to a project prev path.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  // No Logs/Editor.log → candidate is global.
  const resolved = resolveEditorLogPath(project, "darwin");
  assert.notEqual(resolved.reason, "project_log");
});

test("resolveEditorLogPath returns a structured {path, reason} object", () => {
  // Sanity: the resolver returns an object (not a bare string) so callers can
  // surface the chosen-file reason.
  const resolved = resolveEditorLogPath(null, "darwin");
  assert.equal(typeof resolved, "object");
  assert.ok("path" in resolved && "reason" in resolved);
});

// ---------------------------------------------------------------------------
// readLogTail
// ---------------------------------------------------------------------------

test("readLogTail returns exists:false when the file is absent", () => {
  const result = readLogTail(join(mkdtempSync(join(tmpdir(), "ul-")), "nope.log"));
  assert.equal(result.exists, false);
  assert.equal(result.content, "");
  assert.equal(result.bytes, 0);
  assert.equal(result.error, undefined);
});

test("readLogTail reads a small file in full", () => {
  const dir = mkdtempSync(join(tmpdir(), "ul-"));
  const path = join(dir, "Editor.log");
  const content = "hello unity editor log\n";
  writeFileSync(path, content);

  const result = readLogTail(path);
  assert.equal(result.exists, true);
  assert.equal(result.content, content);
  assert.equal(result.bytes, Buffer.byteLength(content));
  assert.equal(result.error, undefined);
});

test("readLogTail returns only the last maxBytes of a large file", () => {
  const dir = mkdtempSync(join(tmpdir(), "ul-"));
  const path = join(dir, "Editor.log");
  // Write 3KB of A's then 1KB of B's; tail of 1KB must be all B's.
  const head = "A".repeat(3 * 1024);
  const tail = "B".repeat(1024);
  writeFileSync(path, head + tail);

  const result = readLogTail(path, 1024);
  assert.equal(result.exists, true);
  assert.equal(result.bytes, 1024);
  assert.equal(result.content, tail);
});

test("readLogTail caps at DEFAULT_LOG_TAIL_BYTES by default", () => {
  const dir = mkdtempSync(join(tmpdir(), "ul-"));
  const path = join(dir, "Editor.log");
  // Make a file bigger than the default tail and confirm we never read more.
  const huge = "X".repeat(DEFAULT_LOG_TAIL_BYTES + 4096);
  writeFileSync(path, huge);

  const result = readLogTail(path);
  assert.ok(result.bytes <= DEFAULT_LOG_TAIL_BYTES);
  assert.equal(result.bytes, DEFAULT_LOG_TAIL_BYTES);
});

test("readLogTail handles a file that is smaller than maxBytes", () => {
  const dir = mkdtempSync(join(tmpdir(), "ul-"));
  const path = join(dir, "Editor.log");
  writeFileSync(path, "tiny");
  const result = readLogTail(path, 1024 * 1024);
  assert.equal(result.content, "tiny");
  assert.equal(result.bytes, 4);
});

test("readLogTail surfaces a read error without throwing", () => {
  // Open a directory as if it were a file — readSync will fail. The function
  // must catch and return error rather than throw.
  const dir = mkdtempSync(join(tmpdir(), "ul-"));
  // Opening a directory with 'r' succeeds on POSIX, but readSync into a
  // Buffer fails with EISDIR. Verify the error path is taken.
  // Pre-create a path that exists but is a directory:
  const result = readLogTail(dir);
  // Either it reads nothing (bytes 0) or returns an error; either way, no throw.
  assert.ok(result.exists === true);
  assert.equal(result.content, "");
});

// ---------------------------------------------------------------------------
// detectStaleLog — specs/feedback.md 2026-07-05 entry
//
// When an assembly is stuck in a failed-compile state, AssetDatabase.Refresh
// no-ops and the most-recent CSxxxx block in Editor.log can reference on-disk
// source that has ALREADY been fixed. detectStaleLog compares each cited
// source file's mtime against the log's mtime and flags staleness when any
// source file is newer than the log.
// ---------------------------------------------------------------------------

// Helper: set a file's mtime/atime to a specific epoch-second value. Used to
// synthesize the "log older than source" / "log newer than source" cases
// deterministically without racing real wall-clock writes.
function setMtime(path: string, epochSeconds: number): void {
  const t = new Date(epochSeconds * 1000);
  utimesSync(path, t, t);
}

test("detectStaleLog flags staleness when a cited source file is newer than the log", () => {
  // Real-shaped scenario: the log was written at t=1000, but the agent edited
  // Assets/Scripts/Foo.cs at t=2000 (after fixing the namespace the log still
  // complains about). The log's error block is stale.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  mkdirSync(join(project, "Assets", "Scripts"), { recursive: true });
  const logPath = join(project, "Logs", "Editor.log");
  const srcPath = join(project, "Assets", "Scripts", "Foo.cs");
  writeFileSync(logPath, "log content");
  writeFileSync(srcPath, "namespace Fixed {}");
  setMtime(logPath, 1000);
  setMtime(srcPath, 2000);

  const result = detectStaleLog(logPath, ["Assets/Scripts/Foo.cs"], project);
  assert.equal(result.staleLogSuspected, true);
  assert.equal(result.newerFiles.length, 1);
  assert.equal(result.newerFiles[0], "Assets/Scripts/Foo.cs");
  assert.ok(result.hint.length > 0, "stale result must carry a recovery hint");
  assert.ok(result.logMtimeMs !== undefined);
});

test("detectStaleLog returns not-stale when the log is newer than every cited source", () => {
  // Log written AFTER the latest source edit → a fresh compile just wrote the
  // log; the error block is current. Must NOT flag staleness.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  mkdirSync(join(project, "Assets", "Scripts"), { recursive: true });
  const logPath = join(project, "Logs", "Editor.log");
  const srcPath = join(project, "Assets", "Scripts", "Foo.cs");
  writeFileSync(logPath, "fresh log content");
  writeFileSync(srcPath, "namespace Still.Broken {}");
  setMtime(srcPath, 1000);
  setMtime(logPath, 2000);

  const result = detectStaleLog(logPath, ["Assets/Scripts/Foo.cs"], project);
  assert.equal(result.staleLogSuspected, false);
  assert.equal(result.newerFiles.length, 0);
  assert.equal(result.hint, "");
});

test("detectStaleLog treats equal mtimes as NOT stale (fresh compile wrote both)", () => {
  // Edge case: source and log share the same mtime (a compile just finished
  // and rewrote both in the same second). Equal is the OPPOSITE of stale, so
  // the > comparison must keep it out of the flag.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  mkdirSync(join(project, "Assets"), { recursive: true });
  const logPath = join(project, "Logs", "Editor.log");
  const srcPath = join(project, "Assets", "Foo.cs");
  writeFileSync(logPath, "x");
  writeFileSync(srcPath, "x");
  setMtime(logPath, 1500);
  setMtime(srcPath, 1500);

  const result = detectStaleLog(logPath, ["Assets/Foo.cs"], project);
  assert.equal(result.staleLogSuspected, false);
});

test("detectStaleLog accepts Unity asset locators (path with trailing (line,col))", () => {
  // The structured compiler-error extractor separates file from line, but the
  // helper must also tolerate raw asset locators like Assets/Foo.cs(10,14).
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  mkdirSync(join(project, "Assets"), { recursive: true });
  const logPath = join(project, "Logs", "Editor.log");
  const srcPath = join(project, "Assets", "Foo.cs");
  writeFileSync(logPath, "x");
  writeFileSync(srcPath, "x");
  setMtime(logPath, 1000);
  setMtime(srcPath, 2000);

  const result = detectStaleLog(logPath, ["Assets/Foo.cs(10,14)"], project);
  assert.equal(result.staleLogSuspected, true);
  assert.equal(result.newerFiles[0], "Assets/Foo.cs");
});

test("staleness checks compare the cited file itself when its path has parentheses", () => {
  const edited = "Assets/Enemies (Old)/Ai.cs", untouched = "Assets/Characters (Old)/Movement(2).cs";
  const project = classifyProject({ [edited]: "x", [untouched]: "x", "Assets/Characters/New.cs": "x", "Editor.log": "x" });
  const logPath = join(project, "Editor.log");
  setMtime(logPath, 1000);
  setMtime(join(project, untouched), 500);
  setMtime(join(project, edited), 2000);
  // The sibling a cut at "(" would name was touched after the log.
  setMtime(join(project, "Assets/Characters"), 2000);

  for (const locator of ["", "(10)", "(10,14)", "(10,5,12,7)"]) {
    const stale = (file: string) => detectStaleLog(logPath, [file + locator], project).newerFiles;
    const predating = (file: string) => detectErrorsPredatingEdits([file + locator], project, 1000_000)?.files ?? [];
    for (const check of [stale, predating]) {
      assert.deepEqual(check(untouched), [], `current error, locator '${locator}'`);
      assert.deepEqual(check(edited), [edited], `edited file, locator '${locator}'`);
    }
  }
});

test("detectStaleLog ignores cited files that don't exist on disk", () => {
  // A cited file the agent already deleted (or that lived in a package cache
  // the helper can't see) must not crash or falsely flag — skip it.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  const logPath = join(project, "Logs", "Editor.log");
  writeFileSync(logPath, "x");
  setMtime(logPath, 1000);

  const result = detectStaleLog(logPath, ["Assets/Gone.cs"], project);
  assert.equal(result.staleLogSuspected, false);
  assert.equal(result.newerFiles.length, 0);
});

test("detectStaleLog ignores cited files that resolve outside the project root", () => {
  // Editor.log sometimes cites paths under Library/Temp or a package cache.
  // Their mtimes aren't under the agent's control and would produce noise, so
  // they must be excluded from the comparison.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  const logPath = join(project, "Logs", "Editor.log");
  writeFileSync(logPath, "x");
  setMtime(logPath, 1000);

  // An absolute path and a path-traversal attempt both resolve outside the
  // project root and must be skipped.
  const result = detectStaleLog(
    logPath,
    ["/etc/passwd", "../outside/Foo.cs", "Library/Temp/foo.cs"],
    project,
  );
  assert.equal(result.staleLogSuspected, false);
});

test("detectStaleLog returns not-stale when no project root is supplied", () => {
  // No --project context (the tool was called without it) → cannot resolve
  // cited files; degrade gracefully to "not stale" rather than guessing.
  const logPath = "/dev/null/Foo.log";
  const result = detectStaleLog(logPath, ["Assets/Foo.cs"], null);
  assert.equal(result.staleLogSuspected, false);
  assert.equal(result.newerFiles.length, 0);
  assert.equal(result.hint, "");
});

test("detectStaleLog returns not-stale when the log file doesn't exist", () => {
  // Missing log (no Unity session, or the path resolved to a global log that
  // isn't there) → no mtime to compare; cannot flag staleness.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  const result = detectStaleLog(
    join(project, "Logs", "Missing.log"),
    ["Assets/Foo.cs"],
    project,
  );
  assert.equal(result.staleLogSuspected, false);
});

test("detectStaleLog bounds newerFiles at 5 entries", () => {
  // A solution-wide rename can touch dozens of files at once. The list is
  // evidence, not an exhaustive roster — bounding it keeps the payload small.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Logs"));
  mkdirSync(join(project, "Assets", "Scripts"), { recursive: true });
  const logPath = join(project, "Logs", "Editor.log");
  writeFileSync(logPath, "x");
  setMtime(logPath, 1000);
  const cited: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rel = `Assets/Scripts/File${i}.cs`;
    const abs = join(project, rel);
    writeFileSync(abs, "x");
    setMtime(abs, 2000 + i);
    cited.push(rel);
  }

  const result = detectStaleLog(logPath, cited, project);
  assert.equal(result.staleLogSuspected, true);
  assert.ok(result.newerFiles.length <= 5, "newerFiles must be bounded");
});

// ---------------------------------------------------------------------------
// detectStaleAssembly — feedback-01-08-glm §5b. Distinct from stale-log: this
// signals that the BUILT assembly predates the latest C# source, so a
// no_errors_found signal cannot be trusted until the assembly is rebuilt.
// ---------------------------------------------------------------------------

test("detectStaleAssembly flags staleness when a source .cs is newer than the newest DLL", () => {
  // Real scenario: the newest DLL was built at t=1000, but the agent edited
  // Assets/Scripts/Foo.cs at t=2000 (after a Refresh that no-op'd). The running
  // assembly is stale; a no_errors_found signal would be misleading.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Library", "ScriptAssemblies"), { recursive: true });
  mkdirSync(join(project, "Assets", "Scripts"), { recursive: true });
  writeFileSync(join(project, "Library", "ScriptAssemblies", "Assembly-CSharp.dll"), "dll");
  writeFileSync(join(project, "Library", "ScriptAssemblies", "Game.dll"), "dll");
  setMtime(join(project, "Library", "ScriptAssemblies", "Assembly-CSharp.dll"), 1000);
  setMtime(join(project, "Library", "ScriptAssemblies", "Game.dll"), 1000);
  const src = join(project, "Assets", "Scripts", "Foo.cs");
  writeFileSync(src, "namespace Fixed {}");
  setMtime(src, 2000);

  const result = detectStaleAssembly(project);
  assert.equal(result.staleAssembly, true);
  assert.ok((result.newerSources ?? []).length >= 1);
  assert.ok(result.hint.length > 0, "stale assembly must carry a recovery hint");
  assert.ok(result.dllMtimeMs !== undefined);
});

test("detectStaleAssembly returns not-stale when every source is older than the newest DLL", () => {
  // Newest DLL built at t=2000 AFTER the last source edit at t=1000 → a fresh
  // compile just wrote the DLL; the healthy signal is trustworthy.
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Library", "ScriptAssemblies"), { recursive: true });
  mkdirSync(join(project, "Assets", "Scripts"), { recursive: true });
  writeFileSync(join(project, "Library", "ScriptAssemblies", "Game.dll"), "dll");
  setMtime(join(project, "Library", "ScriptAssemblies", "Game.dll"), 2000);
  const src = join(project, "Assets", "Scripts", "Foo.cs");
  writeFileSync(src, "x");
  setMtime(src, 1000);

  const result = detectStaleAssembly(project);
  assert.equal(result.staleAssembly, false);
  assert.deepEqual(result.newerSources, []);
});

test("detectStaleAssembly returns not-stale when Library/ScriptAssemblies is absent", () => {
  // No DLLs built yet — cannot judge staleness, so do not flag it (avoids a
  // false positive on a project that has never compiled).
  const project = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(project, "Assets", "Scripts"), { recursive: true });
  writeFileSync(join(project, "Assets", "Scripts", "Foo.cs"), "x");

  const result = detectStaleAssembly(project);
  assert.equal(result.staleAssembly, false);
});

test("detectStaleAssembly returns not-stale when no project root is supplied", () => {
  assert.equal(detectStaleAssembly(null).staleAssembly, false);
  assert.equal(detectStaleAssembly(undefined).staleAssembly, false);
});

// ---------------------------------------------------------------------------
// parseLogAuthorship / compareLogAuthorship — feedback-04-08-opus §2
// ---------------------------------------------------------------------------

test("parseLogAuthorship extracts version / batch mode / date from a Unity log header", () => {
  const tail = [
    "Unity Editor version:    6000.5.5f1 (d16e074b49fd)",
    "Batch mode:              YES",
    "Date:                     2026-08-04T08:39:08Z",
    "COMMAND LINE ARGUMENTS: -batchmode -quit -projectPath /x",
    "",
    "Assets/Foo.cs(10,14): error CS0246: ...",
  ].join("\n");
  const a = parseLogAuthorship(tail);
  assert.equal(a.logUnityVersion, "6000.5.5f1");
  assert.equal(a.logBatchMode, true);
  assert.equal(a.logDate, "2026-08-04T08:39:08Z");
});

test("parseLogAuthorship returns nulls when the header scrolled past the tail", () => {
  // A long-running live editor's tail starts mid-log and has no header. This is
  // the benign case — no version to compare against, so no false mismatch fires.
  const tail = [
    "[some mid-session log line]",
    "Assets/Foo.cs(10,14): error CS0246: ...",
  ].join("\n");
  const a = parseLogAuthorship(tail);
  assert.equal(a.logUnityVersion, null);
  assert.equal(a.logBatchMode, null);
  assert.equal(a.logDate, null);
});

test("parseLogAuthorship handles Batch mode: NO", () => {
  const tail = "Unity Editor version: 6000.0.80f1\nBatch mode: NO\nDate: 2026-08-04T10:00:00Z";
  const a = parseLogAuthorship(tail);
  assert.equal(a.logUnityVersion, "6000.0.80f1");
  assert.equal(a.logBatchMode, false);
});

test("compareLogAuthorship flags a version mismatch (batch run of a newer Unity)", () => {
  const a = parseLogAuthorship(
    "Unity Editor version: 6000.5.5f1\nBatch mode: YES\nDate: 2026-08-04T08:39:08Z",
  );
  const r = compareLogAuthorship(a, "6000.0.80f1");
  assert.equal(r.versionMismatch, true);
  assert.equal(r.logUnityVersion, "6000.5.5f1");
  assert.equal(r.liveUnityVersion, "6000.0.80f1");
  assert.equal(r.logBatchMode, true);
  assert.ok(r.hint.includes("6000.5.5f1"), "hint names the log's version");
  assert.ok(r.hint.includes("6000.0.80f1"), "hint names the live version");
  assert.ok(r.hint.includes("do NOT"), "hint warns not to trust the errors");
});

test("compareLogAuthorship surfaces a batch-mode log without a version mismatch", () => {
  // Same version, but a -batchmode run — the agent benefits from knowing the
  // errors are from a headless run, not the interactive editor.
  const a = parseLogAuthorship(
    "Unity Editor version: 6000.0.80f1\nBatch mode: YES\nDate: 2026-08-04T08:39:08Z",
  );
  const r = compareLogAuthorship(a, "6000.0.80f1");
  assert.equal(r.versionMismatch, false);
  assert.equal(r.logBatchMode, true);
  assert.ok(r.hint.includes("batchmode"), "hint mentions batch mode");
});

test("compareLogAuthorship stays silent when versions agree and not batch", () => {
  const a = parseLogAuthorship(
    "Unity Editor version: 6000.0.80f1\nBatch mode: NO\nDate: 2026-08-04T10:00:00Z",
  );
  const r = compareLogAuthorship(a, "6000.0.80f1");
  assert.equal(r.versionMismatch, false);
  assert.equal(r.hint, "");
});

test("compareLogAuthorship does not flag a mismatch when no live version is known", () => {
  // No live bridge / no lock → nothing to compare against. A log version alone
  // must not fire a false mismatch (the live editor might be the same version).
  const a = parseLogAuthorship(
    "Unity Editor version: 6000.5.5f1\nBatch mode: YES\nDate: 2026-08-04T08:39:08Z",
  );
  const r = compareLogAuthorship(a, null);
  assert.equal(r.versionMismatch, false);
  assert.equal(r.liveUnityVersion, null);
  // batch-mode hint still surfaces so the agent knows it's a headless log
  assert.ok(r.hint.includes("batchmode"));
});

// ---------------------------------------------------------------------------
// Historical log errors — an error block superseded by a later successful
// build, a log older than the newest built assembly, or a cited file/line that
// no longer exists never drives the verdict.
// ---------------------------------------------------------------------------

function classifyProject(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "uomcp-classify-"));
  for (const [rel, text] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, text);
  }
  return root;
}

const TEN_LINES = "// line\n".repeat(10);

test("lastLogBuild reads the last Tundra build outcome", () => {
  assert.deepEqual(lastLogBuild("nothing here").outcome, null);
  const tail = "*** Tundra build failed (2.22 seconds), 106 items updated\nx\n*** Tundra build success (0.60 seconds), 10 items updated\n";
  const result = lastLogBuild(tail);
  assert.equal(result.outcome, "succeeded");
  assert.ok(result.lastSuccessEnd > tail.indexOf("success"));
  assert.equal(lastLogBuild("*** Tundra build success (1 s)\n*** Tundra build interrupted (0.4 s)\n").outcome, "interrupted");
});

test("classifyLogCompileErrors marks errors before a later successful build as superseded", () => {
  const root = classifyProject({ "Assets/Old.cs": TEN_LINES, "Assets/New.cs": TEN_LINES });
  const tail =
    "Assets/Old.cs(4,2): error CS0102: The type already contains a definition for 'X'\n" +
    "*** Tundra build failed (1.0 seconds), 4 items updated, 1057 evaluated\n" +
    "Assets/Old.cs(4,2): error CS0102: The type already contains a definition for 'X'\n" +
    "*** Tundra build success (0.6 seconds), 10 items updated, 1057 evaluated\n" +
    "Reloading assemblies after finishing script compilation.\n" +
    "Assets/New.cs(2,1): error CS1002: ; expected\n" +
    "*** Tundra build failed (0.7 seconds), 3 items updated, 1057 evaluated\n";
  const result = classifyLogCompileErrors(tail, { projectRoot: root });
  assert.equal(result.lastBuild, "failed");
  assert.deepEqual(result.current.map(e => e.file), ["Assets/New.cs"]);
  assert.equal(result.historical.length, 1);
  assert.equal(result.historical[0].file, "Assets/Old.cs");
  assert.equal(result.historical[0].historical, true);
  assert.equal(result.historical[0].historicalReason, "superseded_by_later_build");
});

test("classifyLogCompileErrors marks every error of a log older than the newest built assembly", () => {
  const root = classifyProject({ "Assets/A.cs": TEN_LINES });
  const result = classifyLogCompileErrors("Assets/A.cs(3,1): error CS0246: missing type\n", {
    projectRoot: root, logMtimeMs: 1_000_000, dllMtimeMs: 2_000_000,
  });
  assert.equal(result.current.length, 0);
  assert.equal(result.historical[0].historicalReason, "log_predates_assemblies");
  // A log written after the newest DLL keeps the error current.
  const fresh = classifyLogCompileErrors("Assets/A.cs(3,1): error CS0246: missing type\n", {
    projectRoot: root, logMtimeMs: 2_000_000, dllMtimeMs: 1_999_500,
  });
  assert.equal(fresh.current.length, 1);
});

test("classifyLogCompileErrors marks a cited file/line that no longer matches the source", () => {
  const root = classifyProject({ "Assets/Short.cs": "class Short {}\n", "Assets/Long.cs": TEN_LINES });
  const tail =
    "Assets/Short.cs(246,54): error CS0102: duplicate definition\n" +
    "Assets/Gone.cs(3,1): error CS0103: name does not exist\n" +
    "/nonexistent-uomcp/abs/Gone.cs(3,1): error CS0103: name does not exist\n" +
    "Assets/Long.cs(10,1): error CS1002: ; expected\n" +
    "Packages/com.example.local/Runtime/X.cs(5,1): error CS0246: missing type\n";
  const result = classifyLogCompileErrors(tail, { projectRoot: root });
  const reasons = Object.fromEntries(result.historical.map(e => [e.file, e.historicalReason]));
  assert.equal(reasons["Assets/Short.cs"], "source_changed");
  assert.equal(reasons["Assets/Gone.cs"], "source_missing");
  assert.equal(reasons["/nonexistent-uomcp/abs/Gone.cs"], "source_missing");
  // The last line of the file still matches; a file: package path that does
  // not resolve under the project cannot be checked and stays current.
  assert.deepEqual(result.current.map(e => e.file).sort(), ["Assets/Long.cs", "Packages/com.example.local/Runtime/X.cs"]);
});

test("classifyLogCompileErrors keeps current errors in parenthesized source paths", () => {
  const relative = "Assets/Characters (Old)/Movement.cs";
  const root = classifyProject({ [relative]: TEN_LINES });
  const absolute = join(root, relative);
  const gone = "Assets/Characters (Old)/Gone.cs";
  const tail = [relative, absolute, gone].map(
    file => `${file}(3,1): error CS0103: name does not exist`,
  ).join("\n") + "\n*** Tundra build failed\n";
  const result = classifyLogCompileErrors(tail, { projectRoot: root });
  assert.equal(result.lastBuild, "failed");
  assert.deepEqual(result.current.map(e => e.file), [relative, absolute]);
  assert.deepEqual(result.historical.map(e => [e.file, e.historicalReason]),
    [[gone, "source_missing"]]);
});

test("classifyLogCompileErrors keeps current errors when a long history precedes them", () => {
  // The extractor caps its list; old superseded errors must not crowd out the current ones.
  const root = classifyProject({ "Assets/Now.cs": TEN_LINES });
  let tail = "";
  for (let i = 0; i < 80; i++) tail += `Assets/Old${i}.cs(1,1): error CS0103: old ${i}\n`;
  tail += "*** Tundra build success (0.6 seconds), 10 items updated\nAssets/Now.cs(2,1): error CS1002: ; expected\n";
  const result = classifyLogCompileErrors(tail, { projectRoot: root });
  assert.deepEqual(result.current.map(e => e.file), ["Assets/Now.cs"]);
  assert.ok(result.historical.length > 0);
});
