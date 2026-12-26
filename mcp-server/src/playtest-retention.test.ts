// Playtest storage limits: env policy, what a prune removes (both names of a
// frame's bytes), what it must never touch, and the limits applied by a start
// through the recorder — including the snapshots the bridge deletes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { PlaytestRecorder } from "./playtest/recorder.js";
import { capturesRoot, expiredSnapshots, pruneFrames, readRetentionPolicy, DEFAULT_FRAMES_MAX_DAYS, DEFAULT_FRAMES_MAX_MB, FRAMES_MAX_DAYS_ENV, FRAMES_MAX_MB_ENV } from "./playtest/retention.js";
import { SessionStore, type SessionMeta } from "./playtest/session-store.js";

const DAY = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;
const NOW = Date.parse("2026-12-17T12:00:00.000Z");
const PROJECT = "/projects/game";
const DEFAULTS = { maxDays: 14, maxMb: 2048 };

interface SessionSpec {
  days: number;
  state?: "open" | "ended";
  project?: string;
  product?: string;
  /** Snapshot the session took or was started on; default: one of its own. */
  snapshot?: SessionMeta["snapshot"];
  /** Capture path below the captures folder → bytes. */
  captures?: Record<string, number>;
  /** Extra `source` paths the log names without a linked frame. */
  sources?: string[];
}

