# Client product and COP3851 course alignment

<!-- Maps COP3851 rubric requirements and evidence to the client product scope. -->

## Purpose and authority

The [implementation roadmap](../../ROADMAP.md) orders the runnable parking workflow
and evidence for the earlier presentation. Client installation and the remaining
acceptance work follow the course delivery. At presentation, report the
implemented workflows and evidence for each criterion. The proposed course
feature cutoff is pending instructor acceptance.

The PRD governs client behavior, permissions, and local operation.
[Architecture](../architecture/architecture.md) governs technical decisions, and
[interface design](../architecture/design.md) governs the visual direction. This document maps
academic requirements and their evidence without redefining business rules.

Course source: _Web_Development_II_Final_Project_Specification.pdf_, COP3851,
Fall 2026, page 1, “Contract-First REST APIs & DevSecOps Pipeline.” The PDF is
the course authority. Mapping below records requirements and planned evidence,
not completed implementation or instructor approval.

## Confirmed implementation direction

- JavaScript, Node.js/Express, PostgreSQL, server-rendered HTML/CSS pages, and
  browser JavaScript for interactions. EJS, pg, npm, Argon2id and
  PostgreSQL-backed cookie sessions are selected. The initial package review and
  Linux smoke check are recorded below. Windows verification remains pending.
- A REST API and page/form routes use shared business logic and authorization.
- One Windows 11 host serves local Chrome/Edge clients; normal operations work
  without Internet. The PDF does not explicitly require public/cloud hosting.
- React and TypeScript are outside the accepted stack. OpenAPI describes the
  API; it does not require an OpenAI integration or an AI feature in the client
  product.

## Rubric and evidence to produce

| Course requirement                           | Relationship to the client product                                                        | Current status / required evidence                                                                                                                                                                                                                          |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API contract and 3NF schema — 25%            | Predictable API and consistent relational records                                         | Physical schema, 3NF rationale, atomic migrations and PostgreSQL constraint checks are recorded in [database design](../architecture/database.md). The [validated M4 contract and review](../verification/m4-review.md) define the HTTP and page behavior before controller implementation. |
| Full-stack architecture and middleware — 20% | Local pages, API, authoritative billing, and reliable operations                          | [Architecture](../architecture/architecture.md#pages-rest-contracts-and-security) defines shared authorization and transactions. Implement REST routes and middleware, then demonstrate the running service.                                                                |
| API security and BOLA red-team audit — 25%   | Protect personal/financial records and role-specific actions under AUTH-01–05 and QUAL-05 | The [verification plan](../verification/verification-plan.md#evidence-for-the-course-review) defines defensive checks and evidence. Submit the required course audit records, remediation and retests for the running demo.                                                 |
| Functional community solution — 20%          | Working parking workflows addressing the community need                                   | Map the workflows demonstrated at the course presentation to acceptance evidence. Track the full client acceptance criteria, including PARK-10, local operation, concurrent admissions/payments and real backup restoration, through client delivery.       |
| Live defense and API extension — 10%         | Explain and maintain authorization rules                                                  | Prepare to explain the API and implement new authorization middleware rules live; demonstration remains pending.                                                                                                                                            |

Additional explicit course obligations:

- Use parameterized queries or ORM bindings exclusively for database values;
  document how queries comply with the prohibition on dynamic SQL.
- Use secure sessions or JWT handling, Argon2/BCrypt password hashing, and auth
  cookies with HttpOnly, Secure, and SameSite=Strict. Use trusted HTTPS for the
  local course demo. Configure customer LAN trust during client installation.
- Enforce explicit allowed origins without wildcard CORS and security headers.
- Add a root `CLAUDE.md` or `GEMINI.md` system constitution covering contract
  compliance, object/row authorization, database bindings, and cookie security.
  The [root constitution](../../AGENTS.md) records these rules.
- Before adopting AI-suggested backend npm packages, write a [DEPENDENCY RFC]
  with justification, comparison against custom middleware, and `npm audit` CVE
  findings. The [M4 dependency review](../dependency-review/README.md) covers
  Express, EJS, pg and argon2 with the reviewed lockfile and advisory report.

## Tenant isolation

The PDF's constitution example uses `WHERE tenant_id = current_user`. A tenant
represents the parking organization; its identifier is distinct from a user's
identifier. Derive tenant scope from authenticated membership and enforce it
throughout queries and relationships, with negative access tests.

Brandon confirmed on 2026-11-20 that `tenant_id` must be included to meet the
course requirement. The
[physical schema](../architecture/database.md#physical-ownership-and-keys) and
[permissions](../architecture/architecture.md#operation-and-object-permissions) define
membership, relationships, administrator scope, exports and recovery authority.
Use two synthetic tenants for course denial evidence, then extend it to client
exports and restores following the
[SRS trace](../requirements/SRS.md#tenant-acceptance-scenarios).

## Product features and academic artifacts

| Item                                                                           | Treatment after the course                                                                                                                        |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full client workflows, access controls, validation, transactions, and recovery | Permanent product responsibilities. Course completion is not a reason to remove them.                                                             |
| OpenAPI, migrations, architecture, and dependency rationale                    | Retain with the project for maintenance.                                                                                                          |
| Audit logs, rubric mapping, and defense material                               | Development/academic evidence; keep outside operator workflows. Use synthetic demonstration data and an isolated database for attack exercises.   |
| Required tenant isolation                                                      | Confirmed course constraint; retain and verify scope across runtime data access, exports and recovery. Client deployment remains one parking lot. |

Changing an academic artifact is different from removing a runtime control. For
a later runtime change, record affected PRD requirements, contracts, data
migrations, and verification; remove a feature only after resolving those
effects.

## Collaboration decisions still needed

Both contributors know JavaScript; the stack supports contributions to complete
workflows. Brandon owns planning and design alone; his partner joins during
implementation, as tracked in the [roadmap](planning-design-roadmap.md). The
[kickoff plan](../../ROADMAP.md#kickoff-with-the-teammate) proposes parallel work
on the shared foundation and first workflow. Assign actual owners and agree
deadlines together. Commercial use and compensation are separate decisions.
