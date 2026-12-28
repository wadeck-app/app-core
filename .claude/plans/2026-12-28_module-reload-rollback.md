# CORE-117: roll back a module update that fails after teardown

- `LoadedModule` keeps its `setup` function; a restore runs it again (no re-import: the files may be overwritten).
- New `modules/dataRollback.ts`: snapshot, restore, bound. Kept in `<configDir>/module-rollback/<id>/`.
- Snapshot before teardown (refuses the update while the old version still runs), again after teardown (includes what teardown flushed).
- Failure: dispose the attempt; data changed: move it to `*-failed-update`, copy the snapshot back; unchanged: leave it.
- Bound: 5 kept folders per module; then updates are refused. Nothing that holds unique data is deleted.
- No restore of a data folder shared with another instance (`data-links.json`) or that is itself a link: fails as before and says why.
- Timed-out step: still running, so the snapshot is kept too.
- Rolled back: no cascade, held requests proceed, persisted version unchanged, failure listed with `stillRunning`.