function storage(t: { after(fn: () => void): void }) {
  const root = mkdtempSync(join(tmpdir(), "uom-retention-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const captures = join(root, "screenshots");
  mkdirSync(captures);
  const store = new SessionStore(join(root, "sessions"));
  let n = 0;
  const add = (spec: SessionSpec) => {
    const at = new Date(NOW - spec.days * DAY).toISOString();
    const id = `${at.slice(0, 10).replace(/-/g, "")}-120000-run-${String(++n).padStart(4, "0")}`;
    const meta: SessionMeta = {
      format: 1, id, name: "run", project: spec.project ?? PROJECT, company: "Co", product: spec.product ?? "Game",
      owner: { project: spec.project ?? PROJECT, agent: "a" }, server_pid: 1, started_at: at, state: spec.state ?? "ended",
      ...(spec.state === "open" ? {} : { ended_at: at }), device: null,
      snapshot: spec.snapshot === undefined ? { name: `playtest-${id}`, taken: true } : spec.snapshot, limits: {},
    };
    const dir = store.create(meta);
    const shots = Object.entries(spec.captures ?? { [`series-${n}/frame-000.png`]: 1000, [`shot-${n}.png`]: 1000 }).map(([path, bytes]) => {
      const source = join(captures, path);
      mkdirSync(dirname(source), { recursive: true });
      writeFileSync(source, Buffer.alloc(bytes));
      linkSync(source, join(dir, "report", "frames", basename(source)));
      return source;
    });
    store.append(meta, { k: "call", seq: 1, captures: [...shots.map(source => ({ source, file: `frames/${basename(source)}` })), ...(spec.sources ?? []).map(source => ({ source, skipped: "limit" }))] });
    mkdirSync(join(dir, "report", "thumbs"));
    writeFileSync(join(dir, "report", "thumbs", "a.thumb.png"), "thumb");
    writeFileSync(join(dir, "report", "report.md"), "# Playtest report: run\n\n- **Session:** x\n");
    return { dir, meta, shots, frames: join(dir, "report", "frames") };
  };
  const prune = (policy = DEFAULTS) => pruneFrames(store, store.ofProject(PROJECT), policy, captures, NOW);
  return { root, captures, store, add, prune };
}

test("policy: defaults, overrides, 0 turns a limit off, nonsense falls back", () => {
  const read = (days?: string, mb?: string) => readRetentionPolicy({ [FRAMES_MAX_DAYS_ENV]: days, [FRAMES_MAX_MB_ENV]: mb });
  assert.deepEqual(read(), { maxDays: DEFAULT_FRAMES_MAX_DAYS, maxMb: DEFAULT_FRAMES_MAX_MB });
  assert.deepEqual(read("3", "500"), { maxDays: 3, maxMb: 500 });
  assert.deepEqual(read("0", "0"), { maxDays: 0, maxMb: 0 });
  assert.deepEqual(read("-1", "lots"), { maxDays: DEFAULT_FRAMES_MAX_DAYS, maxMb: DEFAULT_FRAMES_MAX_MB });
  assert.deepEqual(read(" ", ""), { maxDays: DEFAULT_FRAMES_MAX_DAYS, maxMb: DEFAULT_FRAMES_MAX_MB });
  assert.equal(capturesRoot("/home/qa"), join("/home/qa", ".unity-open-mcp", "screenshots"));
});

test("age: an old session loses both names of its frames and keeps its report, log and thumbnails", t => {
  const s = storage(t);
  const old = s.add({ days: 20 });
  const recent = s.add({ days: 5 });
  assert.deepEqual(s.prune(), { sessions: 1, bytes: 2000 });
  assert.ok(!existsSync(old.frames));
  for (const source of old.shots) assert.ok(!existsSync(source), source);
  assert.ok(!existsSync(dirname(old.shots[0])), "the emptied series folder is gone");
  for (const kept of ["session.json", "log.jsonl", "report/report.md", "report/thumbs/a.thumb.png"]) assert.ok(existsSync(join(old.dir, kept)), kept);
  assert.match(readFileSync(join(old.dir, "report", "report.md"), "utf8"), /^# Playtest report: run\n\n> Full-size frames were removed on 2026-12-17 .*\n\n- \*\*Session/);
  assert.equal(s.store.readMeta(old.dir)!.frames_pruned_at, "2026-12-17T12:00:00.000Z");
  assert.ok(existsSync(recent.frames) && recent.shots.every(existsSync));
  const noFrames = s.add({ days: 20, captures: {} });
  // A second pass has nothing to do and does not annotate the report twice.
  const report = readFileSync(join(old.dir, "report", "report.md"), "utf8");
  assert.deepEqual(s.prune(), { sessions: 0, bytes: 0 });
  assert.equal(readFileSync(join(old.dir, "report", "report.md"), "utf8"), report);
  assert.ok(!readFileSync(join(noFrames.dir, "report", "report.md"), "utf8").includes("were removed"), "a session without frames lost none");
});

test("size: the oldest ended sessions go first, only until the total fits", t => {
  const s = storage(t);
  const [a, b, c] = [6, 4, 2].map(days => s.add({ days, captures: { [`size-${days}.png`]: MB } }));
  assert.deepEqual(s.prune({ maxDays: 0, maxMb: 2 }), { sessions: 1, bytes: MB });
  assert.deepEqual([a, b, c].map(x => existsSync(x.frames)), [false, true, true]);
});

test("size: an open or orphaned session is not removed and does not cost the ended ones their frames", t => {
  const s = storage(t);
  const orphan = s.add({ days: 60, state: "open", captures: { "orphan.png": 5 * MB } });
  const recent = [5, 3].map(days => s.add({ days, captures: { [`recent-${days}.png`]: MB } }));
  assert.deepEqual(s.prune({ maxDays: 14, maxMb: 3 }), { sessions: 0, bytes: 0 });
  for (const { frames, shots } of [orphan, ...recent]) assert.ok(existsSync(frames) && shots.every(existsSync));
  // The limit still holds for the ended sessions themselves.
  assert.deepEqual(s.prune({ maxDays: 14, maxMb: 1 }), { sessions: 1, bytes: MB });
  assert.deepEqual([orphan, ...recent].map(x => existsSync(x.frames)), [true, false, true]);
});

/** A frames folder rmSync cannot empty: read-only on POSIX. Root ignores the mode, Windows has none. */
const cannotLock = process.platform === "win32" || process.getuid?.() === 0;

test("a session whose frames cannot be removed is retried later and does not stop the others", { skip: cannotLock }, async t => {
  const s = storage(t);
  const stuck = s.add({ days: 50, captures: { "stuck.png": 3 * MB } });
  const old = s.add({ days: 40 });
  const recent = s.add({ days: 5, captures: { "recent.png": MB } });
  chmodSync(stuck.frames, 0o555);
  t.after(() => { if (existsSync(stuck.frames)) chmodSync(stuck.frames, 0o755); });
  const logged = t.mock.method(console, "error", () => {});
  // The stuck 3 MB must not push the recent session over the size limit either.
  assert.deepEqual(s.prune({ maxDays: 14, maxMb: 2 }), { sessions: 1, bytes: 2000 });
  assert.equal(logged.mock.callCount(), 1);
  assert.match(String(logged.mock.calls[0].arguments[0]), new RegExp(stuck.meta.id));
  assert.deepEqual([stuck, old, recent].map(x => existsSync(x.frames)), [true, false, true]);
  assert.equal(s.store.readMeta(stuck.dir)!.frames_pruned_at, undefined);
  // The snapshots of the same start are still handled.
  const { start, calls } = recorder(s, () => answer({ status: "ok", deleted: true }));
  await start();
  assert.deepEqual(calls.map(c => c.name), [old, stuck].map(x => x.meta.snapshot!.name));
  chmodSync(stuck.frames, 0o755);
  assert.equal(s.prune().sessions, 1);
  assert.ok(!existsSync(stuck.frames) && s.store.readMeta(stuck.dir)!.frames_pruned_at);
});

test("never touched: open, fresh, another project's sessions, and everything when both limits are off", t => {
  const s = storage(t);
  const kept = [s.add({ days: 40, state: "open" }), s.add({ days: 40, project: "/projects/other" }), s.add({ days: 0.5 })];
  assert.deepEqual(s.prune({ maxDays: 0.1, maxMb: 0.0001 }), { sessions: 0, bytes: 0 });
  const old = s.add({ days: 400 });
  assert.deepEqual(s.prune({ maxDays: 0, maxMb: 0 }), { sessions: 0, bytes: 0 });
  for (const { frames, shots } of [...kept, old]) assert.ok(existsSync(frames) && shots.every(existsSync));
});

test("a project renamed in Player Settings still has its old sessions pruned", t => {
  const s = storage(t);
  const old = s.add({ days: 30, product: "Old Name" });
  s.add({ days: 2, product: "New Name" });
  assert.equal(s.prune().sessions, 1);
  assert.ok(!existsSync(old.frames));
});

test("a log can only name files of the captures folder: outside paths, references and links are left alone", t => {
  const s = storage(t);
  const outside = join(s.root, "Assets.png"), reference = join(s.captures, "references", "menu.png"), series = join(s.captures, "series-x");
  mkdirSync(dirname(reference));
  mkdirSync(series);
  for (const file of [outside, reference, join(series, "other.png")]) writeFileSync(file, "keep");
  const outsideDir = join(s.root, "elsewhere");
  mkdirSync(outsideDir);
  writeFileSync(join(outsideDir, "a.png"), "keep");
  symlinkSync(outsideDir, join(s.captures, "linked"));
  const overLimit = join(s.captures, "over-limit.png");
  writeFileSync(overLimit, "gone");
  s.add({ days: 30, sources: [outside, join(s.captures, "..", "Assets.png"), reference, series, "over-limit.png", join(s.captures, "linked", "a.png"), overLimit] });
  s.prune();
  for (const file of [outside, reference, join(series, "other.png"), join(outsideDir, "a.png")]) assert.ok(existsSync(file), file);
  assert.ok(!existsSync(overLimit), "a capture over the session's frame limit is still the session's");
});

test("snapshots: own and expired only; the newest and one an open session uses are kept", t => {
  const s = storage(t);
  const shared = s.add({ days: 50 });
  const own = s.add({ days: 40 });
  s.add({ days: 39, snapshot: { name: "before-migration", taken: false } });
  s.add({ days: 38, snapshot: null });
  const reused = s.add({ days: 45 });
  s.add({ days: 30, state: "open", snapshot: { name: shared.meta.snapshot!.name, taken: false } });
  s.add({ days: 3, snapshot: { name: reused.meta.snapshot!.name, taken: false } });
  s.add({ days: 20 }); // the newest one a session took
  s.add({ days: 60, snapshot: { name: own.meta.snapshot!.name, taken: false } }); // an expired user does not hold it
  const names = (policy = DEFAULTS) => expiredSnapshots(s.store, s.store.ofProject(PROJECT), policy, NOW).map(x => x.meta.snapshot!.name);
  assert.deepEqual(names(), [own.meta.snapshot!.name]);
  assert.deepEqual(names({ maxDays: 0, maxMb: 1 }), [], "the size limit never deletes a save");
});

test("snapshots: one a session of another checkout uses is kept; an expired user there does not hold it", t => {
  const s = storage(t);
  const used = s.add({ days: 40 }), recentlyUsed = s.add({ days: 35 }), free = s.add({ days: 30 });
  s.add({ days: 2 }); // the newest one a session took
  const worktree = (days: number, of: typeof used, state?: "open") =>
    s.add({ days, state, project: "/projects/game-worktree", snapshot: { name: of.meta.snapshot!.name, taken: false } });
  worktree(1, used, "open");
  worktree(3, recentlyUsed);
  worktree(25, free);
  assert.deepEqual(expiredSnapshots(s.store, s.store.ofProject(PROJECT), DEFAULTS, NOW).map(x => x.meta.snapshot!.name), [free.meta.snapshot!.name]);
});

const answer = (value: unknown, isError = false): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }], ...(isError ? { isError } : {}) });

