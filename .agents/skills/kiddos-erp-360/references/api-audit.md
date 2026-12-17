# API audit

Find direct route registrations, nested mounts and version prefixes. Record effective HTTP method and path, aliases, consumer, middleware order, authentication, role and record scope, validation, request and response shape, errors, pagination, controller/service and side effects. Validate inherited middleware and distinguish route presence from usability. Document jobs, webhooks and external calls only when discovered.

Check server-side enforcement independently from UI hiding. Review response minimization, audit events, idempotency, transaction scope, expensive queries, unbounded lists and N+1 risks. Keep measured performance separate from static observations.

Use existing contract tests or add authorized defensive checks in an isolated test environment. Verify expected permissions, contracts and state invariants with synthetic entities, preserving sanitized evidence. Track unavailable dependencies and skipped checks.
