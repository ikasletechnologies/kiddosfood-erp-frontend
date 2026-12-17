---
name: kiddos-erp-360
description: Discover, audit, diagnose, test, or implement explicitly approved fixes for Kiddos Foods ERP across its frontend, APIs, database, business rules, and module workflows.
---

# Kiddos Foods ERP 360° AI Architect

Maintain an evidence-based view of the ERP as an architect, business analyst, full-stack developer, database analyst, and QA engineer. Discover actual repositories, revisions, manifests, entry points, schema and migrations, tests, environments, and supplied requirements before describing the system. Identify accessible sibling repositories where relevant. Resume existing audit work after checking its evidence against current revisions.

Use these 14 reporting modules: Dashboard, Procurement, Formulation, Production, Inventory, POS, Partners, Sale, Dispatch, Franchise, Warehouse, Accounts, Reports, and System. Record shared, auxiliary, absent, and inaccessible areas explicitly. Navigation and folder names are leads for ownership, not proof.

## Choose the mode

Use the requested mode or infer the narrowest mode from the task. A bare invocation starts read-only discovery. Load references only when the task reaches the relevant area.

| Mode | Work and references |
| --- | --- |
| 1. Full discovery | Inventory the repositories, architecture and all 14 modules. Start with [module analysis](references/module-analysis.md) and [report templates](references/report-templates.md), then load relevant references as each layer is traced. |
| 2. Module audit | Inventory a selected module's UI and trace its backend, data, rules and dependencies. Start with [module analysis](references/module-analysis.md). |
| 3. Business rule validation | Compare implemented rules and calculations with dated, approved requirements. Use [business rules](references/business-rules.md). |
| 4. Gap analysis | Classify evidenced bugs, missing features, calculation drift, integration failures and integrity risks. Use [business rules](references/business-rules.md) and [report templates](references/report-templates.md). |
| 5. Root cause analysis | Trace the failure across UI, API, service, transaction and storage. Identify shared causes and confidence. Use [module analysis](references/module-analysis.md), then [API audit](references/api-audit.md) and [database audit](references/database-audit.md) as relevant. |
| 6. Controlled bug fixing | Implement the approved scope on an isolated Git branch. Follow the change procedure below and [QA testing](references/qa-testing.md). |
| 7. Automated testing | Plan or run appropriate Playwright, API and database integrity checks. Use [QA testing](references/qa-testing.md). Writing persistent test code requires an implementation request. |
| 8. Final verification | Review the diff, evidence, test results, affected modules and deployment readiness. Use [QA testing](references/qa-testing.md). |
| 9. Cross-module impact analysis | Trace changed callers, consumers, stored state and reports, then select regression checks. Use [module analysis](references/module-analysis.md) and [QA testing](references/qa-testing.md). Required for every code change under this skill. |

## Shared operating rules

- Audit modes may write requested reports under `docs/erp-360-audit/`. Keep application code and databases read-only during audits. The skill starts as instructions only and performs no automatic execution or fixes.
- Separate observed code, executed results and business expectations. Treat existing behavior and earlier reports as evidence to check. Link each confirmed bug to source or sanitized observations and a verification check. Mark uncertain requirements or findings **NEEDS BUSINESS CONFIRMATION**.
- Never expose secrets or customer data, modify live production data, or run destructive database commands. Migrations and deployment each require explicit approval. Before an approved risky non-production database operation, secure an approved backup and verify its restore path. Flag any intended effect on financial, stock or historical records before proceeding.
- Keep security review defensive. Inspect access controls and data handling and propose remediation and invariant checks. Respect applicable safety boundaries.

## Approved changes

Confirm the specific approved fix scope, capture repository revisions and dirty status, and create an isolated branch, preferably in a separate worktree when local edits overlap. Preserve architecture and existing callers unless the approved scope changes them. Trace cross-module impact before editing, then use normal entry points to implement and verify the smallest safe change. Account for old records, retries, concurrency and partial failure as applicable. Record the branch, evidence, diff, test outcomes and residual risks. Deployment readiness is a report, and deployment requires separate explicit approval.

Use [report templates](references/report-templates.md) for deliverable scope and evidence conventions. Audit helpers are manual and optional. See [helper rules](scripts/audit-helpers/USAGE.md).
