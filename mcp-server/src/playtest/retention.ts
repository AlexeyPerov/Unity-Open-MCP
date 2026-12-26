// Playtest storage retention — what keeps the recorder's folder bounded.
//
// Nearly all of a session's weight is its full-size frames, and each frame is a
// hard link: the capture tool's own PNG under ~/.unity-open-mcp/screenshots is
// the other name of the same bytes, so removing only one of the two frees
// nothing. Retention removes both, and the player-state snapshot the session
// took for itself. report.md, log.jsonl, session.json, state-diff.json and the
// thumbnails stay: an old report still opens and reads.
//
// It runs when a session starts, over this project's ended sessions only.
// Never touched: open and orphaned sessions (their frames do not count toward
// the size limit either), sessions that ended less than a day ago, snapshots no
// session took or a recent one was started on — in any checkout of the project:
// the snapshot store is shared by company / product —, the newest snapshot a
// session took, visual_compare references, and any path outside the captures folder.
import { lstatSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { STATUS_DIR_NAME } from "../constants.js";
import { FRAMES_DIR, REPORT_DIR, REPORT_FILE, type SessionMeta, type SessionStore } from "./session-store.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;
/** A session this fresh is kept whatever the limits say: its human may not have opened the report yet. */
const GRACE_MS = DAY_MS;

export const FRAMES_MAX_DAYS_ENV = "UNITY_OPEN_MCP_PLAYTEST_FRAMES_MAX_DAYS";
export const FRAMES_MAX_MB_ENV = "UNITY_OPEN_MCP_PLAYTEST_FRAMES_MAX_MB";
export const DEFAULT_FRAMES_MAX_DAYS = 14;
export const DEFAULT_FRAMES_MAX_MB = 2048;

export interface RetentionPolicy {
  /** Frames and own snapshots of sessions that ended longer ago are removed; 0 = no age limit. */
  maxDays: number;
  /** Over this total of the ended sessions' frames, the oldest of them lose theirs; 0 = no size limit. */
  maxMb: number;
}

/** Unset, blank, non-numeric or negative → the default; an explicit 0 turns that limit off. */
export function readRetentionPolicy(env: NodeJS.ProcessEnv = process.env): RetentionPolicy {
  const read = (name: string, fallback: number): number => {
    const raw = env[name]?.trim();
    if (!raw) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  };
  return { maxDays: read(FRAMES_MAX_DAYS_ENV, DEFAULT_FRAMES_MAX_DAYS), maxMb: read(FRAMES_MAX_MB_ENV, DEFAULT_FRAMES_MAX_MB) };
}

/** Where the bridge's capture tools write (ScreenshotService.OutputDir). */
export function capturesRoot(home: string = homedir()): string {
  return join(home, STATUS_DIR_NAME, "screenshots");
}

type StoredSession = { dir: string; meta: SessionMeta };

const endedAt = (session: StoredSession): number =>
  session.meta.state === "ended" && session.meta.ended_at ? Date.parse(session.meta.ended_at) : NaN;

const olderThan = (session: StoredSession, limitMs: number, now: number): boolean => {
  const ended = endedAt(session);
  return Number.isFinite(ended) && now - ended > limitMs;
};

function framesBytes(dir: string): number {
  const frames = join(dir, REPORT_DIR, FRAMES_DIR);
  let bytes = 0;
  let names: string[];
  try { names = readdirSync(frames); } catch { return 0; }
  for (const name of names) {
    try { bytes += lstatSync(join(frames, name)).size; } catch { /* gone meanwhile */ }
  }
  return bytes;
}

/** Remove the capture tool's own copy of a frame, and its series folder once empty. */
function removeCapture(source: unknown, root: string): void {
  if (typeof source !== "string" || !isAbsolute(source)) return;
  try {
    if (!lstatSync(source).isFile()) return;
    const parent = realpathSync(dirname(source));
    const inside = relative(root, parent);
    if (isAbsolute(inside) || inside.split(sep)[0] === ".." || inside.split(sep)[0] === "references") return;
    rmSync(source, { force: true });
    if (inside !== "" && readdirSync(parent).length === 0) rmdirSync(parent);
  } catch { /* already gone, or not ours to remove */ }
}

/** Say in the report why its thumbnails no longer open a full-size frame. */
function annotateReport(dir: string, at: string): void {
  const file = join(dir, REPORT_DIR, REPORT_FILE);
  try {
    const text = readFileSync(file, "utf8");
    const titleEnd = text.indexOf("\n") + 1;
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, `${text.slice(0, titleEnd)}\n> Full-size frames were removed on ${at.slice(0, 10)} by the storage limit; thumbnails and the log are kept.\n${text.slice(titleEnd)}`);
    renameSync(temp, file);
  } catch { /* a session without a report */ }
}

