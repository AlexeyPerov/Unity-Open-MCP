# Architecture

Unity Open MCP has four runtime parts:

- **Unity project** with bridge and verify packages installed.
- **Bridge** running inside Unity Editor over local HTTP.
- **MCP server** exposing tools/resources over stdio to AI clients.
- **Unity Hub Pro** for setup and project operations.

## Repository map

- `mcp-server/` — MCP stdio server, tool registry, routing.
- `packages/bridge/` — Unity HTTP bridge and typed tool handlers. Shipped domain tools live under `Editor/TypedTools/Extensions/` and compile-gate on their Unity dependency (see [Contributing — extensions](contributing/extensions.md)).
- `packages/verify/` — validation rules and fixes used by gate flows.
- `hub/` — desktop app (Tauri + SvelteKit).

### Open-MCP npm cwd

When the Hub detects a checkout as an Open-MCP repository (`mcp-server/` directory plus a root `package.json` marker), every npm invocation in the maintainer panel runs with cwd `{repo}/mcp-server` — the publishable package, its scripts, and `files` whitelist live there, not at the repo root. The repo root `package.json` is a detection marker only. This rule is centralized in Rust (`resolve_npm_cwd` in `hub/src-tauri/src/config/command_runner.rs`) so every maintainer-panel command shares one resolution path; Unity `Package` projects keep using the project root.

## Runtime flow

1. AI client calls an MCP tool.
2. MCP server chooses route policy.
3. Call goes to:
   - live bridge (preferred), or
   - batch Unity fallback (supported tools), or
   - offline/local readers (supported tools).
4. Response includes route metadata.

## Route types

- `live` — Unity Editor bridge is running and reachable.
- `batch` — headless Unity fallback for a supported subset.
- `offline` — disk readers for selected asset/tool operations.
- `local` — no Unity call required (catalog-style operations).

## Core source files

- `mcp-server/src/index.ts`
- `mcp-server/src/tool-router.ts`
- `mcp-server/src/batch-spawn.ts`
- `mcp-server/src/offline.ts`
- `mcp-server/src/compat.ts` — runtime server/bridge version-compatibility check
- `packages/bridge/Editor/Bridge/BridgeHttpServer.cs`
- `packages/bridge/Editor/Bridge/BridgeInstanceLock.cs`

## Versioning

The server, bridge, and verify package share one version; Unity Hub Pro has an
independent version. Generated targets come from those two sources, and the
server checks its running bridge version through `/ping`.

See [Version compatibility](versioning.md) for user behavior and
[Maintainer versioning and releases](contributing/versioning.md) for sources,
sync, tags, and release workflows.

## Ownership boundaries

### Compiler evidence boundary

The bridge owns the live CompilationPipeline snapshot at `GET /compile-state`
(also returned on a tool response that asks for it, so the server qualifies an
`execute_csharp` / `invoke_method` result without a second request):
Editor-session generation, source-content fingerprint, compiler diagnostics, and
before/after assembly mtimes survive domain reload via Unity SessionState. The
MCP server owns offline log fallback, provenance labeling, bounded reload re-probes,
and headless output classification. It never starts headless Unity when a live
Editor owns the project. Read-only project selectors on `capabilities` and
`bridge_status` resolve their own project lock, port, and authentication per call.

### Project command catalog boundary

The bridge reflection scan owns project command declarations and generated
parameter schemas. The MCP server exposes a stable always-visible
list/describe/invoke meta-tool, using a bounded authenticated live catalog GET
without caching or batch fallback. Invocation rechecks the schema and passes
through the bridge scope, deny, gate, audit and lifecycle pipeline. Project
entries remain outside built-in dispatch and session groups. See [Project command catalog](api/project-commands.md).


### Asynchronous operation ownership

The MCP job manager owns scheduling, idempotency keys and bounded session-local
observations. Explicit adapters connect it to domain-local project commands, the
native test runner's run-id file handoff, and play-mode operations. The bridge
owns execution, Unity main-thread access, mutation exclusion, checkpoint and
terminal validation. Reload cannot resume project command code; lost ownership is
orphaned. Job state is not persisted across MCP restarts. [Jobs](api/jobs.md)
documents these limits.

