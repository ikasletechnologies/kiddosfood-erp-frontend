# QA and final verification

Find the installed runners and supported commands in the repository. Inspect setup, mocks, seed/reset hooks, connection targets and external side effects before running a suite. Use an isolated non-production application, database and synthetic users for write-path checks. If isolation cannot be established, prepare the scenarios and mark execution blocked.

Use Playwright for visible user paths and browser states when available, API checks for contracts and permissions, and database assertions for atomicity and integrity. Cover positive, negative, boundary, integration and regression cases. Include role and record scope, invalid and duplicate inputs, failures, partial completion and retries. Derive regression selection from impacted modules and shared components.

Record scenario ID, requirement or finding, fixtures, preconditions, steps, expected observation, actual result, status, revision, environment and evidence. Use Pass, Fail, Blocked or Not run. Separate executed tests from source inspection.

For final verification review the change and affected modules, run applicable baseline and targeted checks, and reconcile inventory and accounting side effects where relevant. Record outstanding failures, migration or configuration prerequisites, rollout and rollback considerations, and deployment readiness. Keep deployment gated by explicit approval.