function recorder(s: ReturnType<typeof storage>, respond: (args: Record<string, unknown>) => CallToolResult | Promise<CallToolResult>, retention = true, snapshotBudgetMs?: number) {
  const calls: Array<Record<string, unknown>> = [];
  const r = new PlaytestRecorder({
    root: join(s.root, "sessions"), projectPath: PROJECT, now: () => NOW,
    ...(retention ? { retention: { policy: DEFAULTS, captures: s.captures, snapshotBudgetMs } } : {}),
  });
  const start = (args: Record<string, unknown> = {}) => r.start({ project: PROJECT, agent: "me" }, args, async (tool, a) => {
    if (tool !== "unity_open_mcp_player_state") return answer({ status: "ok" });
    if (a.action === "list") return answer({ status: "ok", action: "list", company: "Co", product: "Game" });
    calls.push(a);
    return respond(a);
  });
  return { start, calls };
}

test("start applies the limits, deletes expired snapshots through player_state and says so", async t => {
  const s = storage(t);
  const gone = s.add({ days: 50 }), old = s.add({ days: 40, product: "Old Name" });
  s.add({ days: 2 });
  const { start, calls } = recorder(s, a => a.name === gone.meta.snapshot!.name
    ? answer({ error: { code: "snapshot_not_found", message: "No snapshot." } }, true) : answer({ status: "ok", deleted: true }));
  const started = await start() as any;
  assert.equal(started.storage.frames_removed_from, 2);
  assert.equal(started.storage.snapshots_deleted, 1, "one deleted by hand is not counted");
  assert.deepEqual(calls.map(c => [c.action, c.name, c.product]), [["delete", old.meta.snapshot!.name, "Old Name"], ["delete", gone.meta.snapshot!.name, "Game"]]);
  for (const x of [gone, old]) assert.ok(s.store.readMeta(x.dir)!.snapshot_deleted_at && s.store.readMeta(x.dir)!.frames_pruned_at);
  assert.ok(existsSync(join(started.folder, "report", "frames")), "the session just opened is untouched");
});