Work that must span real play-mode frames (gestures, waits, capture series) runs on one shared
bridge-side play-mode scheduler (`packages/bridge/Editor/PlayMode/`): a
player-loop system at the start of `EarlyUpdate` that owns per-frame timing,
cancellation, and cleanup on exit-play / domain reload. Tools start an operation
and return; the MCP server polls `POST /playmode-operations` inline for short
operations or through the generic `playmode_operation` jobs adapter for long ones
— and for ones that prove slower than their schedule, which continue as a job
that observes them. The scheduler alone ends an operation that stopped making
progress (a paused Editor, a gameplay clock at `Time.timeScale` 0).
Device input injection is routed per call to the project's backends (legacy Input
Manager, Input System) from the bridge root assembly, so it compiles in projects
without the Input System package; see [Input simulation](api/input-simulation.md).
The uGUI screen model behind `ui_snapshot` and label targeting (`target_text`)
lives in the uGUI input-simulation sub-assembly and registers a resolver into the
root for touch and gesture; TextMeshPro text comes from a separate optional
sub-assembly (versionDefines on `com.unity.textmeshpro` ≥ 3.0 or `com.unity.ugui`
≥ 2.0) that registers a text reader. See [Playtest tools](api/playtest.md).
Game view and Device Simulator control (`game_view`, and the native-size composed
capture that reads the play-mode view's render target) reaches internal Editor
types through one adapter in the bridge root (`packages/bridge/Editor/Playtest/`)
behind a version table shared with the legacy input adapter
(`EditorVersionTable`): unverified Editors refuse with
`unsupported_editor_version`. Its play-mode settle check is a short operation on
the same play-mode scheduler, polled inline by the MCP server.
`playtest_wait` and `capture_series` (`Editor/Playtest/`, `Editor/Screenshot/`)
are operations on that scheduler too: wait conditions (log, uGUI query through a
probe the uGUI sub-assembly registers, GameObject state, a read-only project
command, frames, ms) are evaluated inside the player loop, and the series
recorder reads the play-mode view's render target at scheduled frames (shared
with `inputsim_gesture` `capture_at_ms`) and encodes PNGs after the last capture.
`playtest_probe` (`Editor/Playtest/`) runs each probe as one scheduler operation
that never stalls: it reads a reflected member path or a read-only expression
compiled through the `execute_csharp` compile path (classified by the same
`SnippetClassifier`) every N frames into a bounded, domain-local buffer; the
scheduler's cleanup removes it on every end, and a domain reload drops the
records.
`player_state` (`Editor/Playtest/`) keeps its snapshots outside the project, in
the platform app-data folder (`unity-open-mcp/player-state/<company>/<product>/`):
it reads the platform PlayerPrefs / EditorPrefs store after flushing the Editor's
in-memory copy, copies `persistentDataPath`, and restores only through the
PlayerPrefs / EditorPrefs API. Its one mutation (an applied restore) is classified
per request and runs the normal gate with the project-identity asset as scope.

### Playtest session record

`playtest_session` is a local tool: the MCP server sees every call, so the session
log lives there (`mcp-server/src/playtest/`), not in the bridge. While an agent
owner (the same project + agent id + per-request port identity `jobs` uses) has an
open session, the router logs that owner's input / wait / capture /
project-command calls around their normal dispatch — it never changes a result.
Console errors are correlated by time from the bridge event stream the server
already subscribes to (with each response's `logs[]` as a fallback); frames are
the PNGs the bridge's capture tools wrote, linked or copied into the session
folder. The log is a deliberate on-disk record, not a cache: one JSON line is
appended per event to `unity-open-mcp/playtest-sessions/<company>/<product>/<session>/`
in the platform app-data folder (next to the player-state snapshots), so it
survives a domain reload and an MCP server restart, and a new server process can
adopt a session whose owning process is gone. Opening a session applies the storage
limits to the project's older ones (full-size frames with their source PNGs, and the
snapshots the sessions took; reports and logs stay). `end` writes a Markdown report with
thumbnails decoded and downscaled in the server (Node built-ins only), so a
report can be written with the Editor closed. See
[Playtest guide](playtest-guide.md) and
[`playtest_session`](api/playtest.md#unity_open_mcp_playtest_session).

The UI crawler (`playtest_explore`) is server-local too: a `jobs` job that drives
`ui_snapshot`, `inputsim_pointer`, `unity_senses_screenshot` and the play-mode /
project-command restarts through the normal dispatch as the caller, so it gets
the same reload waits, validation and bridge contracts as an agent's calls. Its
screen model and detectors are pure functions in `mcp-server/src/playtest/`
(no Unity code beyond `ui_snapshot`'s diagnostics), and it writes only through
the session recorder: each tap is a recorded call of kind `explore`, and the crawl
adds one mark and an `explore` block the report renders. Keeping the loop in the
server keeps it independent of where the game runs. The device matrix
(`playtest_devices`) is the same kind of job: it switches Device Simulator devices
through `game_view`, runs the checks or a crawl on each, and puts the view back.
Scenario replay (`playtest_replay`) is one more: it exports a session's own steps or
a crawl as a scenario file the project keeps in `Playtests/Scenarios/` (outside
`Assets/`, so Unity does not import it and the team versions it with the code), and
replays it without a model — targets by hierarchy path and label, each screen
compared with the stored baseline (the crawler's screen signature), console errors
from the bridge event stream. Export reads the session log; it is the only reader of
that log besides the report. Visual baselines are compared in the server too (the
PNG reader the report uses): composed frames against per-device frames stored next
to the scenario (`<name>.visual/<key>/`), so the bridge contract stays unchanged.
The project's playtest memory (`playtest_memory`) is two plain files beside the
scenarios: `Playtests/NOTES.md` for prose and `Playtests/profile.json` for
settings. The profile's sections are validated against the crawler's and the
device matrix's own input schemas, so a new tool argument is a valid profile key
without a second definition; the router merges it under each call's arguments
before the engines parse them, and the engines take only its back labels,
console noise and accepted findings directly.

## Related docs

- [MCP tools API](api/mcp-tools.md)
- [Routing and lifecycle](api/routing-lifecycle.md)
- [Bridge HTTP API](api/bridge-http.md)
- [Extensions](extensions.md)
- [Contributing — extensions](contributing/extensions.md)
