# Knowledge Editor — Phase 2.3

Users can create, read, update and soft delete knowledge through the existing Phase 2.1 services. No migration or database permission changes are required.

## Entry points

- Library Home and Category View link to `/library/new`; category entry supplies `?kind=...`.
- Detail links to `/library/items/:id/edit`, loading the record within the current user/workspace scope.
- Detail offers a native modal deletion confirmation, with Cancel as the initial focus. Escape/cancel does not write; confirmation performs soft delete and returns to the category.

Creation supports all six kinds. The type is kept fixed during editing to avoid discarding fields through a type conversion. Titles, meanings, notes and every schema-specific attribute are prefilled. Optional readings and per-line arrays are supported; examples allow up to 20 ordered rows with translations and individual removal. Note content preserves whitespace; Markdown remains safely displayed as text in Detail.

## Validation and writes

`editorModel.ts` converts the draft to a strict `knowledgeInputSchema` payload and translates validation issues into Vietnamese, field-specific feedback. Controls use accessible labels separately from help/error descriptions. Character fields permit IME composition before validation; the existing schema enforces a single Han character at save time. Input fonts are at least 16px, and Save/Cancel stay above the mobile navigation.

Save first validates the complete payload, then calls `duplicateService.find` with workspace/kind/title and the current ID excluded during edit. Existing duplicates are blocked with a clear message and an optional link to the current record. Database unique violations are also translated, covering concurrent inserts. No duplicate overwrite/merge flow is implemented. Errors retain the entered draft; pending state disables editing and repeated submission.

The form cannot choose or submit owner/workspace IDs. Existing services obtain the verified user and filter all writes by user/workspace/record ID; RLS and composite foreign keys remain authoritative. When the form unmounts during duplicate preflight, the pending operation stops before writing. An already-issued write always retains its original scope. Success first updates Editor/Detail caches with the server-returned item, then invalidates `['library', userId, workspaceId]`, refreshing Home counts, lists, Detail and collection views. Deletion removes the record's Editor/Detail cache entries. Navigation from a completed operation is suppressed after unmount.

Cancel/back buttons confirm discarding a dirty draft. Browser reload/exit uses `beforeunload`; drafts are not persisted. Switching workspace remounts the form and clears its draft, with a visible reminder to save first. This phase does not add a general route blocker for sidebar navigation or browser Back.

## Scope and testing

Soft delete also tombstones tag/collection links through existing database triggers. There is no hard-delete action and no restore/trash UI in this phase. Tags/collection management, advanced duplicate resolution, AI and FSRS remain outside scope.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db`, `npm run build` and `npm run test:e2e`. Model tests cover all six round-trips, Vietnamese validation, examples, optional fields, bounds and safe errors. Stateful HTTP browser fixtures cover creation/editing, counts/invalidation, duplicate and permission failures, pending state, confirmation/cancel, soft delete, workspace isolation and responsive/dark layouts. Foundation and Library tests continue to run in the same suite.

Hosted verification uses separately provisioned disposable users only in `rujqcmiuwskqvaixotma`, with credentials outside Git. The opt-in Development service suite remains skipped in normal CI. After real UI acceptance, delete those users and their test data, verify Foundation fingerprints and empty Knowledge tables, then remove the temporary credential file. Deployment remains explicit Preview only; Production, Tanooki and Automatic Deployments remain unchanged.