test("start: a failed snapshot delete does not fail the session and is retried; no retention option removes nothing", async t => {
  const s = storage(t);
  const old = s.add({ days: 40 });
  for (const days of [50, 60, 70]) s.add({ days });
  s.add({ days: 2 });
  const failing = recorder(s, () => answer({ error: { code: "bridge_unreachable", message: "down" } }, true));
  assert.equal((await failing.start() as any).status, "ok");
  assert.equal(failing.calls.length, 2, "a dead bridge is not asked for every snapshot");
  assert.equal(s.store.readMeta(old.dir)!.snapshot_deleted_at, undefined);
  const plain = storage(t);
  const kept = plain.add({ days: 400 });
  const off = recorder(plain, () => answer({ status: "ok" }), false);
  assert.equal((await off.start() as any).storage, undefined);
  assert.ok(existsSync(kept.frames) && off.calls.length === 0);
});

test("start: snapshot deletes share one time budget; a delete that outlives it is marked by a later start", async t => {
  const s = storage(t);
  for (const days of [40, 50, 60]) s.add({ days });
  s.add({ days: 2 });
  let finish!: (result: CallToolResult) => void;
  const slow = recorder(s, () => new Promise<CallToolResult>(resolve => { finish = resolve; }), true, 30);
  const started = await slow.start() as any;
  assert.equal(started.status, "ok");
  assert.equal(slow.calls.length, 1, "no further delete is sent past the budget");
  assert.deepEqual([started.storage.frames_removed_from, started.storage.snapshots_deleted], [3, 0], "the frames already removed are still reported");
  finish(answer({ status: "ok", deleted: true }));
  const first = slow.calls[0].name;
  const next = recorder(s, a => a.name === first
    ? answer({ error: { code: "snapshot_not_found", message: "No snapshot." } }, true) : answer({ status: "ok", deleted: true }));
  assert.equal((await next.start() as any).storage.snapshots_deleted, 2);
  assert.equal(next.calls.length, 3);
  assert.equal(expiredSnapshots(s.store, s.store.ofProject(PROJECT), DEFAULTS, NOW).length, 0);
});

test("start: snapshot_exclude reaches the snapshot and needs snapshot:true", async t => {
  const s = storage(t);
  const { start, calls } = recorder(s, () => answer({ status: "ok" }));
  await assert.rejects(start({ snapshot_exclude: ["cache/**"] }), (e: any) => e.code === "invalid_arguments");
  await start({ snapshot: true, snapshot_exclude: ["cache/**"] });
  assert.deepEqual(calls.map(c => [c.action, c.exclude]), [["snapshot", ["cache/**"]]]);
});
