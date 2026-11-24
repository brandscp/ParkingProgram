# ParkingProgram

Local parking management for a single parking lot in Diriamba, Nicaragua.

COP3851 Web Development II is the earlier delivery milestone. After design, prioritize rubric evidence and the functional parking workflows it requires. Track remaining PRD work through client delivery.
The accepted stack is JavaScript, Node.js/Express, PostgreSQL, and server-rendered
EJS pages with local CSS and browser JavaScript for interactions. See the [agreed versions](docs/architecture.md#data-transactions-and-remaining-work) and [M4 API contract](docs/openapi.json).

The [Product Requirements Document](docs/PRD.md) is the canonical source for scope,
operating rules, permissions, acceptance criteria, and confirmed decisions.
It is self-contained and does not depend on the original Word proposals.

The requirements baseline is confirmed. Architecture and interface design are in progress:

- [Software Requirements Specification](docs/SRS.md): review draft covering system behavior, required tenant isolation, and verification trace.
- [Planning and design roadmap](docs/planning-design-roadmap.md): Brandon's solo milestones through the implementation handoff; his partner joins during implementation.
- [Architecture](docs/architecture.md): deployment, application boundaries, data and transactions.
- [Physical database design](docs/database.md): tenant ownership, transaction rules, PostgreSQL migrations and repeatable constraint checks.
- [Interface design and Stitch brief](docs/design.md): visual rules, identification mark, and screen workflows.
- [Course alignment](docs/course-alignment.md): rubric requirements, evidence still needed, and their relationship to the client product.