/**
 * Remove the full-size frames of the sessions past the age limit, then of the
 * oldest ones while the total is over the size limit. Only ended sessions count
 * toward that total: what this pass may not remove (an open or orphaned
 * session) or cannot (a locked folder) must not cost the others their frames.
 * A session that fails is logged and left for a later start; the rest go on.
 */
export function pruneFrames(store: SessionStore, sessions: StoredSession[], policy: RetentionPolicy, captures: string, now: number): { sessions: number; bytes: number } {
  let root: string | null = null;
  try { root = realpathSync(captures); } catch { /* no captures folder: only the session's own links */ }
  const held = sessions
    .filter(s => !s.meta.frames_pruned_at && Number.isFinite(endedAt(s)))
    .map(session => ({ session, bytes: framesBytes(session.dir) }))
    .sort((a, b) => a.session.meta.started_at.localeCompare(b.session.meta.started_at));
  let total = held.reduce((sum, h) => sum + h.bytes, 0);
  const removed = { sessions: 0, bytes: 0 };
  for (const { session, bytes } of held) {
    if (!olderThan(session, GRACE_MS, now)) continue;
    const aged = policy.maxDays > 0 && olderThan(session, policy.maxDays * DAY_MS, now);
    const over = policy.maxMb > 0 && total > policy.maxMb * MB;
    if (!aged && !over) continue;
    total -= bytes;
    try {
      if (root) {
        for (const entry of store.readLog(session.dir))
          for (const capture of Array.isArray(entry.captures) ? entry.captures : []) removeCapture(capture?.source, root);
      }
      rmSync(join(session.dir, REPORT_DIR, FRAMES_DIR), { recursive: true, force: true });
      if (bytes > 0) { removed.sessions++; removed.bytes += bytes; }
      const at = new Date(now).toISOString();
      if (bytes > 0) annotateReport(session.dir, at);
      store.writeMeta({ ...session.meta, frames_pruned_at: at });
      session.meta.frames_pruned_at = at;
    } catch (error) {
      console.error(`[unity-open-mcp] playtest storage limits: the frames of ${session.meta.id} could not be removed:`, error);
    }
  }
  return removed;
}

/**
 * Sessions past the age limit whose own snapshot can go. The newest snapshot any
 * session took is kept, and so is one a session within the limit (or still open)
 * was started on with use_snapshot — of this project or of another folder with
 * the same company / product (a clone, a git worktree): they share the snapshots.
 */
export function expiredSnapshots(store: SessionStore, sessions: StoredSession[], policy: RetentionPolicy, now: number): StoredSession[] {
  if (policy.maxDays <= 0) return [];
  const expired = (s: StoredSession): boolean => olderThan(s, Math.max(policy.maxDays * DAY_MS, GRACE_MS), now);
  const candidates = sessions
    .filter(s => s.meta.snapshot?.taken && !s.meta.snapshot_deleted_at)
    .sort((a, b) => b.meta.started_at.localeCompare(a.meta.started_at))
    .slice(1)
    .filter(expired);
  // One list per product folder: it holds every checkout's sessions.
  const products = new Map(candidates.map(({ meta }) => [store.productDir(meta.company, meta.product), meta]));
  const users = [...sessions, ...[...products.values()].flatMap(meta => store.list(meta.company, meta.product))];
  const inUse = new Set(users.filter(s => !expired(s)).map(s => s.meta.snapshot?.name));
  return candidates.filter(s => !inUse.has(s.meta.snapshot!.name));
}
