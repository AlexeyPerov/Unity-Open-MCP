# MCP tools API

`unity-open-mcp` exposes **270+ tools** for Unity editor workflows. This page is
the overview and index; focused pages own session visibility, routing/lifecycle,
and CLI automation.

> **Install / connect.** See [Manual setup](../setup/manual-setup.md) for the
> Unity packages and [MCP client configuration](../setup/client-configuration.md)
> for client paths, snippets, and environment variables.

For exact runtime schemas, call `unity_open_mcp_capabilities`. Source
definitions live in `mcp-server/src/tools/`.

| ![Bridge status](../screenshots/bridge-status.png) | ![Bridge tools](../screenshots/bridge-tools.png) |
|---|---|

## Focused references

| Document | Owns |
|---|---|
| [Tool groups and session visibility](tool-groups.md) | Default groups, `manage_tools` actions (list/activate/deactivate/reset + intent-driven `suggest`/`activate_for`), availability vs activation, reset/restart, and auto-activation. |
| [Routing, offline, and lifecycle contracts](routing-lifecycle.md) | Live/batch/offline/local selection, offline coverage, lifecycle recovery, batch behavior, errors, and multi-agent scheduling. |
| [CLI and automation](cli-automation.md) | CLI commands, options, JSON output, and links to canonical CI behavior. |
| [CI templates](../ci/README.md) | Pipeline shape, CLI exit codes, baselines, and provider templates. |
| [Input simulation](input-simulation.md) | Input backends (legacy Input Manager / Input System), pointer delivery and `raycast_real`, touch, gestures over real frames, target by label (`target_text`), text entry into input fields (`inputsim_text`), frame stepping, and supported input boundaries. |
| [Playtest tools](playtest.md) | `ui_snapshot` (uGUI screen as an accessibility tree: text, visibility, occlusion, diagnostics), profiles and paging, the snapshot → tap-by-label loop, `game_view` (Game view resolution, Device Simulator device / orientation, safe area, settle-on-return), `playtest_wait` (wait until a log / UI / object / project-predicate / probe condition holds, timeout, time scale for the wait, fail on exception), `playtest_probe` (sample a member path or read-only C# expression every N frames into a bridge-owned buffer read by cursor; ends on a condition, a sample cap, errors, an over-budget sample, stop or play-mode exit), `capture_series` (frame-scheduled composed captures, metrics, contact sheet; gesture `capture_at_ms`), `player_state` (snapshot / diff / restore of PlayerPrefs, `persistentDataPath` and opt-in EditorPrefs; restore overwrites state and removes files not in the snapshot) and `playtest_session` (record a playtest — steps, verdicts, frames, the console errors each step caused — into a Markdown report for a human). The workflow is in the [Playtest guide](../playtest-guide.md). |
| [Project commands](project-commands.md) | Editor-only authoring, typed list/describe/invoke, schema versions and safety boundaries. |
| [Asynchronous jobs](jobs.md) | Job lifecycle, observation, idempotency, cancellation, retention and adapter contracts. |
| [MCP resources](resources.md) | Resource URIs, payloads, and resource routing. |

## Tool families

- **Core runtime** — ping, C# execution, method invocation, menu calls,
  reflection, compile checks, editor status, and live batch execution.
- **Bridge & Editor recovery** — operator health (`bridge_status`), offline
  compile-error diagnosis (`read_compile_errors`), Editor fd-exhaustion
  recovery (`restart_editor` — requires explicit confirmation, refuses when
  the fd-exhaustion signature is absent), and proactive fd-usage prediction
  (`resource_pressure` — headroom against the Mono fd ceiling (default ~1024,
  configurable) + leak-trend detection; a real fd count at/past the ceiling
  (`over_ceiling` from lsof/proc) warns at critical level; the broader
  Windows HandleCount metric stays informational over the ceiling proxy — in
  the ≥90% band below it, it still warns, with handle-aware wording rather
  than fd-hang claims). All
  local-routed; they act on the OS process and survive a dead bridge. While
  this server's own headless run (e.g. `compile_check`) is the only Unity for
  the project, `restart_editor` and `resource_pressure` answer
  `headless_run_in_progress` with the run's `tool`, `operation`, `pid`,
  `startedAt`, `elapsedMs` and `timeoutMs` (never a kill target; wait for the
  pending call instead of relaunching via the Hub), and a `stopped`
  `bridge_status` carries the same data in a `headlessRun` block.
- **Gate and validation** — validation, checkpoints, deltas, references,
  dependencies, scans, baselines, regression checks, and targeted fixes.
- **Asset intelligence** — reserialize plus structured asset read/search/list.
- **Agent senses** — tests, screenshots, Frame Debugger, console, profiler,
  memory/rendering snapshots, spatial queries, and event pull.
- **Typed editor** — assets, materials, shaders, prefabs, GameObjects,
  components, scenes, packages, selection, undo, tags/layers, scripts,
  ScriptableObjects, asmdefs, build, and project settings.
- **Embedded domains** — navigation, input, ProBuilder, particles, animation,
  splines, lighting, audio, UI, constraints, terrain, Cinemachine, Timeline,
  Tilemap, Shader Graph, VFX Graph, Memory Profiler, 2D art, and input
  simulation (play-mode click/swipe/drag).
- **Playtest** — put the game on a target resolution or Device Simulator device
  (`game_view`: safe area and notch insets the game sees), read the uGUI screen
  (`ui_snapshot`: texts, visibility, overflow / safe-area / overlap /
  placeholder / touch-size diagnostics), tap controls by their on-screen label,
  wait until the game gets somewhere (`playtest_wait`), trace values over frames
  into a bridge-owned buffer (`playtest_probe`), capture timed frame series of
  animated content (`capture_series`), sandbox the player's save around a
  session (`player_state`), record the session as a reviewable report
  (`playtest_session`, with `check` for a screen's findings) and let a crawler
  explore every screen and button on its own (`playtest_explore`), on each
  phone and tablet of a Device Simulator list (`playtest_devices`), replay a
  found flow as a regression check after a change (`playtest_replay`), and keep
  what playtests learned — notes, the screen map, the deny-list, accepted
  findings — in the project for the next session (`playtest_memory`).
- **Discovery** — capabilities, rules, skill generation, and tool-group
  management.
- **Unity Hub control** — editor discovery, release listing, installs, modules,
  and install-path management without a running bridge.

The canonical embedded-domain dependency and activation table is
[Extension domains](../extensions.md).

## Example prompts

Natural-language prompts an agent can act on with the tool surface. Prefer
calling `unity_open_mcp_capabilities` and activating the right tool group before
a multi-step workflow. For session groups, see [Tool groups](tool-groups.md).

| Theme | Example prompt |
|---|---|
| Safety gate | Remove the Enemy prefab — but stop and ask for confirmation if the gate preview shows new missing references. |
| Asset intelligence | Find all Prefabs that reference `PlayerController` and summarize inbound dependencies. |
| Offline / recovery | Bridge is offline — show me the latest compile errors from the Editor log. |
| Typed editor | Create scene `Assets/Scenes/Level1.unity`, add a Player cube, and parent a Camera under it. |
| Embedded domains | Activate `cinemachine` and create a follow camera for the Player. |
| Agent senses | Run Play Mode tests for the Combat assembly and capture a Game-view screenshot on failure. |
| Game testing | Probe the UI for interactables, enter play mode, click the Start button by id, advance a few frames, then screenshot to confirm the level loaded. |
| Playtest | Snapshot the shop screen, tap "Buy" by its label, then check the coin counter text and report any overflowing or placeholder texts. |
| Device check | Switch the Device Simulator to a notched phone in portrait, then capture the composed frame with the safe-area overlay and check nothing sits under the notch. |
| UI layout | Render `Assets/UI/Shop.prefab` at 1242×2688 and on a notched phone with the safe-area overlay — without opening a scene — and check the layout and texts. |
| Tool groups | Reset tool groups, then activate only `core` and `gate-and-verify`. |
| Batch mutations | In one batch: create ten empty GameObjects named `Enemy_1`…`Enemy_10` under an `Enemies` parent. |
| Verify / CI | Create a verify baseline for this project, then report any new blocking issues since the last baseline. |
| Skills | Install or regenerate the Unity Open MCP skill for Cursor in this project. |
| Power tools | Reflect the fields on `PlayerController` and set `moveSpeed` to 8. |
| Hub control | List installed Unity Editors and show which one this project would launch with. |

These are illustrative starting points, not a complete catalog. Exact tool names
and schemas come from `unity_open_mcp_capabilities`.

## Discover tools programmatically

Call `unity_open_mcp_capabilities` first:

```json
{
  "kind": "tools",
  "include_planned": true,
  "page_size": 40
}
```

Important response fields:

- `tools[].name`, `category`, `group`, and `inputSchema`
- `tools[].routePolicy` and `batchCapable`
- `tools[].lifecycle` and optional `lifecycleNote`
- `toolGroups[]` for defaults, activation guidance, and compiled availability
- `routing` for the current routing narrative
- `costHints` for output profiles, page sizes, and recommended tool chains
- `lifecycleBlock` for recovery policy

The response is the authoritative current catalog. Public documentation uses
`270+` instead of a hand-maintained exact total.

### Keeping the discovery call cheap

`capabilities` and `bridge_status` accept an optional `project_path` naming a Unity
project root. It overrides the configured project for that read-only call, including
port/auth discovery, without changing subsequent calls. Tool availability and
auto-activated groups in the response reflect that project, while the session's
active tool groups (and `tools/list`) stay unchanged. The override applies the same
way when the tool is reached through `manage_tools(action: "invoke")`. Because
`project_path` brings its own port discovery, it cannot be combined with a
per-request `_meta.port` (or top-level `port`) override: that call fails with
`invalid_arguments` instead of answering from the override bridge.

`capabilities` honors the same `profile` / `page_size` / `cursor` contract as the
heavy read tools, because the unfolded catalog is ~500 KB on one line (per-tool
`inputSchema` is ~85% of that) and overflows a typical client's per-result
ceiling.

| `profile` | Contains | Rough size |
| --- | --- | --- |
| `compact` (default) | identity + `group` + `routePolicy` + `batchCapable` + `lifecycle`; no `inputSchema`, no descriptions, per-group `tools[]` folded to `toolCount` | ~100 KB |
| `balanced` | adds descriptions back; still no `inputSchema` | ~285 KB |
| `full` | every field, including `inputSchema` | ~515 KB |

`page_size` + `cursor` page the `tools[]` list; the response carries a
`pagination` block with `next_cursor`, plus the echoed `profile` and a
`profileHint` naming what was folded away. The efficient pattern is
`kind: "tools"` + `profile: "compact"` + `page_size` to find the tool, then one
`profile: "full"` call for the single schema you need.

`batchCapable` answers "does this tool have a **headless batch-spawn** fallback
when the bridge is down?" — it does **not** say whether the tool may be a nested
`batch_execute` step. `routing.perToolFlagMeaning` states this inline; nestability
is decided by `batch_execute`'s pre-flight refusals.

## Mutation and gate contract

Mutating tools require a non-empty `paths_hint` scoped to the project assets
they may touch. A live mutation normally runs:

```text
checkpoint → mutate → validate → delta
```

Read `gate.delta`, inline `logs`, and `agentNextSteps` even when the mutation
reports success. Gate modes are:

- `enforce` — fail when validation introduces blocking issues;
- `warn` — report issues without blocking;
- `off` — skip the gate when explicitly supported.

Each mutating call is one Editor undo step, as one user action is: the
bridge opens an undo group per call and names it after the tool (`MCP
gameobject_create`; Edit > Undo reads "Undo MCP gameobject_create"), so
`editor_undo {"steps":1}` reverts exactly the last call and `editor_redo`
re-applies it. A `batch_execute` is one step for all its commands (`MCP
batch_execute`). A step reads the name of its first undo record instead
(`MCP Instantiate Prefab`) when a Unity API inside the call opens undo groups
of its own, and when the call is made while there is something to redo
(naming the step up front would clear the redo entries). Read-only and refused
calls add no step, and neither does a call Unity records no undo for — an
asset written to disk, an `in_prefab` call (`undo: false`: the edit is saved
to the prefab asset and its contents' undo records are dropped with them);
`editor_undo` then reverts the step before it, and the redo entries stay.
`prefab_create` connecting its source, `prefab_apply`, `prefab_revert` and
`prefab_unpack` are steps of their own, as in the Editor: undoing
`prefab_create` disconnects the source and keeps the prefab asset.
`editor_undo_history` lists the steps by name: `undo` most recent first
(`editor_undo {"steps":n}` reverts its first n; each entry's `steps` is that
n) and `redo` next to redo first. On an Editor that lists no undo steps it
falls back to undo records (`granularity: "records"`, with a `note`), which
do not map to `editor_undo` steps.

Typed tools work in play mode the way edits in the Editor do: a change to a
scene in the Hierarchy is made at runtime and lasts until play mode exits,
while asset files the call writes (`prefab_create`, `material_create`, …)
stay. A call that changed a scene in play mode carries `playModeOnly: true`
next to `dirtyScenes`, and an `agentNextSteps` line names the scenes; the gate
skips validation (`gate.skippedReason: "play_mode"`). To keep a scene change,
stop play mode (`editor_set_state {"state":"stop"}`) and repeat the call.
`scene_save` is refused in play mode with `edit_mode_required`, and Unity
refuses `scene_open` / `scene_create` there.

`enforce` fails on new errors only, so a passed gate can still carry new
warnings. The first `agentNextSteps` line says so ("Gate passed — no new
errors; N new warning(s) … First: …"); "no new issues detected" means the delta
had no new errors and no new warnings.

`gate.delta` carries the counts (`newErrors`, `newWarnings`, `resolvedErrors`,
`resolvedWarnings`) plus **bounded** issue-key arrays: `newIssues` /
`resolvedIssues` are capped at the first 25 keys each, with a companion
`newIssuesTruncated` / `resolvedIssuesTruncated` count for the elided tail, and
`newIssuesByRule` / `resolvedIssuesByRule` histograms showing the per-rule
distribution (so a 729-issue delta that is all one noisy rule is visible at a
glance without the ~222 KB a full prefab rebuild used to inline). What an agent
branches on is `mutation.success` + `gate.outcome` + the counts; the full key
list is available via `validate_edit` / `scan_paths` on the touched paths.

A call that makes an asset from an existing one — `assets_copy` and
`assets_move` (files or folders), `scene_save` to a new path, `prefab_create`
from the open prefab stage's root — does not count the source's existing issues
as new. The gate scans the source with its own rules just before the
destination is made; an issue at the destination with the same rule, severity
and code (object path, property, target GUID), its asset path mapped from the
source — and, for a prefab file, the root GameObject's name, which follows the
file name — is **inherited**: it is left out of `newErrors` / `newWarnings`
and cannot fail the gate. The delta reports it in `inheritedErrors`,
`inheritedWarnings`, a bounded `inheritedIssues` array with
`inheritedIssuesTruncated` / `inheritedIssuesByRule`, and `inheritedFrom`
(`[{source, destination, operation, errors, warnings}]`, `operation` one of
`copy` / `move` / `save_as`); `agentNextSteps` names the count per source.
These fields appear only when the call made such an asset. For a move, an
issue the checkpoint saw at the old path that is present at the new one is not
counted as resolved. An issue the destination has and the source did not — an
edit made in the same call, or a different severity — is new as usual. Only
the typed tools record this; a snippet that calls `AssetDatabase.CopyAsset`
reports the copy's issues as new.

`gate.delta` is `null` — never a zeroed object — when no delta was computed.
Three paths land there, with different outcome tokens: a **checkpoint failure**
reports `gate.outcome: "failed"` with `mutation.success: false`; a **mutation
failure** (the tool returned `success: false` or threw before validation)
reports `gate.outcome: "skipped"` with `gate.skippedReason: "mutation_failed"`
and `mutation.success: false` — the gate did not run, so its outcome carries no
verdict and `isError: true` comes from the mutation alone (branch on
`mutation.success`, never on `gate.outcome === "failed"`, to detect it);
and a **validate-scan failure** (the scan threw, or a verify rule threw on
either side of the delta) reports `gate.outcome: "validate_scan_failed"` — the
mutation committed, and the MCP result is still flagged `isError: true`. When a
verify rule threw, `gate.rulesFailed` lists the rule ids whose findings are
missing: verify health manually with `validate_edit` / `scan_paths` instead of
trusting a withheld delta.

The standalone `delta` tool refuses incomplete comparisons with
`error.code: "validation_incomplete"` and `error.rulesFailed`, covering failures
in either the stored checkpoint or the current validation. It emits no passing
verdict or resolved-error counts. Resolve the rule failures and capture a fresh
checkpoint before comparing again.

`compilePending: true` (next to `settleMs`) is emitted when the editor is still
compiling after the post-mutation settle wait — the gate's delta then reflects
the **pre-compile** state, so a `passed` / `newErrors:0` does not verify the new
code. Wait with [`editor_status`](#unity_open_mcp_editor_status)
`{"wait_until":"idle"}`, then `read_compile_errors` for the diagnostics.
`agentNextSteps` repeats the advisory.

A call that can leave a script compile due — `assets_refresh`, `script_write` /
`script_delete`, `execute_menu "Assets/Refresh"`, and every `restart_then_settle`
call — carries a `compile` block next to `settleMs`:
`{"generationAtStart":N,"generation":N,"pending":bool,"running":bool}`. Unity
starts that compile on a later update, and `isCompiling` can read false in the
gap, so `pending` (a compile requested and not started yet) is the handshake:
when a compile is due, `agentNextSteps` names
`editor_status {"wait_until":"idle","after_generation":N}`, which returns only
after that compile (and its domain reload) ran. The compile-type tools —
`recompile_scripts`, and `assets_refresh` when it started a compile — make
that wait themselves and replace the block with the compile result; see
[`recompile_scripts`](#unity_open_mcp_recompile_scripts).

`execute_csharp` accepts `read_only: true` for pure-read probes (type lookups,
`SessionState` reads, console reads): it waives the `paths_hint` requirement and
skips the gate even if a scope is supplied. Such reads run against dirty scenes
without saving them and return lifecycle `none`. Known compile/refresh,
scene-switch, scene-save, and play-transition calls retain lifecycle and
mutation-scope protection. This is a caller assertion, not a sandbox or proof of purity:
indirect calls cannot be proven safe. The deny heuristic still applies; use
`read_only` only for inspection without writes or disruptive transitions.
When one of those calls overrides `read_only: true`, the `paths_hint_required`
refusal says so and names it ("read_only: true was ignored: the snippet calls
OpenScene (scene switch)"), offering the first `Assets/` / `Packages/` path
literal in the snippet as the scope to send.
While an asynchronous project command runs, every snippet, `read_only` or not,
is refused with `job_busy`.

Verifier menu handlers can explicitly declare `[BridgeReadOnlyMenu]` alongside
`[MenuItem("exact/menu/path")]`. The exact registered path then needs no fake
scope, checkpoint, or dirty-scene guard; descendants do not inherit permission.
The declaration promises inspection only, with no writes, scene switch, reload,
or play transition. Existing no-asset-write exemptions such as Refresh and Play
retain their disruption guard and remain unavailable inside batches.

Gate outcome describes validation independently of operation success. A mutation
failure before validation returns `mutation.success: false`, `gate.outcome:
"skipped"`, `gate.skipped: true`, `gate.skippedReason: "mutation_failed"`, and
null `validation`/`delta`. A completed checkpoint ID is retained. Preflight
refusals use `request_rejected`. Partial mutations still validate committed work;
the gate may pass while the batch operation fails. Check both fields. Existing
`gate.delta`, `gate.validation`, and `agentNextSteps` remain readable, and
`effectiveReadOnly` reports the request classification.

**Tool refusals are failures.** When a tool declines a call — `play_mode_required`,
`target_not_found`, `ambiguous_target`, `under_not_found`, `device_not_found`,
`paths_hint_required` raised by the tool itself, and so on — the result is a
failed mutation for every tool, embedded domains and extension packs included:
`mutation.success: false`, `mutation.output: null`, `isError: true`, and
`mutation.error` holding `code`, `message` and whatever detail the tool attached
(`candidates`, `matches`, `hidden_matches`, `detected`, `skipped`, `available`, …).
The tool's own recovery steps arrive in the envelope's `agentNextSteps`. A
refused mutating tool validates nothing (`gate.skippedReason: "mutation_failed"`).
Gate-free tools answer with the same object as a flat `{ "error": { … } }` body.
Branch on `isError` / `mutation.success` and read the detail from
`mutation.error`; there is no error object inside a successful `mutation.output`.

`unity_open_mcp_apply_fix` defaults to `dry_run: true`. Review the preview before
applying. Unsafe fixes require an explicit replacement target. A top-level
non-dry-run fix can restore touched files when application fails or introduces
new enforced errors; non-dry-run fixes are refused inside `batch_execute`
because that rollback snapshot is unavailable there. Applying a fix with
`gate: "off"` commits without rollback protection; the response carries
`rollbackDisabled: true` so the mutation is visible and the asset health must
be verified manually afterward. If a touched file cannot be backed up, the fix
is refused with `rollback_unavailable` before mutation; repair temporary-directory
space or file permissions before retrying.

Every issue can carry:

- `rootCause` — stable code for programmatic branching;
- `evidence` — instance-specific details;
- `fixCandidates` — available fixes and their safety flags;
- `remediation` — human-readable next action.

`scan_paths` and `validate_edit` include a canonical `issueId` on each issue
(use `profile: "balanced"` or `"full"` to retrieve issues). Copy it verbatim into
`apply_fix.issue_id`. Keys have four pipe-separated components; paths and issue
codes escape `%` as `%25` and `|` as `%7C`, so parsing recovers the exact fix
target. Do not replace delimiters with underscores or decode a key before
passing it to a tool. Regenerate checkpoints/baselines after changing the key
format; stored keys are not migrated. `issueId` is `null` for an issue that
cannot form a valid key (for example an extension rule with an empty asset path);
such an issue is listed but cannot be targeted by `apply_fix`. A non-dry-run
`apply_fix` with an unparseable `issue_id` fails with `invalid_issue_id`.

`mutation_explain` with a `checkpoint_id` follows the `delta` contract: when the
checkpoint or the fresh validation has failed rules it returns
`validation_incomplete` with `rulesFailed` instead of a delta.

## Output shaping

Heavy tools share:

- `profile`: `compact` (default), `balanced`, or `full`;
- `page_size` to bound a response;
- `cursor` from the previous `pagination.next_cursor`.

Profile-aware tools include `read_asset`, `search_assets`, `scene_get_data`,
`find_references`, `validate_edit`, `scan_paths`, `component_get`,
`ui_snapshot`, and `capabilities` itself. `capabilities.costHints` provides recommended starting
page sizes and expected cost bands.

Legacy `detail` and per-tool caps remain aliases when `page_size` is omitted.
Prefer `profile` plus uniform paging for new callers. With `scene_get_data`,
paged `scene.nodes` rows are flat: descendants appear on their own rows, without
nested `children` payloads. Each row carries its hierarchy `path`
(`Root/Child/Leaf`), so rows stay addressable across pages.

Mutating responses include compact per-call Unity console entries in `logs[]`.
Use `unity_senses_read_console` only when the global console buffer and stack
traces are needed. Besides `type`, it filters by several severities (`types`,
where `exception` / `assert` count as `error`), by message text (`contains`, a
case-insensitive substring; `pattern`, a case-sensitive .NET regex as in
`playtest_wait` `log.pattern`) and by console row (`since_index`). Each entry
carries its row `index`, and every response reports `nextSinceIndex` — pass it
back as `since_index` to read only what was logged since (a clear resets rows
to 0). An invalid `pattern` is `invalid_arguments`.

## Selected tool contracts

### `unity_open_mcp_batch_execute`

Runs multiple typed tools sequentially in one request to an already-open
Editor. All-read batches (including screenshots) need only `commands`, with no
`paths_hint`, checkpoint, gate, or undo group. Mixed/mutating batches require an
explicit union `paths_hint` and use one checkpoint/validation/delta cycle and
one undo group. Every nested schema and lifecycle is checked before step zero,
before scope enforcement or checkpoints. Refusals collect errors across all
steps, including unknown tools, unknown keys, missing fields, invalid values,
reload hazards, and server-polled operations. `fail_fast` defaults to
`true`; `gate` defaults to `enforce`. Successful earlier steps are not
automatically rolled back when a later step fails. A step the nested tool
refused is a failed step like any other: `status: "failed"` with the tool's
`error` object (code, message and its detail members) and, when the tool gave
them, its own `agentNextSteps`; it counts in `callFailureCount`, never in
`callSuccessCount`, and stops the batch under `fail_fast`. Nested steps that resolve
to the `restart_then_settle` lifecycle (`scene_open`, `scene_create` in Single
mode, `package_add` / `package_remove`, `asmdef_create` / `asmdef_modify`,
`build_set_target` / `build_set_defines`, `settings_set_player`,
`reimport_package`) are refused
with `batch_nested_reload_unsafe` — a domain reload or scene switch mid-batch
would silently abort every later step. `batch_execute` itself and `compile_check`
are also refused as nested steps.

`script_write` and `script_delete` are also refused because importing/deleting
scripts may reload the domain even without a later refresh. The preflight also
reports cross-step script-write/import hazards. Write scripts as top-level
calls, let compilation settle, then continue with a separate batch.

Steps that edit a prefab asset in place (`in_prefab`) share one load and one
save per run of consecutive steps on the same prefab, and a failed step drops
its run's edits; see
[Editing a prefab asset in place](#editing-a-prefab-asset-in-place-in_prefab).

A step whose **terminal result is produced by the MCP server** rather than by the
Editor dispatch is refused with `batch_step_requires_server_poll`.
`unity_senses_run_tests` is the case: it returns `{status: "started", runId}`
immediately and the server polls `test-results-<runId>.json` to turn that into a
real result — a top-level-route behavior the batch path does not have. Nested, the
step would be recorded `success` carrying the non-terminal `"started"` body and the
run's outcome would never reach the caller. Call it top-level.
`unity_open_mcp_inputsim_gesture`, `unity_open_mcp_playtest_wait` and
`unity_senses_capture_series` are refused the same way: each starts an operation
on the bridge's play-mode scheduler that the server polls, and no frame advances
while a batch holds the main thread.

Pre-flight refusals (`batch_tool_not_invokable`, `batch_nested_reload_unsafe`,
`batch_step_requires_server_poll`, `batch_too_many_commands`,
`batch_invalid_step`, `missing_parameter`) all happen **before** the dispatch
loop: no per-step result exists and nothing was committed. Read the aggregated
`mutation.error.message`; there is nothing to undo. Where a call is worth
spelling out, the refusal message also names it — a client that ignores
`tools/list_changed` cannot see a tool `manage_tools` just activated, so "use it
as a single top-level call" alone would be a dead end for it.
`recompile_scripts` names `unity_open_mcp_recompile_scripts {}` (no `paths_hint`
needed; it imports new scripts, waits for the compile and answers with its
result) and the same call through
`manage_tools {"action":"invoke","tool_name":"unity_open_mcp_recompile_scripts","arguments":{}}`;
`run_tests` names the `manage_tools` invoke route, which keeps the results-file
poll. Every call a hint names is one the bridge accepts as written.

Nestability is a separate axis from the capability surface's `batchCapable` flag,
which is about the headless batch-spawn fallback. Read the refusals above, not
that flag, to decide what may be a step.

This is live request batching, not headless Unity fallback. See
[Routing and lifecycle](routing-lifecycle.md).

### Target-selector conventions

The typed tools accept a small, consistent set of target selectors, with
aliases so chaining tools does not require renaming the id field each tool
emits:

| Tool family | Primary selector | Accepted aliases |
| --- | --- | --- |
| `invoke_method` | `object_id` | `instance_id`, `objectId` (what object handles from `scene_snapshot` / `spatial_query` / screenshot emit) |
| `object_get_data` / `object_modify` | `instance_id` | `asset_path` |
| `component_get` / `component_modify` / `component_add` | `path` + `type_name` (singular) | `instance_id` (host GameObject), `component_types` array (first element), `component_instance_id` |
| `component_destroy` | host `instance_id` + `component_types` (array) | `path` + `component_types` (note: takes the **host GameObject** id, not `component_instance_id`) |
| `gameobject_*` | `path` + `parent_path` / `name` | `instance_id` |
| `assets_delete` | `paths` (array) | — |

`instance_id` is the canonical live-instance selector and is preferred. When a
field value is itself an object reference (in `object_modify` / `component_modify`
`fields[].value`), accept `{"path": "..."}`, `{"asset_path": "..."}`,
`{"instance_id": N}`, or null. A scene-hierarchy `path` is resolved through the
hierarchy walker (and `GetComponent(fieldType)` for component-typed fields); a
value that cannot be resolved surfaces a per-field error and is **not** silently
written as null.

Negative instance IDs (e.g. `-4617212`) returned by creator tools
(`gameobject_create`, `ui_canvas_add`) are valid live-instance selectors — pass
them back verbatim to `gameobject_modify` / `component_modify` / `invoke_method`.
If a tool ever reports `GameObject not found (instance_id=0…)`, the id changed
across a domain reload; re-acquire it via `gameobject_find` (by name) and retry.
Paths and ids resolve in the loaded scenes and the open prefab stage, or in the
prefab asset `in_prefab` names; see
[GameObject containers](#gameobject-containers-loaded-scenes-the-prefab-stage-and-prefab-assets)
for which one a path picks, `ambiguous_path`, and the ids typed tools refuse.

#### `invoke_method` positional arguments

`invoke_method` converts `args[]` JSON values to the method's parameter types.
Beyond scalar types, it resolves:

- **`UnityEngine.Object` / `GameObject` / `Component` parameters** — pass a bare
  integer instance id, or a handle/selector object: `{"instance_id": N}`,
  `{"objectId": N}`, `{"path": "Root/Child"}`, or `{"name": "Child"}`.
- **`Scene` parameters** (e.g. `SceneManager.SetActiveScene(Scene)`,
  `MoveGameObjectToScene(GameObject, Scene)`) — pass `{"path": "Assets/Scenes/X.unity"}`,
  `{"scene_path": "..."}`, or `{"scene_name": "X"}`. The scene must be loaded
  first (`scene_open` Additive); an unloaded scene surfaces a clear
  `invocation_error`.
- **`Vector2` / `Vector3` / `Vector4` / `Color` / `Quaternion`** — pass a string
  array form (`"[1,2,3]"`) or object form (`"{x:1,y:2,z:3}"`).

Static methods resolve without `is_static: true` — the reflection lookup uses
both `Static` and `Instance` flags, so a `public static string Run()` on a
`static class` is found by `{type_name, method_name}` alone. `is_static` only
selects whether to instantiate/resolve a target (it no longer gates which
methods reflection can see). The `method_not_found` error lists the visible
candidates (prefixed `static ` for static members).

### `unity_senses_run_tests`

For suites that may exceed the host request timeout, opt into
[jobs](jobs.md#adopted-operations) with `tool_or_command: "unity_senses_run_tests"`
and an idempotency key. Job observation returns promptly and test execution keeps
its existing file handoff. The direct call described below is unchanged.

Results are retrieved by the server polling a results file under
`~/.unity-open-mcp/`, **not** via `unity_senses_pull_events` (which streams only
console/editor-state). `timeout_ms` is a client-side polling budget, not a
bridge parameter. When the filter matches zero tests, `TestRunnerApi.Execute`
runs nothing and the result carries `status: "completed"` with
`summary.total: 0` and a `note` — this looks like "no results" but is a no-match
filter, not a failure (`test_class` maps to NUnit `groupNames`, a partial/group
match). To run a single test method deterministically, invoke the test class or
method directly via `unity_open_mcp_invoke_method` — NUnit assertion failures
come back verbatim in the error.

`run_id` names the run this call **starts**; it is not a poll handle. There is no
polling step for the caller to perform — the call starts the run *and* waits out
`timeout_ms` for the results file, then returns the terminal result. Re-calling
with the id from a previous response used to start a *second* run under that id,
superseding the first and rewriting its pending marker with the second call's
(empty) filters — which read as "the declared params were dropped". The bridge now
refuses a `run_id` whose run is still in flight and says what the id is for.

A loaded scene with unsaved changes refuses the run with `scene_dirty` (code,
`dirtyScenes`, and `agentNextSteps` naming the `scene_save` call) before
anything is scheduled: the Test Framework asks "Scene(s) Have Been Modified"
before EditMode and PlayMode runs, and that native prompt blocks the Editor
until a human answers. `ignore_scene_dirty: true` starts the run anyway. The
bridge writes `test-started-<runId>.json` when the Test Framework reports
`RunStarted` and says so in its start answer (`startedMarker: true`); while that
marker is missing, the results poll watches for the blocked-main-thread
signature (stale instance heartbeat with the listener still answering `/ping`).
Sustained for 15 s, the call fails with `main_thread_blocked` naming the run
instead of waiting out `timeout_ms` — a stale heartbeat after `RunStarted` is
the tests themselves holding the main thread and is not treated as blocked. A
bridge whose start answer carries no `startedMarker` never writes the marker,
so the poll does not apply this check to it and waits for the results file.
The marker is removed with the run (finished, aborted or superseded) and when
a new run reuses the `run_id`.

`run_tests` also cannot be a nested `unity_open_mcp_batch_execute` step; the batch
route has no results poller and refuses it up-front with
`batch_step_requires_server_poll`.

A run that is aborted before its results land — superseded by a newer run,
aborted when play mode is entered mid-EditMode-run, cancelled by a domain
reload, or owned by an Editor process that is gone — writes a terminal
`test-results-<runId>.json` with `status: "aborted"` and a `reason`
(`superseded_by_run` | `playmode_entered` | `editor_process_gone`), so a polling
agent always sees a final state instead of timing out in silence. Each pending
marker records the Editor process that owns it, and the bridge finalizes markers
from a dead process on load — a killed/relaunched Editor no longer leaves one
sitting for the full one-hour TTL.
Unknown parameter keys are rejected with `validation_error` (the bridge
validates body keys against the declared parameter names, mirroring the MCP
schema's `additionalProperties: false`). The four **transport envelope keys**
— `gate`, `timeout_ms`, `ignore_scene_dirty`, `confirm_bypass` — are exempt:
the dispatcher consumes them off the raw body for every tool (gate policy,
queue timeout, scene-dirty guard, deny bypass), so they are valid on any tool
regardless of its parameter list. Without the exemption the server's
schema-default injection (`gate: "enforce"`, `timeout_ms: 30000`) made
registry-dispatched tools with no matching C# parameter (e.g.
`editor_status`) uncallable with default args. `unity_open_mcp_playtest_wait`
declares `timeout_ms` as its own parameter (the wait's wall-clock limit, up to
10 minutes): the server forwards it as sent instead of clamping it to the
host-safe request cap — the call itself only starts the wait and answers at once.
When a body carries a nested condition payload (`condition`, `start_on`), the
bridge reads every other parameter from the top level only, so a key inside the
payload (a project command's argument named `time`) never shadows a top-level
parameter.

### `unity_senses_pull_events`

Incremental console logs and editor-state transitions from a single
server-side SSE subscription. The first call opens the stream; later calls
return only new events (pass a stable `subscriber` id for a per-caller
cursor). The reader survives Unity restarts and domain reloads: every
reconnect re-resolves the bridge port and bearer token from the instance
lock under `~/.unity-open-mcp/instances/` (the bridge rotates its token on
each reload), reconnecting with exponential backoff — 2s doubling to a 30s
cap, reset after a successful connect. While the bridge is unreachable the
tool surfaces `bridge_unavailable` (with the last reconnect failure in
`lastError`); once the bridge returns, the next reconnect resumes the stream
without any agent action.

### Composed captures (`unity_senses_screenshot` / `unity_senses_capture_inline`)

`view: "composed"` is the player's frame: every camera by depth plus Screen
Space Overlay UI.

- **Size.** Without `width`/`height` the frame comes back at the game's own
  resolution — the Game view size, or the simulated screen of the Device
  Simulator device (`size: "native"` is implied and may be passed explicitly;
  it cannot be combined with width/height). With a `width`/`height` of another
  size the frame is fitted with its aspect kept and padded with black
  (letterbox), never stretched; the response then says `size: "fitted"`,
  `scaled_from: [w, h]` (the native frame) and `content_rect: [x, y, w, h]`
  (where the frame sits in the image, top-left origin).
- **Source.** In play mode the frame is the one the play-mode view rendered
  (`source: "play_mode_view"`): no Editor toolbar or tabs, and no device bezel in
  the Device Simulator. In edit mode the enabled cameras are composited by depth
  at the game's resolution (`source: "cameras"`; Overlay canvases do not render
  in edit mode — render a UI prefab or canvas with the
  [prefab view](#prefab-view-unity_senses_screenshot-view-prefab) instead). When the view's render target cannot be reached (an Editor
  without the Game view adapter), the frame falls back to `ScreenCapture`
  (`source: "screen_capture"`) with a `warning` that it may include Editor
  chrome. A `warning` also appears when the play-mode view is not the front tab
  of its dock area (a hidden tab does not render, so the frame is the last one
  it drew and may be stale), or when the view's last rendered frame differs
  from the game's screen size (the size just changed and has not rendered yet).
- **Safe area.** `overlay: "safe_area"` (composed only) tints the band outside
  the safe area — notch, home indicator, cutouts — and outlines the safe rect;
  the response repeats `safe_area` `[x, y, w, h]` in screen pixels (bottom-left
  origin). In the Game view the safe area is the whole screen. With no Game view
  or Device Simulator open there is no screen to draw it from: the capture is
  refused with `safe_area_unavailable`.
- **Errors.** `validation_error` (a composed width without height or the
  reverse, `size: "native"` with width/height, an overlay outside composed),
  `native_size_unavailable` (`view: "game"` with `size: "native"` before the
  Game view reports a size), `safe_area_unavailable` (above). Game view /
  Simulator errors (`game_view_unavailable`, `simulator_unavailable`, …) belong
  to [`unity_open_mcp_game_view`](playtest.md#errors).
- **What it was taken at.** Game and composed captures carry `capturedAt`:
  `mode` (`game` / `simulator`), the Game view `size` label or the Simulator
  `device`, `orientation`, `screen` `[w, h]`, the Simulator `safe_area`, and
  `playing`. `unity_senses_visual_compare` adds the same block for `view: "game"`.
  On an Editor without the Game view adapter `mode` is `unknown` with a `note`.
- **Crop, shrink, save.** Every view takes `region` `[x, y, w, h]` (image
  pixels, bottom-left origin — for `composed` at native size the game screen,
  the space of `ui_snapshot` rects; clipped to the image, a rect entirely outside
  it is `invalid_arguments`), `scale` (0.05–1) and `max_edge` (longest edge in
  pixels, never upscales), applied in that order to the returned image;
  `postProcess` reports `source_size`, the applied `region` and the final `size`,
  while `width` / `height` / `resolution` keep describing the capture.
  `unity_senses_screenshot` also takes `save_to`: a `.png` path or a directory
  (trailing slash, existing, or no extension) the final file is copied to,
  relative to the project root unless absolute (`~/` is the home directory). A
  target that resolves inside the project's `Assets/` or `Packages/` is refused
  however the path is written — relative, `./`, `..` or absolute — because the
  image would be imported. The response's `savedTo` is the full path.

Set the device or resolution first with
[`unity_open_mcp_game_view`](playtest.md#unity_open_mcp_game_view), then capture.
For animated content capture a frame-scheduled series instead of one-shot frames:
[`unity_senses_capture_series`](playtest.md#unity_senses_capture_series) reads the
same composed frame inside the player loop at `at_ms` / `every_ms` / `at_frames`
offsets (optionally after a `start_on` condition) and adds per-frame metrics and a
contact sheet.

`view: "game"` (Camera.main only) keeps its 1280×720 default; `size: "native"`
renders it at the game's resolution (`size: "native"` in the response, otherwise
`"requested"`). `scene` and `isolated` are unchanged; for scene, game and
isolated a missing width or height still defaults on its own (1280 / 720).

> **Capture-scaling fix.** Composed captures used to be scaled to the requested
> width/height (default 1280×720) — stretched whenever the aspect differed — and
> in play mode were read from whichever Editor panel was current, which could add
> Editor chrome, letterbox bars or the Simulator's device frame. Both were bugs.
> A composed capture without width/height is now the native frame, and a
> width/height of another aspect is padded instead of stretched; callers that pass
> width/height still get an image of exactly that size. This is a fix, not a
> breaking change.

### Prefab view (`unity_senses_screenshot` view `prefab`)

`view: "prefab"` renders a UI prefab (`asset_path`, as saved on disk) or a canvas
or panel of a loaded scene / the open prefab stage (`game_object_path`) in edit
mode, without touching a project scene. Use it for UI layout checks instead of
opening a scratch scene, instantiating the prefab and rendering a camera into a
`RenderTexture` by snippet.

- **How it renders.** The prefab is cloned into a preview scene
  (`EditorSceneManager.NewPreviewScene`) and drawn by a temporary camera of that
  scene through a Screen Space - Camera canvas. A prefab whose root has a Canvas
  keeps its own canvas and CanvasScaler, switched to Screen Space - Camera for the
  render (`prefab.canvas: "own"`; `render_mode` names the authored mode); a root
  without a Canvas but with root canvases below it switches each (World Space ones
  are skipped). A panel without a Canvas (RectTransform root) is wrapped in a
  temporary canvas (`prefab.canvas: "wrapped"`). An inactive root is activated on
  the clone (`activated: true`). The canvas update and a layout rebuild run before
  the one render, so layout groups, content size fitters and TextMesh Pro text are
  right on the first frame. Everything is destroyed and the preview scene closed
  afterwards, also when the render fails. Works with the built-in render pipeline
  and URP (`source: "preview_scene"`).
- **No side effects.** No project scene is loaded, unloaded, dirtied or changed
  and no asset is written; the scene list, active scene and preview-scene count
  are the same after the call. Scripts marked `[ExecuteAlways]` /
  `[ExecuteInEditMode]` run their edit-mode callbacks on the clone, as in any
  scene. Play mode is refused with `edit_mode_required` (every script of the clone
  would wake up in the running game) — capture the running screen with `composed`.
- **Screen size.** `width` + `height` (pixels), a Device Simulator `device` (an id
  from [`game_view`](playtest.md#unity_open_mcp_game_view) `list_devices`, exact or
  a unique substring) with an optional `orientation` (default portrait), or a
  fixed-resolution Game view `size_label` (e.g. `Open MCP 1080x1920`). With none of
  them, the game's own screen (the Game view size or the simulated device;
  `size: "native"`, and `capturedAt.note` says so). The image is rendered at that
  size (`size: "requested"`), never fitted.
- **CanvasScaler.** The base, in order: `scaler_from` (a prefab asset — its root
  canvas, else its first canvas with a CanvasScaler — or a GameObject path in a
  loaded scene / the open prefab stage — its root canvas); the rendered root
  canvas's own CanvasScaler; for a scene object, the root canvas it sits under;
  for a panel, the first screen-space canvas with a CanvasScaler in the loaded
  scenes (active scene first, hierarchy order, active canvases before inactive
  ones); otherwise Unity's CanvasScaler defaults (constant pixel size, scale 1). A
  prefab with its own canvas but no CanvasScaler and no other base renders at
  scale 1 (`from: "none"`). `canvas_scaler` then overrides single values:
  `ui_scale_mode` (`constant_pixel_size` / `scale_with_screen_size` /
  `constant_physical_size`), `scale_factor`, `reference_resolution` `[w, h]`,
  `screen_match_mode` (`match_width_or_height` / `expand` / `shrink`),
  `match_width_or_height` (0–1), `reference_pixels_per_unit`, `physical_unit`,
  `fallback_screen_dpi`, `default_sprite_dpi`. The response's `prefab.scaler`
  reports `from` (`scaler_from` / `own` / `parent_canvas` / `scene` / `default` /
  `none`), `from_path`, the `overrides` applied and the settings used;
  `prefab.scale_factor` is the canvas scale the render ended up with.
- **Safe area.** `overlay: "safe_area"` draws the named device's safe area for that
  orientation (the Simulator's when no size is passed; the whole screen otherwise),
  as on `composed`. `capturedAt` (`mode: "preview"`) repeats `device` / `size`,
  `orientation`, `screen` and `safe_area`. Game code that reads `Screen.safeArea`
  does not run in edit mode; the overlay shows where the unsafe band falls.
- **Background.** `background: "transparent"` keeps alpha 0 behind the UI; any other
  value is solid grey.
- **Out of scope.** A prefab whose root has neither a Canvas nor a RectTransform and
  no Canvas below it, or only World Space canvases, is refused with
  `not_a_ui_prefab` — place it in a scene and use `isolated`, `scene` or
  `unity_senses_screenshot_camera`.
- **Errors.** `missing_parameter` (no `asset_path` / `game_object_path`),
  `validation_error` (both sources, more than one size form, `orientation` without
  `device`, a bad `canvas_scaler` key or value, a non-fixed `size_label`, a
  prefab-view argument on another view), `asset_not_found`, `not_a_prefab`,
  `not_a_ui_prefab`, `device_not_found` (`available`) / `ambiguous_device`
  (`candidates`), `size_not_found` (`labels`), `scaler_not_found`,
  `native_size_unavailable`, `edit_mode_required`, `ugui_unavailable` (the view
  needs `com.unity.ugui`), and the shared resolver's codes for `game_object_path`
  (`gameobject_not_found`, `ambiguous_path`, …).

`region`, `scale`, `max_edge` and `save_to` work as for every view.

### `unity_senses_visual_compare`

Visual regression compare — capture a named reference snapshot, then diff a
later capture against it. A `compare` response carries `pixelDiffPercent`,
`mismatchedPixels`, `perceptualDistance` (8×8 average-hash Hamming distance —
tolerates minor anti-aliasing / compression drift), and `match`. The `match`
flag is true when `pixelDiffPercent <= sensitivity * 100` (default `sensitivity:
0.01` = 1% pixel diff); raise it for noisier scenes (dynamic backgrounds,
particle systems), set `0` for an exact match. On a non-zero diff the tool
returns an **inline diff image** (mismatched pixels highlighted red over the
current frame) as an MCP image content block — same `inlineImage` unwrap
mechanism `capture_inline` uses. Set `include_diff_image: false` to receive
metrics only.

References persist as flat named files under
`~/.unity-open-mcp/screenshots/references/` (`<name>.png` + `<name>.meta.json`);
`name` rejects path separators and traversal. The compare resamples the current
capture to the reference dimensions when they differ, so the diff is
resolution-stable across captures at different sizes. Per-channel drift up to an
epsilon (8) counts as equal, so sub-threshold AA noise does not register as a
regression. (Named "reference snapshot" / "visual compare" rather than
"baseline" — that name is taken by the verify-issue baseline tools
`baseline_create` / `regression_check`, which compare compiler-error /
project-health snapshots, not images.)

### `unity_open_mcp_manage_tools`

Activation is **additive** (activating one group never drops another). After
`activate` / `activate_for` the server emits `notifications/tools/list_changed`,
but newly-activated tools only appear in your tool list if your client honors
that notification and re-issues `tools/list`. If the tools do not show up,
manually re-request the tool list, or route the tool by id through
`batch_execute` (which works regardless of `listChanged` support).

### `unity_open_mcp_read_compile_errors`

The server first makes a bounded read-only `GET /compile-state` probe. A completed
CompilationPipeline generation whose source content still matches is authoritative:
`status` is `no_errors_found`, `compile_failed`, `currently_compiling`, or
`assembly_stale`. The response records `generation`, `sourceMatches`,
`beforeAssemblyMtimeMs`, and `afterAssemblyMtimeMs` (Unix milliseconds). Touching
unchanged content does not invalidate a confirmed compile. Editing source does.
`compile_failed` outranks `assembly_stale`: a failed compile keeps reporting its
diagnostics until the next compile finishes, with `sourceMatches: false` when the
sources changed in between. `errorSource` names where `errors` came from:
normally `CompilationPipeline`; `Editor.log` when Unity reports a failed compile
the bridge never observed (for example the Editor-startup compile, which runs
before the bridge loads), in which case the log's compiler diagnostics become
`errors` instead of `historicalLogErrors`. The fingerprint covers `.cs`,
`.asmdef` and `.asmref` files only; project-settings and package-manifest edits
start their own compile and never flip a clean generation to `assembly_stale` on
their own.
Right after a domain reload the bridge recomputes that fingerprint in the
background; until the pass completes it reports `indeterminate` — never
`assembly_stale` — with `indeterminateReason: "fingerprint_pending"`. An Editor
that has compiled nothing since it started (it loaded assemblies an earlier
session built) has no generation to certify: `indeterminateReason:
"no_compile_this_session"`. Waiting never changes that, so neither this read nor
the `editor_status` wait holds for it; the answer's step is
`recompile_scripts {}`, which compiles and answers with the verified state.
A diagnostic that two interleaved compiler outputs logged a second time, with a
fragment of a compiler command line glued to its path or message, is listed once
(the clean copy), in `errors`, `errorCount` and `historicalLogErrors` alike. A live `currently_compiling` or `pending` answer names the
`editor_status` wait (with `after_generation`) in its headline and
`agentNextSteps`.
Old log errors and issues remain separately in `historicalLogErrors` and
`historicalLogIssues`; they do not override a confirmed current compile.

Every answer carries `determinacy`: `current` (backed by the live Editor —
a compile generation, or its instance lock as below), `log_evidence` (offline
log errors or issues no compile generation confirms), or `indeterminate`.

**The live Editor is reachable but gives no determinate state.** Its instance
lock is fresh (it is compiling, reloading, changing play mode, its main thread
is busy — an unfocused Editor can take over a second per main-thread hop — or
its fingerprint is still warming), but `/compile-state` did not answer or
answered `indeterminate`. A settled Editor is asked again for up to ~3 s.
After that the answer comes from the lock's compile block, never from the log
alone: `compileSource: "instance_lock"`, `_source: "local"`, `generation`,
`pending`, `running`, `lastCompileFailed`, `editorPhase`, `transition`,
`liveProbe` (`unanswered` / `indeterminate`). A compile running or requested is
`currently_compiling`; a last compile that failed stays `compile_failed` (with
the log's current diagnostics as `errors`, `errorSource: "Editor.log"`);
anything else is `indeterminate` with the last generation's outcome in the
headline and the `editor_status {"wait_until":"idle"}` call in
`agentNextSteps` — never a clean verdict.

**Offline (no live Editor, or a dead bridge).** The log is read alone only
then, and its errors are classified first. Unity writes no timestamp on a
compile block, but it ends every script build with
`*** Tundra build success|failed|interrupted`. An error is **historical**
(`historical: true`, `historicalReason`) and never drives `status` when it was
logged before a later successful build (`superseded_by_later_build`), when the
log was last written before the newest `Library/ScriptAssemblies` DLL
(`log_predates_assemblies`), or when the cited file under `Assets/` (or an
absolute path) is gone (`source_missing`) or shorter than the cited line
(`source_changed`). Historical errors are listed in `historicalLogErrors`;
`errors` holds only the current ones, and `lastLogBuild` names the last build's
outcome. Source paths containing parentheses keep their complete path before
the line and column are checked, and the staleness checks below compare that
same file. A read with no current errors is
**`indeterminate`** — never `no_errors_found`: no compile generation backs it, and the log can predate the
edits, come from another Editor session or miss a compile still running. The
raw verdict stays in `logVerdict`, and `agentNextSteps` names the way to a
determinate answer (open the project / headless `compile_check` with no
Editor; the `editor_status` wait when an Editor is there).

Besides CSxxxx diagnostics, the log scan reports package- and assembly-level
`issues` (`kind`: `editor_fd_exhaustion`, `package_install_failed`,
`assembly_resolution`, `package_deprecated`, `package_manager_error`).
`package_install_failed` carries `package` and `reason` and comes from two
sources: UPM's untagged "One or more packages could not be added to the local
file system:" block (one issue per indented `<package>: <reason>` line, e.g.
`TAR_ENTRY_ERROR: ENOSPC` on a full disk), and a cross-check of
`Packages/packages-lock.json` against `Library/PackageCache` (a `registry` or
`git` package with no `<name>@*` folder; skipped while the cache folder is
absent or empty). A missing package surfaces as CS0234/CS0246 in the packages
that depend on it, so when an install failure is present the `headline` names
it first and calls those compiler errors a consequence. The `hint` points at
the remedy: free disk space for ENOSPC, check the network for download
errors, otherwise delete the package's cache folder; then reopen the project
(or run `compile_check` headless) so UPM re-resolves.

Offline answers also carry the following freshness and authorship caveats. The
tool never spawns Unity.

Resolves the authoritative `Editor.log` per platform. Unity 6000.5+ writes a
project-relative log (`<project>/Logs/Editor.log`); pre-6000.5 writes the global
per-user log. When **both** exist, the resolver picks the **freshest** (newest
mtime): a project opened in 6000.5+ at some point leaves a stale
`<project>/Logs/Editor.log` on disk, and re-opening it under a pre-6000.5 Unity
makes the live editor write the global log while the project log lingers.
Existence-only resolution read the stale project log; the freshness comparison
prefers whichever file was written most recently (reported as
`logSource: "global_log_fresher"` when the global log wins).

When a live editor holds the project (known from the instance lock) and the
resolved log looks frozen (implausibly small — the signature of a batch spawn
that rotated `Editor.log` to `Editor-prev.log` while the live editor keeps
writing to the rotated file), it falls back to `Editor-prev.log` and reports
`logSource: "prev_log_live_editor"` in the response. When an assembly is stuck
in a failed-compile state, `AssetDatabase.Refresh` no-ops and the response
carries `staleLogSuspected` — force a recompile
(`unity_open_mcp_recompile_scripts`; `compile_check` with the Editor closed)
before trusting the errors. A headless `compile_check` reports `status`
(`compile_passed` / `compile_failed` / `compile_timeout`), `errors[]`, and
`assembliesChecked` with its `assembliesSource`: `compilation` when it observed
the compile itself; `startup_compile` when the batch Editor had already
compiled at startup, before the check subscribed — the count is then the
project assemblies whose `Library/ScriptAssemblies` DLL that run wrote; or
`up_to_date` (count 0) when no DLL needed rebuilding. `projectAssemblies` is the
total. `compile_check` itself
short-circuits with `editor_instance_locked` **before** spawning when a live
editor holds the project, avoiding the spawn that would rotate the log in the
first place.

The log-mtime comparison behind `staleLogSuspected` cannot catch every case:
unrelated asset imports keep appending to `Editor.log`, so the **file** can be
fresh while the error **block** inside it is old, and Unity writes no timestamp
on or around a compile block to anchor against. The built-assembly set is the
anchor that does work — a cited source newer than the newest
`Library/ScriptAssemblies/*.dll` proves no compile has *completed* since that
file was edited, so the block necessarily comes from an earlier compile. The
response reports that as `errorsMayPredateEdits: true` +
`errorsMayPredateEditsFiles[]` + `errorsMayPredateEditsHint`, and the `headline`
carries the caveat inline. Distinct from `staleAssembly` (which scans all of
`Assets/`): this names the files the reported errors actually cite — the code an
agent is about to re-read.

When the log is stale (a cited source is newer than the log) **or** authored by
a different Unity (a version mismatch), the top-level `status` is downgraded to
`"stale_log"` and `unhealthy` is suppressed — the `errors[]` are still attached
as evidence, but the headline makes clear they **may not apply** to the running
editor and must be confirmed by a genuine recompile before acting on them. The
raw verdict (what the log literally says) is preserved in `logVerdict`. An agent
that branches on `unhealthy` will not treat phantom errors as a hard failure.

The response also carries `staleAssembly: true` when at least one
`Assets/**/*.cs` source is newer than the newest `Library/ScriptAssemblies/*.dll`
— the running assembly predates the latest source (Unity's incremental compiler
no-op'd a recompile), so a clean log says nothing about the current code until
the assembly is rebuilt. When that flag is set **with errors**, the `headline`
itself carries the may-predate caveat (not only the separate
`staleAssemblyHint` field) — errors parsed from a compile that predates the
newest on-disk source must not be acted on as fact. Call
`unity_open_mcp_recompile_scripts`, then re-read compile errors. That tool lives
in the non-default `typed-editor` group, so
every hint and description that names it also carries the concrete
`manage_tools` activation call: the strings come from one helper
(`tool-hint.ts`) that resolves a tool's group from the registry and appends the
activation call automatically, and a unit test asserts that no emitted hint or
tool description names a non-default tool without it. The helper also refuses
to prescribe an activation call for a name that is not a registered tool (the
registered name list is pushed to it from `tools/index.ts`, and tests pin
group-table ↔ registry parity plus every call site), so a hint can no longer
send an agent to activate a group for a tool that does not exist.

When `logSource` is a `prev_log_*` value (the resolver fell back to the
ROTATED `Editor-prev.log`) and the read finds no errors, the `indeterminate`
headline says the read came from the rotated log while a live Editor may be
writing a different one.

When the log header was parseable (a short `-batchmode` run usually fits in the
tail; a long live-editor session usually does not), the response also carries
log-authorship fields that identify **which Unity wrote the log**:
`logUnityVersion` (from the `Unity Editor version:` header line), `logBatchMode`
(from `Batch mode:`), `logDate`, and `liveUnityVersion` (the live bridge's
version, from the instance lock). On a version mismatch the response adds
`logAuthorshipMismatch: true` + `logAuthorshipHint` warning that the errors
**cannot all occur** in the live editor — a batch run of a newer Unity leaves
errors (e.g. an API deprecation that is only an error on that version) that the
live editor never produced. Do **not** "fix" those files or refuse to continue on
a `compile_failed` signal from a log whose version differs from the live editor;
the inverse of the stale-log trap is just as dangerous.

### `unity_open_mcp_recompile_scripts`

A deterministic "recompile and tell me the result" primitive. Use it after
editing or adding C# — Unity's incremental compiler can leave the running
assembly stale after `assets_refresh` / `execute_csharp`.

1. **Imports scripts Unity has not seen.** New or deleted `.cs` / `.asmdef` /
   `.asmref` files written outside Unity (under `Assets/` and local or embedded
   packages) are brought in first: new files with a scoped import (the topmost
   folder Unity does not know, recursively, or the file), a deletion with one
   `AssetDatabase.Refresh`. Without this a new type is in no assembly and every
   use of it fails with CS0103 / CS0246. An `.asmdef` / `.asmref` edited on
   disk is re-imported too (its text differs from the imported one): the
   compile reads an assembly definition from its import, so an edit Unity has
   not imported would compile with the old references, defines and
   constraints. `mutation.output.scriptImport` reports `action` (`none` /
   `imported` / `refreshed`) and the paths (`newScripts`,
   `modifiedAssemblyDefinitions`, `deletedScripts` with their counts). When the
   compile's domain reload closes the bridge's response, the server reads the
   import back from `/compile-state` and puts it in the same place
   (`readBackAfterReload: true`). The refresh a
   deletion needs treats open scenes that changed on disk like
   [`assets_refresh`](#refreshes-and-open-scenes-changed-on-disk): a clean one is
   reloaded in place (`scriptImport.reloadedScenes`), and otherwise the call
   fails with `open_scene_changed_on_disk` before any compile is requested.
2. **Requests the compile** (`CompilationPipeline.RequestScriptCompilation()`)
   and reports the request: `status: "compile_requested"`, `dllMtimeBefore` /
   `dllMtimeAfter` (newest `Library/ScriptAssemblies/*.dll` mtime, UTC ticks),
   `recompiled`, `compileGenerationAtStart`.
3. **Waits for that compile and answers with it.** The MCP server runs the
   `editor_status` wait keyed to the call's generation, through the domain
   reload (which usually closes the bridge's response — `triggeredReload: true`
   then stays on the answer). Top-level `status`: `compiled` (`compile.status`
   `no_errors_found`, or `assembly_stale` when sources changed again during the
   compile), `compile_failed`, `no_compile_ran`, `compile_unverified`, or the
   wait's error code (`bridge_compile_failed` when the bridge did not come
   back). `compile: {generationAtStart, generation, status, errorCount,
   errorSource, ran, errors (first 5), transitionsSeen, waitedMs}` and a
   `headline` carry the result. The wait runs inside the call for what is left
   of ~40 s; a longer compile answers `status: "compiling"` with the `job_id`
   of the [`jobs`](jobs.md) wait that continues (its result is the compile
   status and error count). The CLI waits inline.

**A failed compile is a failed call** (decision for the compile-type tools):
`isError: true`, `mutation.success: false` and `mutation.error` =
`{code: "compile_failed", message, errorCount, generation, errors}` — the same
refusal shape as any failed tool call — with `mutation.output` kept. Its
`agentNextSteps` lead with the failure and the first error; the gate's
"Gate passed" line (it only validated assets, before the compile ran) and the
bridge's wait advice are dropped. `_compileVerify` is not attached to this tool:
the compile result supersedes that pre-compile snapshot (other compile-reload
tools keep the additive annotation).

`assets_refresh` follows the same contract **when it started a compile**
(`compileDue`, a pending or running compile, or a generation past its start):
it waits and answers with the compile, and a failed compile fails the call
(the import itself is kept). A refresh that started no compile answers at
once, unchanged.

`paths_hint` is optional and defaults to `["Assets"]` on every route (direct,
`manage_tools` invoke; inside `batch_execute` the tool is refused as
reload-unsafe either way). The call is disruptive: refused with `scene_dirty`
while a loaded scene has unsaved changes (`ignore_scene_dirty` opts out).
`compile_request_failed` means `RequestScriptCompilation` itself threw; nothing
was compiled.

### Refreshes and open scenes changed on disk

When a scene file that is open in the Editor changes on disk (a `git checkout`,
a code generator, YAML written by an agent) and a refresh then reimports it,
Unity asks what to do in its native "Scene(s) Have Been Modified" dialog; a
prefab stage with unsaved changes whose prefab changed asks "Prefab Has Been
Changed on Disk". Either dialog blocks the main thread until a human answers it,
and no tool can. A refresh started by a tool never leaves one behind:
`assets_refresh`, `execute_menu "Assets/Refresh"`, the refresh `recompile_scripts`
runs for a deleted script, and the project refresh other tools run after their
own edit (`assets_create_folder` / `_copy` / `_move` / `_delete`,
`scene_create`, `material_create`, `reserialize`, tag and layer edits, the
animation and sprite-atlas domain tools, an `apply_fix` rollback) all check the
open scenes first. "Changed" means the file's content no longer matches what the
AssetDatabase last imported — exactly the files a refresh reimports — so a
scene opened after its file changed still counts.

- **A clean open scene that changed** is closed before the refresh and reopened
  in place after it: loaded or unloaded as before, the same hierarchy order, the
  same active scene. Nothing is lost (it had no unsaved edits); the scene now
  shows the file on disk. `assets_refresh` lists it in `reloadedScenes`
  (`[]` when none), `execute_menu "Assets/Refresh"` answers
  `{menuPath, executed: true, reloadedScenes}`.
- **Otherwise the refresh is refused before it runs** with
  `open_scene_changed_on_disk` (a failed call; the error carries
  `scenes: [{path, reason}]` and `prefabStage`): `reason` `unsaved_changes`
  (choose: `scene_save` keeps the in-memory edits and overwrites the change on
  disk; `scene_open` with `ignore_scene_dirty: true` takes the disk version and
  drops the edits — then retry), `file_missing` (the open scene's file is gone),
  `play_mode` (stop play mode, then retry: in edit mode the scene is reloaded),
  or `prefabStage` (`prefab_save` keeps the stage's edits, `prefab_close
  {"save": false}` takes the disk version). `agentNextSteps` names the exact
  calls. A clean prefab stage needs nothing: Unity reloads it without asking.
- The other tools' follow-up refresh is skipped instead of failing a call whose
  own edit already happened; the call's `logs` carry a warning naming the scene.
  Resolve it, then run `assets_refresh`.
- An `execute_csharp` snippet that refreshes or imports itself
  (`AssetDatabase.Refresh`, `ImportAsset`, …) cannot be wrapped, so it is refused
  with `open_scene_changed_on_disk` before it runs while any open scene (clean
  or not — a clean one is listed with `reason: "changed"`) or the prefab stage
  changed on disk. Run `assets_refresh` first, then the snippet.

Unity's own refresh (Auto Refresh when the Editor window regains focus) is not
a tool call and can still raise the dialog; run `assets_refresh` after changing
an open scene on disk instead of switching to the Editor.

### `unity_open_mcp_upgrade`

Plans or applies the same single-project update shown in the bridge window's
**Status → Updates** section. It lives in the `typed-editor` group and defaults
to `dry_run: true`. `target_version` accepts a plain `X.Y.Z`; when omitted, the
MCP server resolves the latest npm release before forwarding the call, and for
an apply whose preview will re-pin through UPM it also confirms that the
`bridge-v<version>` release tag exists (`release_tag_unavailable` otherwise).
The bridge tool itself performs no network I/O, so it never blocks the Editor
main thread; a direct bridge caller must pass `target_version` or run
**Check latest** in the bridge window first (`target_version_required`).
Category flags independently
select UPM, project configs, home configs, and agent-facing prose.

The preview reports each file, pins found, intended action, and skip reason.
Home-scoped entries that belong to another project, have no ownership marker,
or share a file with another project are skipped. Apply writes one-time `.bak`
files for configs/prose, then schedules one atomic verify + bridge UPM request
and returns before a possible domain reload. Embedded and `file:` bridge installs
never have their packages replaced; their selected config/prose updates remain
available. Restart MCP clients after apply so they reload their configuration.

The preview is a read: it answers with unsaved scenes open and while an
asynchronous project command runs, skips the reload wait, and may run as a
`batch_execute` step. Only the apply has the `restart_then_settle` lifecycle:
save open scenes first (it is refused with `scene_dirty` otherwise), and it is
refused with `job_busy` during a project job and inside a batch.

### `unity_open_mcp_execute_csharp`

The snippet is compiled into its **own** assembly (`UnityOpenMcpSnippet`), so it
sees only the `public` surface of the project's assemblies. An `internal` member
— the natural visibility for a testable seam — reports as `CS0117` ("does not
contain a definition for"), `CS0122`, or `CS1061`, which reads like a typo. The
`compilation_error` message appends a note naming the assembly boundary and the
reflection recipe (`typeof(T).GetMethod(name, BindingFlags.NonPublic | …)`)
whenever one of those diagnostics is present. For a seam you will call more than
once, prefer making it public or exercising it from a test assembly with
`InternalsVisibleTo` via `unity_senses_run_tests` — reflection loses
compile-time checking.

The lifecycle of a call follows the snippet's text, and the response reports it
in `lifecycle`. One classification decides it, the dirty-scene guard and whether
`read_only` is honoured:

| Snippet | `lifecycle` | With an unsaved scene open |
|---|---|---|
| `read_only: true` probe | `none` | runs |
| writes assets or objects (`SerializedObject`, `AssetDatabase.CreateAsset` / `SaveAssets`, `EditorPrefs`) | `editor_settle` | runs |
| saves scenes (`EditorSceneManager.SaveScene` / `SaveOpenScenes`) | `editor_settle` | runs; refused with `scene_dirty` only when a dirty scene is untitled, because saving it opens Unity's native save dialog |
| can compile, reload, import, switch the scene or prefab stage, change play mode, run a menu item, build, run tests or raise a save prompt | `restart_then_settle` | refused with `scene_dirty` |
| resolves a member by a computed name (`GetMethod(name)`, `GetMethods()` + `Invoke`, `SendMessage(name)`), or has no code | `restart_then_settle` | refused with `scene_dirty` |

The disruptive row is a deny-list of API names matched anywhere in the text,
string literals and comments included, without their declaring type:
`RequestScriptCompilation`, `RequestScriptReload`, `SetScriptingDefineSymbols*`,
`PlayerSettings` writes, `AssetDatabase.Refresh` / `ImportAsset` /
`ImportPackage` / `MoveAsset` / `DeleteAsset`, `SaveAndReimport`,
`OpenScene` / `NewScene` / `CloseScene` / `LoadScene*` /
`RestoreSceneManagerSetup`, `AssetDatabase.OpenAsset`, `OpenPrefab` /
`GoToMainStage`, `EnterPlaymode` / `ExitPlaymode` / `isPlaying =`,
`ExecuteMenuItem`, `BuildPlayer`, `SwitchActiveBuildTarget`,
`PackageManager.Client.Add` / `Remove`, `TestRunnerApi`,
`*IfUserWantsTo` / `SaveSceneAs`, `EditorApplication.Exit` / `OpenProject`, and
a file write that names a `.cs` / `.asmdef` / `.dll` / `manifest.json`. A listed
name in a reflective lookup (`GetMethod("OpenScene")`) counts too. The list errs
towards refusing; `ignore_scene_dirty: true` is the override, and the
`scene_dirty` refusal names the call that put the snippet on the list. It is a
heuristic over the text, not a sandbox: what a project method does when the
snippet calls it is not visible. A `read_only: true` snippet is held to the same
list (and to scene saves), but a computed member name alone does not override
the assertion. Nested in `batch_execute`, only a `read_only` snippet is accepted.

A snippet that **requests a domain reload** (`EditorUtility.RequestScriptReload()`)
is answered before the reload runs: the bridge holds the reload until the
response is written, so the snippet's return value arrives with
`reloadRequested: true`, `reloadTiming` and a step naming
`unity_open_mcp_editor_status {"wait_until":"idle"}`; the next call waits for
the reload by itself. `reloadTiming` is `after_response`, or `after_play_mode`
in play mode under *Script Changes While Playing: Recompile After Finished
Playing*, where Unity runs it only when play mode ends. Under the other two
settings the reload runs in play mode and play continues. A snippet that
requests a compile (`CompilationPipeline.RequestScriptCompilation()`) is
likewise answered at once with its result and `compile.generationAtStart`;
wait with `{"wait_until":"idle","after_generation":N}` for the compile and its
reload ([bridge contract](bridge-http.md#compile-handshake-and-reload-answers)).

Guessed names get a lookup instead of a bare diagnostic. For `CS0234` / `CS0246`
the message appends a "DID YOU MEAN" section listing loaded types whose simple
name matches, with their full names and assemblies (a qualified guess the
compiler reports by its first segment, such as `Game.Wrong.PlayerView`, is
resolved by its last segment); for `CS1061` / `CS0117` it lists the closest
member names on the type (project types include non-public members, marked).
The same data is structured as `error.didYouMean` (`types[]`: `name`,
`candidates`; `members[]`: `type`, `member`, `closest`), and `agentNextSteps`
points at `find_members` for anything not found.

A snippet that re-implements a typed tool (installs a per-frame hook with
`Application.onBeforeRender` or keeps data in `AppDomain.CurrentDomain` —
`playtest_probe` —, edits a prefab through
`PrefabUtility.LoadPrefabContents` — the typed tools' `in_prefab` —, reads or
writes `PlayerPrefs`, sets `Time.timeScale`, saves a scene, calls a method or
reads a private field by reflection, `GameObject.Find`,
`AssetDatabase.FindAssets`) gets an advisory
top-level `typedToolHints` array naming that tool (at most three). It never
changes the result.

When the assembly is stale (a source is newer than the newest built DLL), the
response carries a top-level `staleAssembly: true` + `warning` alongside the
`_staleDomain` evidence — the snippet ran against the **pre-edit** code. When
that coincides with the `editor_fd_exhaustion` signature in the freshest
`Editor.log`, the call **fails** with `editor_build_wedged` instead: the build
driver is dead, edits are on disk but were never compiled, and no recompile
clears it. Discard anything concluded from results returned since.

Snippets and compiles are cached per domain: an identical snippet re-run reuses
its loaded assembly (no recompile, no fresh `Assembly.Load`), and the Roslyn
metadata references are built once per domain through streams that hold no file
descriptors open. As a tripwire, once the Editor process passes 80% of Mono's
~1024 fd ceiling the response's `agentNextSteps` carries an fd-pressure
advisory (elevated at ≥80%, CRITICAL at ≥90%) recommending a domain reload —
which releases leaked descriptors — and a `resource_pressure` check. The
advisory honours `resourcePressure.fdCeiling` from
`.unity-open-mcp/settings.json`, the same override `resource_pressure` reads,
so a project on a non-Mono ceiling does not get two contradicting verdicts.

### `unity_open_mcp_execute_menu`

Runs on Unity's main thread and blocks until the menu returns. It accepts
`timeout_ms` with the same semantics and host-safe cap as `execute_csharp`
(~55s — above that the MCP host aborts the `tools/call` before the bridge can
return a structured envelope). Raise it for a genuinely slow menu:
`Assets/Refresh` after an `AssetPostprocessor.GetVersion()` bump reimports the
whole content tree.

A `timeout` response is a wait that elapsed, **not** a failure — the menu is
usually still running and completes. Confirm with `editor_status` or an asset
probe; a blind retry of an authoring menu can double-write assets. The timeout
envelope's `agentNextSteps` says exactly this.

`Assets/Refresh` is the menu form of `assets_refresh`, not a read-only menu: it
imports changed files, runs their postprocessors and can start a compile and
domain reload. It is a gated mutation with `assets_refresh`'s lifecycle
(`editor_settle`, no dirty-scene guard) and default scope (`Assets` when
`paths_hint` is empty), and its envelope carries the same `compile` block. It
handles open scenes that changed on disk like `assets_refresh` (reloaded in
place, or refused with `open_scene_changed_on_disk` — see
[Refreshes and open scenes changed on disk](#refreshes-and-open-scenes-changed-on-disk))
and answers `{menuPath, executed: true, reloadedScenes}` instead of `"ok"`.

A menu that does not run answers with one of two codes: `menu_not_found` (no
item is registered at that path — fix the path) or `menu_disabled` (the item
exists but its validate function rejected the current Editor state, for
example nothing is selected — change the selection or state, not the path).
On an Editor whose menu registry cannot be queried the two fold into
`menu_not_found` with a message saying "does not exist, or it is disabled".

`paths_hint` is required for a mutating menu path **even with `gate: "off"`** —
it is the declared mutation scope recorded in the audit trail, not only the
gate's validation scope, and there is no whole-project fallback (read-only menu
paths waive it). The refusal happens before dispatch, so the envelope reports
`gate.skippedReason: "request_rejected"` — the gate never ran.

Menus that open a **modal dialog** (material/scene converters, importer
prompts) hold the main thread for as long as the dialog is open, wedging this
and every subsequent call. No tool can dismiss a modal; `bridge_status` reports
the state as `wedged` / `main_thread_wedged` so it is not mistaken for a compile
failure. Prefer the non-interactive API.

### GameObject containers: loaded scenes, the prefab stage and prefab assets

Every typed tool that takes `game_object_path`, `parent_path`, `instance_id` or
a by-name selector (`gameobject_*`, `component_*`, `prefab_*`, `selection_set`,
`scene_focus`, object-reference values in `component_modify` / `object_modify`,
and the embedded domains such as `ui_*`, `light_*`, `navigation_*`) resolves
it through one resolver. A GameObject lives in a **container**: a loaded scene,
the open **prefab stage** (`prefab_open`), whose contents Unity keeps in a
preview scene, or a **prefab asset** the call names with `in_prefab` and the
bridge edits in place ([below](#editing-a-prefab-asset-in-place-in_prefab)).

- **Paths in the prefab stage** start at the prefab root (`Panel/Child`). The
  wrapper Unity adds around a UI prefab is accepted too
  (`Canvas (Environment)/Panel/Child`); objects of that environment are not
  part of the prefab and are never edited. `prefab_open` returns `rootPath`,
  `rootInstanceId`, `container` and `autoSave`.
- **Which container a path resolves in.** A path (or name) that matches in one
  container resolves there. When it matches in several, the candidates narrow
  in this order: the container the call names with `scene_path` (a loaded
  scene's path, or the open stage's prefab asset path; `scene_name` names a
  scene) — binding, a path missing there is `gameobject_not_found` /
  `parent_not_found` even if it exists elsewhere; containers whose path (or a
  folder holding it) is in `paths_hint`; the open prefab stage; the active
  scene. If more than one is left the call is refused with `ambiguous_path`:
  `error.candidates` lists each match's `container`, `path` and `instanceId`,
  and `agentNextSteps` names the `scene_path` to retry with. A path is never
  resolved in "the first loaded scene" by load order. Within one container the
  first match in hierarchy order wins, as before. `scene_path` is accepted by
  every typed tool that takes `game_object_path` or `parent_path`.
- **Instance ids** resolve through the Unity API to a GameObject of a loaded
  scene or of the open stage's prefab contents. Other ids are refused, never
  edited: `persistent_object` (an object inside an asset on disk, e.g. a prefab
  asset's child — pass the prefab as `in_prefab` and address the object by its
  path, or open the prefab with `prefab_open` and address the stage object),
  `preview_scene_object` (another preview scene, or the stage's
  environment), `not_a_gameobject` (a Component — the error names its
  GameObject's `instanceId` — or any other object type). An id that no longer
  exists falls back to the path / name, as before.
- **Results** carry `container` (`{"kind":"scene","path":"Assets/…unity"}`, an
  untitled scene adds its `name`, `{"kind":"prefab_stage","path":"Assets/…prefab"}`,
  or `{"kind":"prefab_asset",…}` for `in_prefab`) next to the unchanged `path`,
  which is canonical: relative to the prefab root for a prefab object. Component results name the host as `gameObjectPath`.
- **Returned ids.** An `instanceId` a create / add tool returns is one the next
  call accepts. For a scene object it is the GameObject's id — pass it as
  `instance_id` / `parent_instance_id`. A tool that adds a component
  (`ui_canvas_add`, `ui_layout_group_add`, `light_add`, `audio_source_add`,
  `constraint_add`, `lod_group_configure`, `navigation_*_add`,
  `timeline_director_bind`, `cinemachine_brain_ensure`) returns its host
  GameObject's id as `instanceId` and the component's own id as
  `componentInstanceId` — pass that as `component_instance_id` to
  `component_get` / `component_modify`, or as an object-reference value. An
  asset creator's `instanceId` is the asset's (`object_get_data`, object
  references, the asset's own tools where they take `instance_id`). The
  domain read tools that list components on hosts (`cinemachine_camera_list`,
  `navigation_list`, `audio_listener_get`, `reflection_probe_get`) and the
  Cinemachine pipeline setters (`cinemachine_set_body` / `_set_noise`) answer
  the same way: `instanceId` is the host GameObject, `componentInstanceId` the
  component (`navigation_get` nests its `components[]` under the host, each with
  its own id). Every domain `*instance_id` parameter takes the full 8-byte
  EntityId of Unity 6000.5+ as a string or a number.
  `spriteatlas_create` returns none: every atlas tool takes the `path`.
- **New roots.** `gameobject_create`, `prefab_instantiate`, `ui_canvas_add` and
  the domain creators (`probuilder_create_shape`, `cinemachine_create_camera`,
  `splines_container_create`, `tilemap_create`) put a GameObject created without
  a parent into the container `scene_path` / `scene_name` names (the scene must
  already be loaded: `scene_open` Additive first); otherwise, while a prefab
  stage is open, under the prefab root — as Unity's own Create menu does in
  Prefab Mode — unless `paths_hint` names a loaded scene and not the prefab;
  otherwise the active scene. `ui_canvas_add`'s EventSystem ensure is scoped to
  the canvas's scene, and a prefab gets no EventSystem.
- **Inside the stage** the prefab root cannot be destroyed, duplicated or
  reparented (`stage_root_protected`), nothing is detached to the stage root,
  and GameObjects do not move between the stage and a scene. Edits record Undo
  and mark the stage dirty.
- **Saving and the gate.** Prefab Mode auto-save (on by default; `autoSave` in
  the `prefab_open` result) writes a stage edit to the prefab file on a later
  Editor update — after the call returned. With it off, the edit stays in the
  stage until `prefab_save` or `prefab_close {"save":true}`; `prefab_close
  {"save":false}` discards it. Their results say whether the stage held
  `pendingChanges`. The gate validates saved files, so a call whose targets were
  all in the stage reports `gate.skippedReason: "prefab_stage_edit"` instead of
  a delta, and `agentNextSteps` says how the edit gets saved; run
  `validate_edit` on the prefab once it is. A call that also edited a scene
  validates `paths_hint` as usual and carries the same advice.

#### Editing a prefab asset in place (`in_prefab`)

`in_prefab: "Assets/UI/Shop.prefab"` makes one call edit that prefab asset
without opening a stage: the bridge loads its contents
(`PrefabUtility.LoadPrefabContents`), runs the tool against them, saves the
asset when a mutating tool succeeded, and always unloads the contents (also
when the tool fails or throws). It replaces the `execute_csharp` recipe
`LoadPrefabContents` → edit → `SaveAsPrefabAsset` → `UnloadPrefabContents`.
Accepted by `gameobject_*`, `component_*`, `prefab_instantiate` (nests a prefab
into the asset; a prefab that would contain itself is refused with
`invalid_parameter`), `ui_*`, and the component-level domain tools (`light_*`,
`reflection_probe_get`, `audio_source_*`, `particle_system_*`, `constraint_add`,
`lod_*`, `navigation_*` except the bake and play-mode tools, `splines_*`,
`cinemachine_*` except `brain_ensure`, `tilemap_*`); the schema of each tool says
whether it takes `in_prefab`, and any other tool refuses it
(`in_prefab_unsupported`).

- **Addressing.** The asset is the only container the call reaches (binding,
  like `scene_path`; passing both is `invalid_parameter`). Paths start at the
  prefab root (`Shop/Header/Title`); results report them in that form with
  `container: {"kind":"prefab_asset","path":"Assets/UI/Shop.prefab"}`. A new
  root-less GameObject (`gameobject_create`, `prefab_instantiate`,
  `ui_canvas_add`, the domain creators) goes under the prefab root, and the
  root cannot be destroyed, duplicated or reparented (`prefab_root_protected`).
  An instance id resolves only to an object of these contents; an id from an
  earlier call (or of a scene / stage object) is `gameobject_not_found`.
- **Result.** A success carries `prefabAsset`: `path`, `saved` (mutating
  calls), `variantOf` (the base prefab, for a variant), `overrides` (one entry
  per prefab instance inside the asset that a target belongs to:
  `instancePath`, `source` prefab, `kind` — `variant_base` for an object the
  variant inherits, `nested_prefab` for an object of a nested prefab; the edit
  is stored as an override on that instance in this asset and the source prefab
  is untouched), `instanceIds: "ephemeral"` (the contents are unloaded when the
  call returns, so the ids in the result never resolve again — address objects
  by path), and `undo: false`. A failed mutation writes nothing: the asset stays
  byte-identical and `error.prefabAsset.saved` is `false`.
- **Undo.** The edit is not on the Editor undo stack (Unity drops the loaded
  contents' undo records on unload); revert it with another edit.
- **Refusals before loading.** `prefab_asset_not_found` (no `.prefab` asset at
  the path), `prefab_asset_not_editable` (a model prefab, an immutable package
  prefab, or contents that do not load), `prefab_stage_unsaved` — the prefab is
  open in a prefab stage with unsaved changes: save or discard the stage
  (`prefab_save` / `prefab_close`), or edit through it with `scene_path`. A
  stage of the same prefab without unsaved changes does not block the edit;
  Unity reloads it from the saved file on a later Editor update (its instance
  ids change). A failed save is `prefab_save_failed` and leaves the asset as it
  was.
- **Gate and lifecycle.** The asset is written during the call, so the gate
  validates it: the gate scope is `paths_hint` plus the `in_prefab` asset when
  `paths_hint` does not already cover it. Lineage (inherited issues) works as
  for any other write. The calls keep their `editor_settle` lifecycle and never
  trip the dirty-scene guard. Scene instances of the prefab pick up the change
  from the saved file; no scene is marked dirty by it, so `dirtyScenes` stays
  null unless the call edited a scene too. `agentNextSteps` names the saved
  asset and repeats the undo / instance-id caveats.
- **In `batch_execute`.** Consecutive steps that name the same `in_prefab`
  share one load and one save, after the last of them (when the next step names
  something else, or the batch ends). A step that fails or is refused drops the
  unsaved edits of its run — none of its steps is written, whatever
  `fail_fast` says; under `fail_fast: false` a later step on that prefab loads
  it again from disk. `batch.prefabAssets[]` lists every run: `path`, `steps`,
  `saved`, and `reason` when it was not written. A dropped run counts as not
  committed. Each step's output carries `prefabAsset` with
  `save: "after_run"` for a mutating step.

### `unity_open_mcp_editor_status`

The status tool, and the one way to wait for the Editor.

**Status (no `wait_until`).** Always answers. On a settled Editor the bridge's
answer — play / pause / compile state, the active scene path, and
`dirtySceneCount` + `dirtyScenes: [{name, path}]`, every loaded scene with
unsaved in-memory changes (the memory-vs-disk signal: after a structural op such
as `gameobject_set_parent` that marks a scene dirty without writing it, check
`dirtySceneCount > 0` before reasoning against on-disk YAML; `reserialize`
reports `touchedOpenScenes` for the same reason). Every answer adds `state`
(the instance lock's heartbeat state), `transition` (`compiling`, `reloading`,
`entering_playmode`, `exiting_playmode`, or `null`), `reloading`,
`compileGeneration`, `compilePending`, `lastCompileFailed` and `source`
(`live` / `lock`). While the Editor compiles, reloads or changes play mode — when
the bridge cannot answer — the status is read from the instance lock and
`/ping` (`source: "lock"`, scene fields absent) with `retryAfterMs` and the wait
to call, instead of an error; a reload whose heartbeat stopped for longer than
the stale threshold adds `heartbeatStalledMs` and is still a transition. Only a
missing Editor (`bridge_offline`) or a bridge that `Editor.log` shows cannot
come back (`bridge_compile_failed`, with `evidence` — see
[lost bridge vs. long reload](routing-lifecycle.md#a-lost-response-or-a-long-reload-is-not-a-dead-bridge))
is an error. The answer
is flat (not a gate envelope).

**Wait (`wait_until`: `idle` | `playing` | `edit`).** Blocks until the Editor is
settled — reachable, no compile, domain reload or play-mode change in progress,
no requested compile still to start — and in the requested mode (`idle`: either
mode), then returns `reached`, `status`, `waitedMs`, `mode`, `state`,
`transitionsSeen` and `compile: {generation, status, errorCount}` — the same
count `read_compile_errors` reports. A failed compile is reported there (with a
`read_compile_errors` next step), not as a failed wait. The wait polls from the
MCP server (instance lock, `/ping`, `/compile-state`), so it survives the
domain reload it waits for.

- `after_generation`: also require a compile that started after this
  generation — pass the `compile.generationAtStart` of the call that changed
  scripts. If the Editor reports none due, the wait returns after a short grace
  with `compile.ranAfterGeneration: false`.
- Without it the bridge's own handshake still holds the wait: a call that left a
  compile requested but not started publishes `pending` in the lock and
  `/compile-state` until that compile starts (given up after 60 s:
  `compile.dueButNotStarted`).
- A play-mode request the Editor cancelled ends the `playing` wait at once with
  `play_cancelled`: `reason` (`compile_errors`, `cancelled_in_transition` — a
  project `playModeStateChanged` handler set `isPlaying = false` — or
  `not_started`), `pendingDelayCalls` and `delayCallTargets` (the
  `EditorApplication.delayCall` callbacks still pending, which an unfocused
  Editor does not run; a handler can be waiting for one of them). With pending
  callbacks the next step is `editor_set_state {"state":"play","flush_delay_calls":true}`.
  `editor_status` without a wait reports the same record as `playRequest`.
- A mode that does not come for another reason ends with `wait_not_reached`
  once the Editor has been settled in the other mode for a few seconds; a dead bridge ends with `bridge_compile_failed`
  (only with `Editor.log` evidence: Safe Mode, or a reload that finished
  without the bridge — a long reload is waited through, and a wait that runs
  out of budget on one says so in `wait_timeout`).
- `timeout_ms` is the wait's budget (default 120000, up to 600000). Up to 40 s
  is waited inside the call; a longer budget continues as a
  [`jobs`](jobs.md) wait and the call returns `status: "waiting"` with the
  `job_id` (the job's result is the wait's answer). The CLI waits inline for
  the whole budget. On budget exhaustion: `wait_timeout` with `holdingFor`.

Use it after `editor_set_state`, `script_write`, asmdef / package / define
edits and `Assets/Refresh` instead of polling; their `agentNextSteps` name the
exact call. `recompile_scripts` and a compile-starting `assets_refresh` run
this wait themselves and answer with the compile result (see
[`recompile_scripts`](#unity_open_mcp_recompile_scripts)); a `compiling`
answer carries the `job_id` of the wait that continues. Inside
`batch_execute` a `wait_until` step is refused
(`batch_step_requires_server_poll`).

### `unity_open_mcp_editor_set_state`

`play` / `stop` only request the change and answer with `transition` and the
`editor_status` wait to make. The bridge records the play request until play
mode is entered or the Editor stops changing play mode without entering it; the
`wait_until: "playing"` wait then answers `play_cancelled` (see
[`editor_status`](#unity_open_mcp_editor_status)). `flush_delay_calls: true`
(play only, default false) first runs the pending `EditorApplication.delayCall`
callbacks once, as the Editor's own update would — use it when
`play_cancelled` reports `pendingDelayCalls`: a project play hook that deferred
its work to `delayCall` cancels every Play until that work runs. It runs project
code; a callback that throws refuses the call (`delay_call_failed`) before play
is requested, and one that enters play mode itself is reported in `note`.

### `unity_open_mcp_dependencies`

Returns forward and reverse asset edges, broken forward GUIDs, and dependency
cycles. Use `include_impact=true` for the transitive reverse closure. The impact
closure is offline-routed; other forms prefer live Unity and fall back where
supported.

### Scene tools

`scene_set_active`, `scene_unload`, `scene_save`, and `scene_get_data` resolve
opened scenes by asset `path` first and display `name` second. Prefer paths.
For `scene_save`, a path that does not identify an open scene is a save-as
destination. `scene_unload` writes no asset; its gate validates the unloaded
scene's path, and the `scene_prefab_health` scan skips a scene that is still
listed in the hierarchy but no longer loaded (an unload in progress) instead
of failing the scan, so a successful unload is a clean success.

### `unity_open_mcp_component_get`

Reads serialized fields/properties of one Component. The optional `fields`
array filters the response to entries whose leaf path/name matches (exact,
case-insensitive on the last path segment), bypassing `page_size`/`cursor` and
the `max_fields` cap — ask for one field on a 126-field component without
paging. Containers and arrays that the SerializedProperty leaf reader does not
expand render as `{"note":"container_or_array","hint":"use 'property_path' to
drill in, or 'object_get_data' to expand"}`; drill in via `property_path`, or
use `object_get_data` to expand the same array reflectively.

### `unity_open_mcp_object_get_data`

A depth-limited reflective dump of any `UnityEngine.Object` (by `instance_id`
or `asset_path`): public fields and, by default, public properties.
`include_non_public: true` also walks the non-public instance fields of project
types — the type and its project base types, stopping at the first
`UnityEngine` / `UnityEditor` / `System` / `Unity.*` type — which reads a live
MonoBehaviour's or service's private state without a reflection snippet.
Compiler-generated backing fields are skipped (their property carries the
value). `Matrix4x4` values are dumped by their `m00`…`m33` fields only: its
computed properties assert on a non-TRS matrix.

### `gameobject_modify`

In addition to legacy flat fields, the tool accepts:

- `gameObjectDiffs` for the target root;
- `pathPatchesPerGameObject` for descendants;
- `jsonPatchesPerGameObject` for component merge patches.

Application order is component JSON patches, descendant path patches, then
root diffs.

### `gameobject_duplicate`

Duplicates as the Editor's Duplicate (Ctrl+D) does, in a loaded scene, the
open prefab stage or an `in_prefab` asset: the copy sits right after the source
under the same parent and keeps the source's name, and the call is one undo
step. `prefabConnection` in the result says what the copy is:

- `preserved` — the source is a prefab instance's root, outermost or nested in
  another instance or prefab. The copy is a connected instance of the same
  prefab carrying all the source's overrides: property values, added and
  removed components, added children. A nested instance's copy is added to the
  outer instance (or stored in the `in_prefab` asset).
- `nested_to_plain` — the source is another part of a prefab instance. The copy
  is a plain GameObject added to that instance.
- `plain` — the source is not part of a prefab instance.

### `shader_graph_open`

Opens the graph in its Shader Graph window — what double-clicking the asset
does — or focuses the window already showing it, and returns the graph summary
(nodes with their slots, edges) plus `window`: `action` (`opened` / `focused`
/ `closed` / `not_open` / `none`), `open` (a window shows the graph after the
call) and `title`. `window: "none"` reads the summary without touching windows;
`"close"` closes the graph's window. Writes no asset (gate off).

- No modal dialogs. Batch mode has no windows: `window: "open"` refuses
  `editor_window_unavailable` (use `"none"`). A window holding unsaved edits is
  never closed or written under: `close`, `shader_graph_node_add` and
  `shader_graph_node_connect` refuse `graph_has_unsaved_changes`. An edit made
  while a clean window is open reloads the window from the file instead of
  leaving it to ask "Graph has changed on disk".
- The window stays open after the call. Close it (`window: "close"`) before
  deleting or moving the graph: Shader Graph asks what to do in a modal dialog
  when an open graph's file disappears.

### `vfx_open`

Opens the graph in the VFX Graph window — what double-clicking the `.vfx` does —
or focuses the window already showing it, and returns the summary (context,
block and exposed-property counts, property names) plus `window`: `action`
(`opened` / `focused` / `closed` / `not_open` / `none`), `open` and `title`.
`window: "none"` reads the summary without touching windows; `"close"` closes
the graph's window. Writes no asset (gate off). Batch mode has no windows:
`window: "open"` refuses `editor_window_unavailable` (use `"none"`). The VFX
window does not ask about unsaved edits when it closes, so `close` refuses
`graph_has_unsaved_changes` while the graph is dirty.

### SpriteAtlas formats

`spriteatlas_*` author both Sprite Atlas formats, chosen by the path's
extension: `.spriteatlasv2` (Sprite Atlas V2 — the file holds the authoring
`SpriteAtlasAsset`; `SpriteAtlasImporter` keeps include-in-build and the
packing / texture / platform settings) and `.spriteatlas` (V1 — the file holds a
`SpriteAtlas`, packables and settings on it). Both import as a `SpriteAtlas`.
Which one Unity packs depends on Editor Settings > Sprite Packer Mode:
`spriteatlas_create` and `spriteatlas_get` report `format` and `packerMode`, and a
`warning` when the file's format is not the one the mode packs (a `.spriteatlas`
under Sprite Atlas V2, a `.spriteatlasv2` under a V1 mode). Create imports only
the new file. A `.spriteatlas` that holds a `SpriteAtlasAsset` (written by an
older bridge) is neither format and is refused `not_a_sprite_atlas`: delete it
and create the atlas again.

### Unity Hub control

The `unity_open_mcp_hub_*` family is local-routed and does not need a running
Editor. Install calls open Unity Hub through its deep link and return after the
request is accepted, not after download completion. Poll `hub_list_editors` to
confirm completion. System-level mutations are gate-free because they do not
modify project assets.

## Locator and argument contract

Prefer `asset_path` for the target asset, `game_object_path` for a hierarchy
selector, `component_type` for a component type, and `property_path` for a
serialized-property patch. Role-specific locators such as `parent_path`,
`scene_path`, and asset-read subtree filters retain their distinct meanings.
Get the exact tool schema before calling: no single locator is valid for every
tool. For example, `component_modify` accepts:

```json
{
  "game_object_path": "Main Camera",
  "component_type": "UnityEngine.Transform",
  "fields": [{ "property_path": "m_LocalPosition", "value": [0, 1, -10] }],
  "paths_hint": ["Assets/Scenes/Main.unity"]
}
```

Unambiguous historical aliases remain declared with `deprecated: true` and
`x-alias-for`; MCP responses emit deprecation notes (direct HTTP exposes
`X-Unity-Open-MCP-Deprecations`). An alias may also translate its value through
`x-alias-values` — `run_tests` `mode: "EditMode"` / `"PlayMode"` becomes
`play_mode: false` / `true`. Aliases for names agents commonly guess:
`run_tests` `mode` → `play_mode`, `filter` → `test_class`; `read_console`
`limit` → `max_entries`, `filter` → `contains`; `ui_snapshot` `text` / `query` →
`text_contains`. Canonical keys map to existing handler keys
through schema-owned `x-wire-key` metadata. Mixing aliases for one selector is
rejected, as are multiple host selectors or a component ID alongside a type
selector that would otherwise be ignored. Host selectors are `instance_id`,
`game_object_path` (plus its deprecated aliases) and `name`; a tool whose
`name` is a payload instead publishes its selector set as
`x-gameobject-selectors` — `gameobject_modify` renames through `name` and
selects by name through `name_target`. Unknown keys, invalid types, enums and bounds fail before dispatch
with `invalid_arguments`; an explicit `null` for an optional argument with a
declared non-null type is treated as omitted and never forwarded (a required
argument, an untyped patch value, or a type listing `null` keeps the value);
a missing required argument may be reported by the
MCP entrypoint as `missing_required_argument`. Batch preflight validates every
nested command before step zero. Arbitrary patch values remain opaque.

`scan_paths` enumerates valid rule IDs in `categories`, `include_rules`, and
`exclude_rules`. The offline-only `offline_integrity` reporting category is
not a selectable VerifyRunner rule and is excluded from those enums. C# snippets inject `using Object = UnityEngine.Object;` unless
an explicit caller alias already exists. They still run in a separate assembly;
internal-member access requires reflection or a suitable test assembly.

## Project-owned commands

See [Project command catalog](project-commands.md) for the always-visible
`unity_open_mcp_project_commands` list/describe/invoke surface, C# authoring,
schema versions and safety contract. Async declarations use the [job workflow](jobs.md):
start, status, bounded wait, then inspect the retained terminal result and gate.

## Source references

- `mcp-server/src/tools/index.ts`
- `mcp-server/src/tool-router.ts`
- `mcp-server/src/batch-spawn.ts`
- `mcp-server/src/compressible-router.ts`
- `mcp-server/src/capabilities/build-capabilities.ts`
- `mcp-server/src/capabilities/tool-groups.ts`
- `mcp-server/src/tool-session-state.ts`
- `mcp-server/src/cli/`
