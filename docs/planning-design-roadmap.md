# Planning and design roadmap

Version 0.2 - 2026-11-21. Owner: Brandon, working alone through planning and
design. His partner joins during implementation. No dates or effort estimates
are committed; use the completion checks below to track progress.

## Starting point and boundaries

The [PRD](PRD.md) is the confirmed client requirements baseline. Architecture,
logical database, and interface briefs exist as drafts. The [SRS](SRS.md) is now
a review draft. `tenant_id` and effective tenant isolation are required;
choosing whether to include them is no longer an open task.

This roadmap ends with a reviewed implementation handoff and committed
contracts. It does not schedule application coding, execute a red-team audit, or
claim that Windows installation or recovery works. Keep the complete PRD as the
final scope.

## Milestones

Complete M1–M2 first. Develop M3 and M4 iteratively so the data model and API
agree. M5 can start after M2 and feed changes back into those contracts. Finish
M6 before the final M7 review. Each milestone should produce a reviewable
result, not just time spent studying.

| Milestone                                              | Concrete work for Brandon                                                                                                                                                                                                                                                                                                                             | Output                                                                                                                          | Done when                                                                                                                                                                                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1. Review the system requirements**                 | Read SRS sections 1–4 against the PRD; identify any altered business rule or unsupported assumption; record genuine gaps without reopening settled billing choices.                                                                                                                                                                                   | Reviewed `srs.md`, with unresolved items identified                                                                             | Every PRD family is represented; tenant isolation is explicit; draft proposals and confirmed decisions are distinguishable.                                                                                                        |
| **M2. Design tenant and permission boundaries**        | Map each entity to tenant-owned, shared reference, or system maintenance data. Decide membership, login identity and provisioning. Write an operation/role/object matrix covering reads, writes, reports, corrections and backups. Decide the recovery authority boundary before assuming a tenant administrator can restore a database.              | Tenant ownership and permission sections in `architecture.md` and `database.md`; decisions D-01/D-02 and recovery boundary      | Walk through TA-01–04 on paper. Tenant A cannot access B by changing an identifier; an admin's scope and every backup's scope are explicit.                                                                                        |
| **M3. Complete the physical database design**          | Review the logical ERD; add tenant relationships; specify columns, exact money/time types, keys, same-tenant foreign keys, uniqueness, indexes and normalization rationale. Specify transaction locks for capacity, linked vehicles and financial changes. Prepare atomic migration scripts after selecting required tooling through the RFC process. | Updated `database.md`, physical schema and migrations; D-03 data decisions                                                      | Review entry/payment, renewal credit, correction and reconciliation examples. Validate migrations on an empty test database and verify critical constraints with negative cases. Record results without claiming app tests passed. |
| **M4. Define HTTP contracts and application behavior** | Inventory REST operations and page/form mappings; specify schemas, HTTP statuses, session/tenant/role requirements, errors, stale-state handling and idempotency. Choose supported versions and necessary packages with dependency RFC/audit evidence. Write the root constitution.                                                                   | Validated `docs/openapi.json`; updated `architecture.md`; root `CLAUDE.md` or `GEMINI.md`; dependency RFCs; D-03/D-04 decisions | Every planned operation maps to a requirement and permissions; example requests/responses validate; no endpoint design bypasses the shared business rules. Schema and API agree.                                                   |
| **M5. Review interface workflows**                     | Start with login, vehicle search, quote/payment and confirmed entry; then exit/overstay, renewals, shifts, corrections, reports, setup and recovery. Use the existing Stitch brief, Spanish copy and local assets. Show denied, invalid, empty, stale, failed and uncertain-result states.                                                            | Reviewed wireframes/screens and screen-to-operation mapping under `docs/design/`; updated `design.md`                           | Walk through the PRD acceptance scenarios using screens. No screen invents coverage, implies an unconfirmed payment succeeded, permits unpaid exit, or exposes another tenant.                                                     |
| **M6. Design Windows deployment and recovery**         | Document LAN naming/addressing, HTTPS trust on Chrome/Edge, services, firewall, secrets, filesystem privileges, updates, startup recovery, backup scheduling/retention, USB failure and maintenance restore. Specify tenant data boundaries and who can perform each maintenance action.                                                              | Deployment/recovery sections or linked procedures; D-05 decisions                                                               | A written installation and restoration walkthrough has explicit commands/tool choices, actors, prerequisites and failure handling. List the Windows checks to execute later; do not label the procedure Windows-verified yet.      |
| **M7. Review readiness and prepare the handoff**       | Attach concrete operation IDs, reviewed screens and planned test cases to the SRS individual PRD/SRS trace. Define synthetic two-tenant data, concurrency cases and course audit evidence. Resolve design blockers; review the package with the partner when implementation begins.                                                                   | Verification plan, final document cross-check, committed schema/OpenAPI baseline, and implementation handoff                    | The checklist below is satisfied, and the next implementation workflow is selected. No AI-generated endpoint precedes its committed schema and contract.                                                                           |

## Current checkpoint — 2026-11-24

M1–M2 reviewed. The SRS decision register records the fixed account membership,
permission matrix and tenant-scoped recovery boundary. M3 physical design and
empty-database validation completed on PostgreSQL 17.11. All three atomic
migrations applied. The two-tenant SQL fixture passed its positive cases and
eleven expected constraint failures, including a movement in one lot referencing
a vehicle in another.
[Reproduction commands and scope](database.md#migration-tooling-decision-and-verification)

M4 design completed. The [review](m4-review.md) covers 50 HTTP operations, page/form and permission mappings, the root constitution and dependency evidence. After design and before writing the implementation roadmap, rank tasks
against the [course rubric](course-alignment.md), identify the demonstrable
course milestone, then sequence outstanding client work.

M4 owns the HTTP side of D-03 and the package evidence for D-04. M5–M7 own the
screen review, recovery walkthrough and final trace. Validate and commit the
schema with OpenAPI before endpoint generation.

## Implementation readiness checklist

- [x] SRS reviewed; conflicts with the PRD resolved explicitly.
- [x] Tenant ownership, membership, object permissions and maintenance authority
      specified.
- [x] Physical 3NF schema, foreign keys, constraints and migrations validated.
- [x] OpenAPI validated; page/form mappings, errors and retry semantics
      specified.
- [ ] Security choices and Windows deployment/recovery procedures documented.
- [x] Required backend dependency RFC/audit evidence and root constitution
      present.
- [ ] All PRD/SRS requirements trace to design and planned verification,
      including PARK-10 and TA-01–04.
- [ ] Critical screens reviewed and remaining full-scope screen coverage
      accounted for.
- [x] Schema and OpenAPI committed before AI-generated backend endpoints.
- [ ] Handoff reviewed with the partner at implementation start; first workflow
      and ownership agreed then.

Brandon can finish the design package independently; the partner review occurs
when implementation starts. No implementation ownership, deadline, compensation
or commercial-use agreement is assigned by this roadmap. Runtime security audit,
Windows release verification and real recovery tests remain later obligations.

## Updating this roadmap

Check an item only with its output and review/validation evidence. Record new
decisions in the owning document and update the SRS trace as needed. If a later
implementation change affects the schema, API or permission boundary, revise and
commit the affected design/contract before generating the corresponding
endpoint.
