# M4 API design review · 2026-11-24

<!-- Summarizes the 50-operation OpenAPI baseline, presentation priorities, and shared HTML/REST rules. -->

The [OpenAPI baseline](../openapi.json) describes 50 operations. Each operation
records its role, requirements, page/form route, inputs, outcomes and retry
mode. The contract and the [implementation constitution](../../AGENTS.md) govern
the application on both entry points. The
[dependency review](../dependency-review/README.md) covers the four selected
backend packages.

## Priority for the earlier course presentation

| Priority | Demonstration to build                                                                         | What an evaluator can observe                                                                                                                                                                 |
| -------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | Login, open a shift, find a vehicle, review its charge, confirm admission, recover the receipt | A working local full-stack workflow; a price change requires consent, and retrying after a lost response returns the original receipt.                                                        |
| 2        | Try the workflow as a second operator and with data from a second synthetic lot                | The server derives lot and role. A foreign vehicle, receipt or request key reveals no record. An operator can retrieve one own receipt but cannot list historical revenue or change settings. |
| 3        | Admit two eligible vehicles for the last covered space; settle a due exit                      | The transaction rechecks capacity and billing. Only one covered admission commits. A failed payment leaves the vehicle inside.                                                                |
| 4        | Renew a plan with credit, close a shift, correct a receipt and inspect the report              | The original close, adjustment, actual refund and net remain distinguishable. Excel follows the same authorized filters.                                                                      |
| 5        | Reconcile paper presence and restore a selected snapshot                                       | Unknown billing stays unknown. Restore requires confirmation and a verified single-lot recovery. Actual recovery is a later Windows demonstration.                                            |

## Shared HTTP decisions

- Each page route in x-page calls the same service as its API operation. A POST
  form corresponding to a PUT or DELETE operation supplies the equivalent
  validated command. HTML forms carry CSRF and request IDs as hidden inputs; the
  REST representation uses headers. Map server codes to Spanish messages. Login
  and logout keep their dedicated credential lifecycle.
- Require an active unrestricted session for ordinary operations. Inspect role
  before object lookup. A visible object with an invalid transition yields 409;
  missing or out-of-scope objects yield 404. Restricted sessions may only
  inspect the session, change their own password or sign out. Every
  authenticated response containing private data uses Cache-Control: no-store.
- Every command tagged command accepts one UUID per intended mutation. Bind its
  canonical digest to operation, path IDs, validated fields and edit
  preconditions. Under the lot lock, authorize first and check the stored result
  before current prices, shift state or edit versions. Identical input recovers
  the original outcome from immutable records; a mismatch gives 409. Preserve
  the minimal outcome needed to reproduce mutable-at-write values. A 404 from
  result lookup may also mean the original request is still running. Retry the
  same key. A reset replay can confirm completion but never redisplays the
  temporary password.
- Quotes bind actor, lot, vehicle or subscription, price, service rule, exchange
  rate and material eligibility inputs. Time-sensitive previews display
  estimated intervals. Recompute at commit. Elapsing seconds alone do not
  invalidate a quote. A billing boundary or changed economic terms does. Changed
  terms require explicit fresh confirmation. Treat a zero balance and unknown
  paper billing as distinct states.
- Login security, tenant ownership and denial apply across all families
  (AUTH-05, TEN-01–06, SEC-01–04, QUAL-05). Atomic failures, server time,
  whole-córdoba change, retries and actor history apply throughout posting. Host
  availability, backup scheduling and Windows recovery are service
  responsibilities with observable outcomes (OPS-01–04, QUAL-01/06).
  Provisioning and administrator-account reset are local maintenance procedures.
  The nightly backup runs without a browser.
- API responses for host USB copy and restore describe a completed, verified
  result. A client timeout leaves the outcome uncertain. Persist external
  operation identity and outcome through a restore, including interruption and
  reauthentication. The [M6 recovery procedure](../deployment/windows-recovery.md) covers the
  journal and the 409 result for a previously committed operation removed by
  restore. That response requires reconciliation before trying a new command.

## Review boundary

The M4 check validates the OpenAPI 3.1 document against the official schema,
local references, path parameters, unique operation IDs, role/page/requirement
mappings and JSON body examples. The validation run passed all 53 JSON examples
and six expected input rejections. Runtime authorization, concurrent
transactions, hash cost tuning, a live database on 17.12, Windows installation
and actual restore need execution evidence. M5 reviews Spanish screens and M7
attaches the runtime test cases to the trace.
