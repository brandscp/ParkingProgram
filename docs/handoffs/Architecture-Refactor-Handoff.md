# Architecture refactor handoff

The initial branch, `refactor/project-structure`, was at `da219fd`. Its
37 tests passed, and it predated the professional frontend and receipt-history
commits. The refactor uses a separate local branch, `codex/project-structure`,
based on published commit `fbc3468` from `feature/professional-ui`. That baseline
passed all 38 tests before the moves.

## Before and after

Express already handled EJS forms and JSON through shared application
operations. Flat operation modules, browser assets and repository documents
were filed together. The revised layout groups the same code by domain. Start-up
remains in `src/server.js` and HTTP assembly remains in `src/app.js`. The database
pool, authorization, transaction boundaries, view data, and entry points keep
their existing behavior.

| Previous path | New path |
| --- | --- |
| `src/operations/auth.js`, `shifts.js`, `vehicles.js`, `movements.js` | Each file goes into its namesake domain directory under `src/operations/`. |
| `src/operations/admissions.js`, `admission-terms.js` | `src/operations/admissions/` |
| `src/operations/tender.js` | `src/operations/payments/tender.js` |
| `src/operations/reports.js`, `receipt-history.js` | `src/operations/reports/` |
| `src/operations/command.js` | `src/operations/shared/command.js` |
| `src/config.js` | `src/config/index.js` |
| `src/views/auth.ejs`, `home.ejs`, `format.js` | `src/views/auth/index.ejs`, `home/index.ejs`, `helpers/format.js` under `src/views/`. |
| `src/public/parking.css` | `src/public/css/parking.css` |
| `src/public/vehicle-search.js`, `admission-recovery.js` | `src/public/js/` |
| Four `test/*.test.js` files | `test/integration/` |
| `docs/` application architecture, database, and interface design | `docs/architecture/` |
| `docs/` PRD and SRS | `docs/requirements/` |
| `docs/` course alignment and planning roadmap | `docs/planning/` |
| `docs/` C03, C06–C08, frontend, and receipt-history handoffs | `docs/handoffs/` |
| `docs/` C02 acceptance, C08 audit, M4 review, and verification plan | `docs/verification/` |
| `docs/` Windows deployment and recovery | `docs/deployment/` |

## Compatibility and references

- The configuration directory still resolves through `require('./config')`
  from the server and the corresponding directory imports in tests and the
  fixture. Certificate lookup still uses the repository's `.certs/` directory.
- EJS references canonical `/assets/css/` and `/assets/js/` URLs. Express also
  serves `/assets/parking.css`, `/assets/vehicle-search.js`, and
  `/assets/admission-recovery.js` from the relocated files.
- The [documentation index](../README.md) groups the relocated references.
  The [OpenAPI contract](../openapi.json), migration files, dependency review,
  and design evidence stay at their original paths.
- The root test command still discovers the same integration files. Their
  assertions and fixtures retain the same behavior.

## Validation

| Check | Result |
| --- | --- |
| Baseline and final integration suite | 38 passed, 0 failed and 0 skipped in both runs of `node --use-system-ca --env-file=.env.postgres --test`. |
| Static references | Compiled 27 EJS templates and resolved 78 includes, 77 relative imports and 258 local documentation links. |
| HTTP and assets | The demo started at [https://localhost:3444/login](https://localhost:3444/login). Sixteen page and asset requests returned 200, including the three legacy asset URLs. |
| Microsoft Edge | Signed in with the existing synthetic administrator and operator accounts. Verified both themes at 1280 and 390 px, theme persistence, search, mixed payment, recovery, exit, reentry, closing, receipt history and printing. The browser used the demo schema with a synthetic vehicle and saved its verification captures in an ignored local directory. |
| Git | Reviewed the staged and working-tree patches with `git diff --check` and inspected `git status --short`. The changes are staged for review on the local refactor branch. |

## Limits

The refactor covers the current application. The [roadmap](../../ROADMAP.md)
continues to track client workflows, LAN deployment, and recovery work.
