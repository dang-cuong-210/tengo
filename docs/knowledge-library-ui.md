# Knowledge Library UI — Phase 2.2

This document records Phase 2.2. [Phase 2.3](knowledge-editor.md) enables creation, editing and confirmed soft deletion on top of these read views.

The read-only Library uses the Phase 2.1 schema and services without a migration.

## Routes and behavior

- `/library`: exact active counts, recent six items, workspace-aware categories, search and collection entry.
- `/library/category/all` and `/library/category/:kind`: creation-time descending pages of 30, with ID as a deterministic tie-breaker.
- `/library/items/:id`: all type-specific fields, notes, examples, active tags and related collections.
- `/library/collections` and `/library/collections/:id`: read-only collections and ordered knowledge memberships.

Japanese workspaces show Kanji; Chinese (`zh`, `cmn`, `yue`) show Hanzi. Other kinds with actual data remain discoverable in any workspace. Counts use PostgreSQL exact HEAD counts, independently of pagination. Learning status is omitted because Phase 2.1 has no learning-state field. Add is disabled and labeled “Sắp ra mắt”; editors, management, AI and FSRS remain outside this phase. Markdown notes are safely displayed as plain text.

## Data and security

React Query keys include authenticated user ID and workspace UUID. Switching either remounts Library content; previous-workspace data is never used as placeholder data. Each service obtains the verified user and sends explicit owner/workspace/live-row filters; database RLS and relationship constraints remain authoritative. Related records are fetched in bounded batches of at most 100 IDs. No service-role key is used.

Search is debounced 350 ms and limited to 200 characters. `searchMode: "contains"` uses case-insensitive literal substring matching across title, meaning, notes and reading/type fields, including Japanese and Chinese. Regex metacharacters and PostgREST quoted values are escaped separately; only fixed fields and operators are used. This enables CJK substring matching without changing Phase 2.1 full-text defaults. Substring search may scan the selected workspace; an indexed search RPC can be evaluated when real volumes justify it.

## Verification

`npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db`, `npm run build`, and `npm run test:e2e` cover service queries, validation, ownership/RLS, pagination, related records, loading/error/retry, empty states, workspace changes, responsive layouts and Foundation regression.

`src/services/library.development.test.ts` is skipped by default. It runs only with `TENGO_LIVE_QA=1`, `TENGO_QA_CREDENTIALS` pointing to an external JSON file, and `TENGO_QA_REPORT` pointing to a non-source output file. It asserts the exact Development project reference and disposable test identities before writing. Real confirmed test users must be provisioned separately; passwords/JWTs never enter Git or reports. A resumed run tombstones only those disposable users' prior test fixtures. Delete the two disposable test users after UI acceptance, verify cascading cleanup, and remove the external credential file. Never run this suite against a personal account or Production.

Production and automatic deployments remain unchanged. Deployment is explicitly Preview-only and retains Vercel Authentication. The authenticated browser must be permitted by the Vercel team to open it.
