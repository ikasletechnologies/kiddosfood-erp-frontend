# Audit report templates

Save requested outputs under `docs/erp-360-audit/`. Follow existing numbered filenames where present and preserve useful earlier evidence. For a full audit provide an executive summary and architecture, 14 module reports, screen/feature and button/form inventories, frontend component map, API catalogue, database map, rules catalogue, dependency matrix and data flows, role/permission matrix, bug register, security/performance review, QA scenarios, actual-vs-expected report and fix priority plan.

| Output | Minimum fields |
| --- | --- |
| Module report | Purpose, screens/routes, controls, UI/API/data trail, rules, permissions, dependencies, gaps, regression scenarios |
| Finding | ID, module, screen, category, severity, actual, expected, requirement status, root cause or hypothesis, source/revision, API/data references, downstream effect, correction, verification |
| Dependency | Source, destination, trigger, endpoint/event, records and fields, outcome, failure handling, evidence |
| Priority plan | Finding IDs, priority and rationale, prerequisite, affected modules, approval needs, verification and rollback considerations |

For a full audit export `master_inventory.csv`, `api_inventory.csv`, `database_inventory.csv`, `bug_register.csv` and `test_scenarios.csv`. Use stable IDs, explicit headers, escaped CSV fields and repository-relative source paths with revision/line where useful. Validate parsed row counts and report metric definitions. Separate verified coverage, inferred behavior, missing evidence and unexecuted QA. Report only discovered counts and mark remaining counts pending.
