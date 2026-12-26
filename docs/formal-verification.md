# Formal verification

Parts of the editor that depend on the order of operations have TLA+ specifications, and a few
small calculations have Lean 4 proofs.
Nothing here ships: `formal/` is not part of the web app.

```sh
TLA2TOOLS_JAR=/path/to/tla2tools.jar formal/check.sh
```

This needs Java, [TLA+ tools 1.7.4](https://github.com/tlaplus/tlaplus/releases/tag/v1.7.4)
and the Lean version in `formal/lean/lean-toolchain`.
The `formal.yml` workflow runs the same script when the specifications or the modeled code change.

## What is checked

| Specification | Code | Properties |
|---|---|---|
| `formal/tla/SaveState.tla` | `src/app/documents.js`, `src/app/edit-handlers.js`, `src/host/browser-host.js` | A score shown as saved is the one in its file; unsaved work reaches the draft; a file only holds its own score |
| `formal/tla/Drafts.tla` | `src/draft-store.js` | Every tab with unsaved work keeps a draft, unless the user discards it after the tab closed |
| `formal/tla/Replace.tla` | `engine/src/session.rs` | Undo and redo move one step at a time, also across a replacement of the whole score |
| `formal/tla/Update.tla` | `src/sw.js`, `src/host/app-updates.js` | An open page is never given files of another build |
| `formal/tla/Engine.tla` | `src/engine/engine-client.js`, `src/engine/svg-patch.js` | A restarted worker gets the score back; drawing changes are only applied to the drawing they were made from |

| Proof | Code | Properties |
|---|---|---|
| `formal/lean/Composer/Lengths.lean` | `lengths` in `src/note-entry.js` | The note values add up to the length and come from the table |
| `formal/lean/Composer/ScorePatch.lean` | `engine/src/patch.rs`, `applyScorePatch` | Putting the changed measures into the old ones gives the engine's measures, if nothing else changed |
| `formal/lean/Composer/SvgPatch.lean` | `diffChildren` in `src/engine/svg-patch.js` | Applying the changes gives the new drawing |

Lean proves properties of a model, not of the JavaScript. `qa/formal-vectors.txt` holds the
model's answers, and `lib/formal-vectors.test.cjs` compares the code with them, which is testing.

The configurations with a guard set to `FALSE` model the code before the fix. The check expects
TLC to find a counterexample for them, which shows the properties can fail.

## What this does not show

A model is written by hand from the code, so it can drift from it, and it explores only a few
tabs, files and edits. The engraving, import, export and sound code is left to tests.

acorde, the engine, has its own specifications:
[formal verification in acorde](https://github.com/kent-tokyo/acorde/blob/main/docs/formal-verification.md).
