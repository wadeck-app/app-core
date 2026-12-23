# UX quality pass (CORE-83)

Audit 2026-12-23, read-only, agent-browser on the installed app (4860), shell locked (no PIN entered), server answered 503 for part of it (rows that may be that outage are marked `503?`). Modules audited: orchestrator, task, machine, agent-manager, queue. Not audited: flow, project, scrapers (not installed on this machine). Click-through of actions not done.

Verified by me: queue `/log-files` (Delete buttons exist, no "run retention now" button although the text offers it: medium, not high as the agent said). The rest is the agents' DOM/tooltip reading, not re-checked.

## Rules (to add to guiding principles)

1. No action offered that cannot work: hide it or say why, in place.
2. Every error shows cause and next step in place: no "see details" dead end, no wall of text.
3. A command in a text is exact, runnable, exists, with a copy action; no `<placeholder>` left in a copied line.
4. Setup the server can do (check prerequisites, install, build, start a daemon) is a button.
5. Paths are absolute for this machine.
6. A greyed-out control says why in its tooltip (the missing field, the lock, the stopped daemon), never a generic text.
7. Copy actions are compact, never a dedicated line.
8. One time zone and format per page, labelled; no raw ISO/UTC strings.
9. Empty states say why they are empty and what fills them.

## Defects by owner (severity H/M/L)

### dsl-view (cross-module, one fix helps all modules)

| Defect | Sev | Rule |
|---|---|---|
| Disabled button tooltip is generic ("No changes to save", "Send (Ctrl+Enter)", "Enter PIN...") instead of the missing field; seen on task Create/Preview/Add type/Comment, agent-manager Launch, queue Push test event, queue History Prev | M | 6 |
| Copy button of a code box takes a whole line / whole block (queue "Wait for it", Schema) | M | 7 |
| Console error `[DataTable] 200 row(s) have no "id"` on machine and queue tables | M | - |
| `{session}` http source placeholders warn on load with nothing selected (agent-manager /agents, /guardrails) | L | - |
| Empty widgets/charts with no empty-state text (dashboard Agents, Queue charts) | M | 9 |

### app-core (shell)

| Defect | Sev | Rule |
|---|---|---|
| "Relay disconnected" pill: no cause, no next step; links to a page stuck on Loading | M | 2 |
| Locked shell: Run/Delete/Allow buttons look enabled, nothing says a PIN is needed until click | M | 1, 6 |
| `/ab-tests` "dock is off": command as text, two variants in one sentence, no copy | M | 3, 4 |
| PIN settings popover: absolute path to delete, no copy | L | 3 |
| `/modules` gives "Page not found", no link to `/modules-overview` | L | 2 |
| `/modules-overview` warns about the optional module "project" not loaded, no next step | L | 2 |
| Module names inconsistent in the table (lowercase vs capitalised) | L | - |
| "Failed to load the components of module ..." red block (queue /webhooks), 503? | M | 2 |
| Slow first load "Loading the components of ..." for 8 s+, no progress | L | 2 |
| Dashboard Orchestrator widget: large empty area | L | 9 |

### orchestrator

| Defect | Sev | Rule |
|---|---|---|
| Same run shown at 19:00:00 (history) and 18:00:00 (logs), different formats, zone unlabelled | H | 8 |
| Audit timestamps raw UTC ISO although zone is Europe/Zurich | M | 8 |
| Schedule date heading in French while settings say en-GB | M | 8 |
| "Run now" enabled on a job already Running | M | 1 |
| Working directory placeholder `/optional/path` (POSIX) | L | 5 |
| Log hints: `--peer-host <address>` placeholder, no copy; anomaly warning and CPU budget kill with no next step/raise action | L | 2, 3 |
| "0.0% uptime" while Running, unexplained | L | 2 |

### machine

| Defect | Sev | Rule |
|---|---|---|
| `/requests` opens a PIN modal by itself on load; Cancel leaves "Read failed / Sensitive action cancelled" red badges (cause worded as an action, not "locked") | H | 2 |
| `/activity` admin-failed row: red wall of text, `machine admin distribute --policy C:\...json` no copy, advice to re-run while the cause is stale-base (v2 vs v55) | H | 2, 3 |
| Same failure repeated in a second row, no retry/re-sync button | M | 2 |
| `/activity` floods with mac-m2 "refused (not-a-recipient)" every ~15 s, no next step; "No command ran" twice per row | M | 2 |
| Allow check offered on a request of a machine whose reading failed / not reachable; Revoke/Rename offered for unreachable machines | M | 1 |
| Signer extension "Not installed / Install" on every page (MACH-173 covers the instructions) | M | 4 |
| "not reported ... ask on that machine (`machine status`)" x4, no copy, machine unnamed | M | 2, 3 |
| `machine list`, `machine admin allow yoga6 -- <command>`, `machine join` shown without copy; `/allowed` has no Add button | L | 3, 4 |
| `/allowed`: expired rows still offer Change lifetime / Delete; mixed `/` and `\` in Windows paths | L | 1, 5 |
| `/candidacies` menu indicator fails with 503 (503?) | L | 2 |

### queue

| Defect | Sev | Rule |
|---|---|---|
| `/log-files` text offers "run it now" but no run-retention button (Delete exists) | M | 1 |
| Overview: 335 events pushed, no dispatch, no reason (no subscriber configured) | M | 9 |
| `/subscribers`: "No configured subscriber", "Edit them with queue sub." no add button, no copy | M | 4 |
| "Push test event" disabled, reason only in a heading elsewhere | M | 6 |
| "Wait for it" command keeps `<taskId>` and copies the whole line | M | 3, 7 |
| `/webhooks` stuck on Loading, no cause (relay disconnected, 503?) | M | 2 |
| `/history` Matched/Total 0 and Project empty on every row | L | 9 |
| Commands without copy: `queue relay webhook history --payload`, `queue wait ...`, `queue logs`, `queue sub list` | L | 3 |
| Events table descriptions cut with "..." with no way to read them | L | 2 |
| `/waiters` 0 s timeouts unexplained; `/log-files` 0 B files, empty Modified; five-sentence retention paragraph; `/logs` "raise the size" control missing | L | 2, 9 |

### task

| Defect | Sev | Rule |
|---|---|---|
| Create task / Preview / Add type disabled with "No changes to save" (see dsl-view) | M | 6 |
| Detail chip "Set a type" shows the status `waiting-user` | M | - |
| `/types` says "Remove on a row deletes that type" but no row has Remove | L | 1 |
| Breadcrumb shows project id and capitalised task id; assignee shown after the claim expired; raw UTC ISO in "Claimed until" | L | 8 |
| `/projects` `project favorite <ref>` / `project priority <ref> <level>` as text, empty Favorite/Priority columns | L | 3, 9 |
| `/tasks/new` has no title field | L | - |

### agent-manager

| Defect | Sev | Rule |
|---|---|---|
| Daemon stopped: `agent-manager start --detach` given as text on /guardrails and in the model hint, no button (the New session form has one) | M | 3, 4 |
| `/agents` and `/table` take ~25 s to load, no progress | M | 2 |
| Launch disabled with the PIN tooltip while the real reason is the stopped daemon | M | 6 |
| `/guardrails`: relative paths `scripts/categories.js`, `.claude/guardrails.json`; "Command hidden" repeated on 100 rows | L | 5, 9 |
