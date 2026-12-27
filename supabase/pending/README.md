# FSRS history restore — pending activation

This candidate is **not a deployed migration**. It is executed by the disposable PGlite and PostgreSQL practice tests; the app currently exposes the read-only preflight screen only.

The intended first write path is `study-history-restore` (authenticated Edge Function) → `public.restore_study_history` (service-role-only transaction). The browser must never receive a service-role credential or direct write privileges on FSRS tables.

Conditions and behavior:
- Destination language must belong to the verified account, be active, and have no cards, review logs, practice sessions or answers. No merge, deletion or overwrites.
- Maximum 1,000 total source records and 2 MiB request (including file and bindings). The export/preflight limit remains 20,000 / 20 MiB; larger backups are not yet restorable.
- The browser must provide one resolved target knowledge ID and exact target revision per source reference. The server re-checks scope, title, kind and normalized title under a row lock. Different source/target revision timestamps require explicit content confirmation. Deleted/missing source items, open sessions and unsupported algorithms must be resolved before importing.
- Original schedules, response times, ratings, and historical snapshots are preserved. IDs and request IDs are regenerated. Current source cards are rebound to the target content revision; stale source cards remain stale. Goals, knowledge content and classification are not changed.
- Version 1 backups are unsigned. Validation establishes structure and consistency, not authenticity. Require explicit user confirmation that this is their backup. Do not describe imported records as server-attested history.
- The routine uses the existing workspace practice mutex. Any failure aborts the transaction; retry after a lost response is blocked by the nonempty-destination check.

Activation checklist:
1. Review passing disposable Postgres/PGlite tests and the Edge handler tests. Generate a real migration with the Supabase CLI; do not treat this pending SQL file as automatically applied.
2. After explicit production approval, apply only the new RPC migration and verify grants: service_role only; no direct client table writes; run database security advisors. Deploy the Edge function with JWT verification and existing runtime-managed credentials.
3. Connect the preflight screen to the endpoint with explicit confirmation, exact binding revisions, and cache invalidation. Check the complete flow using a disposable account/workspace; do not test writes on existing user history. Only then enable the feature in the official app.
