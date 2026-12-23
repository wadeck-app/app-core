# app-core guiding principles

Rules the user stated about the host (shell, front, app server, module loading). One line each: the rule, what enforces it, the source task.

| Rule | Enforced by | Source |
|---|---|---|
| A restart or reload of the host (dev server, front, app server, a module) never shows a red error on a page: the previous content stays, calls are held and retried for a bounded time (about 95 s, restarts measured 37-77 s), and only after the bound a message with an action appears. | `fetchRetry.test.ts` (80 s outage ridden out, log lines), `App.modulesError.test.tsx` (no red while a list is held), `useModules.outage.test.tsx`. The live restart (`orch restart-job app-core-dev`, page text sampled for 122 s) is a manual check, not a repeatable test. | CORE-71 |
| A module whose manifest is gone keeps running from the copy of its last good load, and says so (a notice, never "refused"). | `staleModules.test.ts`, `App.failed.test.tsx` | vylv4j80 |
| One app-core runs on the desktop: the dev profile (front 4860, app server 4861, Vite 5173). No second instance without the user's word. | review only | D-single-dev |
| No silent fallback: a missing or wrong configuration is a warning or an error that says what to do. | review only (each check names the file and the fix) | user, global |
| A feature checked in the shell is checked with a scenario or a story, never with a throwaway module installed on the dev instance. | review only | e43zv926 |
| The shell owns what is global: PIN, floating alerts, theme, density, request shaping options. A module carries no scope class, no `important`, no wrapper to get them. | review only | relayed by peers from the user |

A rule that only says "review only" is a gap: add the test when the rule is touched.

## UX of the shell and of every module

Origin: user, 2026-12-23 (CORE-83). Audit and defects: `specs/2026-12-23_ux-quality-pass.md`. Review only today.

1. No action offered that cannot work: hide it or say why, in place.
2. Every error shows its cause and the next step in place: no "see details" dead end, no wall of text.
3. A command named in a text is exact, runnable and exists, with a copy action; no `<placeholder>` in a copied line.
4. Setup the server can do (check prerequisites, install, build, start a daemon) is a button, not instructions.
5. Paths are absolute for this machine.
6. A greyed-out control says why in its tooltip (the missing field, the lock, the stopped daemon), never a generic text.
7. A copy action is compact, never a dedicated line.
8. One time zone and format per page, labelled; no raw ISO/UTC strings.
9. An empty state says why it is empty and what fills it.
