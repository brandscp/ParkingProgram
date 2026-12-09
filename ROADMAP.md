# ParkingProgram roadmap

<!-- Course milestones, issue-sized tasks, and the later client release. -->

**Order** · Course demo → full client workflows → Windows installation

Start with the [README setup](README.md#development-setup). Use the
[PRD](docs/requirements/PRD.md), [OpenAPI](docs/openapi.json), and
[verification plan](docs/verification/verification-plan.md#planned-cases) for
task details. Validate and commit contract and schema revisions before
generating the affected controllers.

## Course delivery

| Task                                  | Done when                                                                                                                                                       | Depends on |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| C01 · Bootstrap the app and test DB   | Express/EJS runs locally over trusted HTTPS. Migrations and a two-lot fixture run from documented commands.                                                     | —          |
| C02 · Sign in and enforce lot scope   | Session cookies, role checks, validation and errors work through forms and REST. Lot A cannot read or modify lot B.                                             | C01        |
| C03 · Open a shift and find a vehicle | Operator opens their shift and can search, select, or register a vehicle.                                                                                       | C02        |
| C04 · Quote and record paid entry     | Server quotes the tariff and tender. Confirming creates one entry and receipt.                                                                                  | C03        |
| C05 · Recover a payment result        | Retry returns the original receipt. Lost responses and restarts produce no duplicate charge.                                                                    | C04        |
| C06 · Settle exit and support reentry | Full payment permits exit. An unpaid vehicle stays inside. Valid reentry adds no charge.                                                                        | C04        |
| C07 · Close and review the shift      | Operator sees their totals. Admin resolves an open shift and reviews daily revenue.                                                                             | C04        |
| C08 · Verify and rehearse the demo    | Run the workflow and two-lot checks. Collect [rubric evidence](docs/planning/course-alignment.md#rubric-and-evidence-to-produce) and rehearse the live defense. | C05–C07    |

Course staff acceptance of this demo scope is pending. Move any extra
instructor-required workflow forward after the core path. For the first entry
screen use the [M5 drafts and operation map](docs/design/m5-operator-entry.md).
Use the quote rule and server time for the estimate. Render confirmed details
from committed records.

## Client delivery after the course

| Task                                          | Done when                                                                                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P01 · Subscriptions and covered parking       | Purchases, renewals, credits, alerts and concurrent admissions pass their checks.                                                                            |
| P02 · Corrections, settings and reporting     | Admin workflows preserve financial history and produce the required Excel output.                                                                            |
| P03 · Paper reconciliation                    | Administrator reconciles actual presence and handles PARK-10 departures.                                                                                     |
| P04 · Snapshots and USB recovery              | Automatic retention and an isolated, real USB restore pass the [recovery checks](docs/deployment/windows-recovery.md#4-windows-release-evidence-to-collect). |
| P05 · Windows installation and owner handover | [Windows deployment](docs/deployment/windows-deployment.md) works on the client LAN. Owner can check backup status and use the recovery instructions.        |

Plan routine use without recurring paid support. Agree on a local contact for
host recovery, administrator credential recovery, and certificate renewal before
go-live.

## Kickoff with the teammate

- Brandon owns C01 and C02. Fernando starts the C03 vehicle and shift pages and
  verifies the development setup on Windows. Agree on form and session inputs
  before integration. Either contributor can claim the next ready issue after
  this initial split.
- Keep the live assignee, status and pull request on the shared board. Before
  starting a task, claim its issue and move it to **In Progress**. Use **Ready →
  In Progress → Review → Done**, and leave blockers on the issue.
- Give each issue one owner and one short definition of done. Both people can
  review work. Use the task ID in the title to connect it to this plan.
- Confirm the course deadline, screen sign-off, demo responsibilities, and the
  first tasks together.

Copy this for new issues:

```markdown
### Task

One outcome or workflow change.

### Done when

- [ ] One observable behavior or verification check.

### Depends on

Link the issue that must finish first, if any.
```

## Shared board

Recommended setup: a GitHub Project with a Board view, using issues from
`brandscp/ParkingProgram`. Give both contributors access to the repository and
the Project. Show **Status** and **Assignees** so either person can see which
tasks are claimed.
[GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects)
·
[Project access](https://docs.github.com/en/issues/planning-and-tracking-with-projects/managing-your-project/managing-access-to-your-projects)

1. On your GitHub profile, open **Projects → New project → Board**. Name it
   **ParkingProgram** and keep visibility private.
2. In the Project settings, open **Manage access** and give Fernando **Write**
   access. Give him repository access separately if needed.
3. Add repository issues for C01–C08. Set the board columns to **Ready**, **In
   Progress**, **Review**, and **Done**. Assign C01–C02 to Brandon and C03 to
   Fernando. Leave the other issues available to claim when ready.

[Create a personal project](https://docs.github.com/en/issues/planning-and-tracking-with-projects/creating-projects/creating-a-project#creating-a-user-project)

For Codex to read the same board, each contributor uses their own GitHub
credential and registers the official read-only Projects endpoint. The example
expects the token in the Codex process environment. GitHub documents
`read:project` for read access. Use the permissions required by the board and
repository. Keep credentials out of this repository.

```text
codex mcp add parking-projects --url https://api.githubcopilot.com/mcp/x/projects/readonly --bearer-token-env-var GITHUB_PROJECTS_TOKEN
```

[GitHub MCP endpoints](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md)
·
[Project token permissions](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects#authentication)
· [Codex MCP configuration](https://developers.openai.com/codex/mcp)
