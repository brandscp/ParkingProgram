# Planning and design roadmap

<!-- Tracks solo design milestones M1–M7 and completion checks before implementation handoff. -->

Version 0.3 - 2026-11-26. Owner: Brandon, working alone through planning and
design. His partner joins during implementation. No dates or effort estimates
are committed; use the completion checks below to track progress.

## Starting point and boundaries

The [PRD](../requirements/PRD.md) is the confirmed client requirements baseline. The
[SRS](../requirements/SRS.md) specifies system behavior and required tenant isolation.
This roadmap covers planning and design through the [implementation roadmap](../../ROADMAP.md).
The handoff sequences the course demonstration before full client acceptance
and installation. Runtime security, Windows installation and recovery checks
follow in their respective delivery stages.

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

## Current checkpoint — 2026-11-26

M5 workflow drafts and the [desktop acceptance walkthrough](../design/m5-review.md) cover AC-01–18, PARK-10 and the tenant-isolation review cases. The design review is recorded. Brandon’s visual sign-off and runtime verification remain pending.

M6 design is documented in the [Windows installation walkthrough](../deployment/windows-deployment.md)
and [backup and recovery walkthrough](../deployment/windows-recovery.md). D-05 records the
deployment and maintenance choices. Windows service, browser and real-restore
verification are release checks.

M1–M2 reviewed. The SRS decision register records the fixed account membership,
permission matrix and tenant-scoped recovery boundary. M3 physical design and
empty-database validation completed on PostgreSQL 17.11. All three atomic
migrations applied. The two-tenant SQL fixture passed its positive cases and
eleven expected constraint failures, including a movement in one lot referencing
a vehicle in another.
[Reproduction commands and scope](../architecture/database.md#migration-tooling-decision-and-verification)

M4 design completed. The [review](../verification/m4-review.md) covers 50 HTTP operations,
page/form and permission mappings, the root constitution and dependency evidence.

M7 completes the design review and handoff. The [verification plan](../verification/verification-plan.md)
links the individual requirements, all PRD acceptance scenarios and TA-01–04
to planned cases, API operations and M5 screen references. The
[course-first roadmap](../../ROADMAP.md) selects login through paid
admission and receipt recovery as the first end-to-end workflow. The course
demonstration also exercises exit and shift/revenue review. Client installation
and the remaining PRD workflows follow the course. Plan ordinary use without
recurring paid support.

The M7 cross-check matched 62 PRD and 24 supplemental SRS requirements,
18 client and four tenant acceptance scenarios, and all 50 OpenAPI operations
to 22 planned cases. Local document links, screen anchors and the OpenAPI
examples passed static checks. Runtime evidence will be collected during delivery.

M4 owns the HTTP side of D-03 and the package evidence for D-04. M5 owns screen
review, M6 owns the recovery walkthrough and M7 owns the final trace. Review,
validate and commit any M6 maintenance schema and API revisions before
generating the affected endpoints.

## Implementation readiness checklist

- [x] SRS reviewed; conflicts with the PRD resolved explicitly.
- [x] Tenant ownership, membership, object permissions and maintenance authority
      specified.
- [x] Physical 3NF schema, foreign keys, constraints and migrations validated.
- [x] OpenAPI validated; page/form mappings, errors and retry semantics
      specified.
- [x] Security choices and Windows deployment/recovery procedures documented.
- [x] Required backend dependency RFC/audit evidence and root constitution
      present.
- [x] All PRD/SRS requirements trace to design and planned verification,
      including PARK-10 and TA-01–04.
- [x] Critical screens desk-reviewed and full-scope screen references linked.
      Brandon's visual sign-off remains a kickoff item.
- [x] First workflow and delivery order selected in the handoff.
- [x] Core schema and OpenAPI baseline committed in `7daea10`, with the restore
      contract refinement in `f98dd24`. Validate and commit future revisions
      before generating affected controllers.
- [ ] Handoff reviewed and work assigned with the partner at implementation
      kickoff.

The design package is ready for the partner kickoff. Confirm actual work
ownership, the course date and visual sign-off at kickoff. Commercial decisions
are separate. Course security evidence and client installation/recovery remain
delivery obligations.

## Updating this roadmap

Check an item only with its output and review/validation evidence. Record new
decisions in the owning document and update the SRS trace as needed. If a later
implementation change affects the schema, API or permission boundary, revise and
commit the affected design/contract before generating the corresponding
endpoint.
