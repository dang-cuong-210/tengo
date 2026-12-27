# FSRS history restore

Production migration `20261227021755_restore_study_history.sql` was applied with explicit owner approval on 2026-12-27. The `study-history-restore` Edge Function is deployed with JWT verification enabled. The migration adds only the service-role-only RPC; no existing history or knowledge rows were changed during deployment.

The write path is authenticated Edge Function → `public.restore_study_history` transaction. Client table write grants remain unchanged, and all four study tables retain RLS.

Conditions:
- Destination must be an active workspace owned by the verified account and have no existing cards, logs, sessions or answers. No merge, deletion or overwrite.
- Export/preflight supports 20,000 records / 20 MiB; first atomic restore supports 1,000 total records and 2 MiB request including bindings.
- Preflight resolves one exact knowledge title, kind and normalized title per file-local reference. The RPC revalidates exact target revision under a lock. Different revision timestamps require explicit confirmation of content. Renamed, missing, deleted, incompatible algorithm and open-session sources are blocked.
- Preserve schedules, ratings, response times and snapshots; generate new IDs and request IDs; rebind current card revisions to target content. Stale source cards remain stale. Goals and knowledge content are unchanged.
- Version 1 backups are unsigned: structural validation is not proof of authenticity. Explicit confirmation is required, and the file remains local during preflight. Only submit to the server after user confirmation.
- Existing workspace practice mutex serializes the transaction. Errors roll back the entire transaction; a lost response requires a new preflight, and retry into a now-nonempty destination is blocked.
- Tests use disposable PGlite/PostgreSQL and mocked browser requests. Deployment verification checks production metadata and privileges, never writes test history into an existing user workspace.
