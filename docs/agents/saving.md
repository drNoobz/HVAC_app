# Keeping users' work

Projects live in one localStorage entry (`PROJECTS_KEY` in `src/domain/projectStore.ts`). Until 2026-11-30 one project that
could not be read wiped all of them. These rules stop that from coming back.

- **Read each project by itself** (`readEntries`). One that fails goes, untouched, into `unreadable`, is saved again
  as it was, listed on the start page, and tried again on every load. Never turn a failed read into an empty list.
- **Never write over a store that could not be read.** `App` shows a page instead; only *Start without them* goes on.
- **Save only through `savePlanner`.** It writes nothing when nothing changed, merges what another tab stored since
  (`mergeStored`: this tab's changes win for the projects it changed, the other tab's for the rest), and returns why
  it failed. A failed save shows `SaveNotice`, and the next change tries again.
- **`stored` in `App` is what this tab last read or wrote.** A project is this tab's change when its object is not the
  one in `stored`. So never rebuild project objects without a change: it would look like an edit.
- **Nothing else may throw when storage is full.** Use `keepLocal` for ways of viewing.
- **Ask before what Undo can't bring back** (`ConfirmDialog`): deleting a project, a template, an unreadable entry.
  Things inside a project are deleted without asking, because Undo brings them back; a space says what went with it
  (`removedSpacesNote`).
- **Keys do nothing behind a window** (`windowOpen`). A new window needs `aria-modal="true"` or to be a `<dialog>`.
- **Undo steps belong to the project** (`EditHistory`, kept by `App` until the page closes) and are dropped when
  another tab changes it.
- **Project files** (`projectFiles.ts`, `.hvac.json`) hold whole projects. Opening one never replaces a project. Pictures
  and STP models of the user's items are in the Library backup, not here.
- Adding a field to `Project`: give it a default in `normalizeProject` or `readProject`, so older projects and files open.

## Testing

Use a throwaway profile. Break the store on purpose: one bad project, `{broken`, a `setItem` that throws
`QuotaExceededError`, and a second tab (an iframe of the app in the page is a real one: storage events fire).
