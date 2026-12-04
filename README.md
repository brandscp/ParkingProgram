# ParkingProgram

Local parking management for a single parking lot in Diriamba, Nicaragua.

COP3851 Web Development II is the first delivery milestone. The
[implementation roadmap](ROADMAP.md) starts with a running
parking workflow and course evidence, then schedules the remaining PRD work and
installation at the parking lot. The accepted stack is JavaScript,
Node.js/Express, PostgreSQL, and server-rendered EJS pages with local CSS and
browser JavaScript for interactions. See the
[agreed versions](docs/architecture.md#data-transactions-and-remaining-work) and
[M4 API contract](docs/openapi.json).

The [Product Requirements Document](docs/PRD.md) is the canonical source for
scope, operating rules, permissions, acceptance criteria, and confirmed
decisions. It is self-contained and does not depend on the original Word
proposals.

## Development setup

The development app renders an EJS landing page over HTTPS after checking the
local PostgreSQL schema. Use synthetic data for this setup.

### Requirements

- [Git](https://git-scm.com/install/) to clone the repository.
- PostgreSQL 17 for the database. These steps use Docker so both developers
  run the same PostgreSQL major and use the bundled `psql` client.
- [Node.js 24 LTS and npm](https://nodejs.org/en/download) for application
  development. The [dependency review](docs/dependency-review/README.md)
  records the tested versions and how to run the separate package smoke test.
- Internet access for the first tool installation and image download.

Clone the repo from a terminal after your GitHub account has access:

```text
git clone https://github.com/brandscp/ParkingProgram.git
cd ParkingProgram
```

### Install Node.js dependencies

From the repo root on Linux or Windows, check your Node.js and npm versions
and install the dependencies from the committed lockfile:

```text
node --version
npm --version
npm ci
```

Use `npm ci` for a fresh checkout. Use `npm install` when intentionally
changing dependencies, and include the updated lockfile with the manifest.

### CachyOS Linux

Install Docker Engine and start its service. Check for both Client and Server
in the output:

```sh
sudo pacman -Syu --needed docker
sudo systemctl enable --now docker.service
sudo docker version
```

If your account already has Docker access, you can omit `sudo` from the Docker
commands. Otherwise prefix each `docker` command below with `sudo`.
[Arch Docker package](https://archlinux.org/packages/extra/x86_64/docker/)

### Windows 11

Install or update WSL 2 from PowerShell as administrator. If WSL is already
installed, start with `wsl --update`. Restart if prompted.

```powershell
wsl --install --no-distribution
wsl --update
```

Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/).
Open it, use the WSL 2 backend with Linux containers, then run
`docker version` in PowerShell. Wait until both Client and Server appear.
The remaining commands run from the repo directory in PowerShell.
[Docker WSL 2 setup](https://docs.docker.com/desktop/features/wsl/)

### Start PostgreSQL

From the repo root, copy the template:

```fish
cp .env.example .env.postgres
```

In Windows PowerShell:

```powershell
Copy-Item .env.example .env.postgres
```

Set your own local password. Git ignores this file. Use this database with
synthetic data only. Check whether the development container already exists:

```text
docker ps -a --filter name=parkingprogram-dev-db
```

If the exact container name is listed, use `docker start parkingprogram-dev-db`
when it is stopped. If it is absent, create it once:

```text
docker run -d --name parkingprogram-dev-db --env-file .env.postgres -p 127.0.0.1:5432:5432 -v parkingprogram-dev-pgdata:/var/lib/postgresql/data postgres:17
```

Wait until the readiness check says **accepting connections**:

```text
docker exec parkingprogram-dev-db pg_isready -h 127.0.0.1 -U postgres -d parkingprogram
docker exec -it parkingprogram-dev-db psql -h 127.0.0.1 -U postgres -d parkingprogram -W -c "SELECT version();"
```

The second command prompts for your local password. The host connection is
`127.0.0.1:5432` and the database is `parkingprogram`. If port 5432 is already
in use, use `-p 127.0.0.1:5433:5432` when creating the container and connect
from the host on port 5433. The Docker volume keeps the database between
`docker stop parkingprogram-dev-db` and `docker start parkingprogram-dev-db`.
The password file supplies the initial password for a fresh volume.
[Official PostgreSQL Docker image](https://hub.docker.com/_/postgres)

### Apply and verify the schema

From the repo root, run these in order on the fresh development database.
Stop at any error. Each numbered migration is applied once. The final check
rolls back its test data and can be rerun.

```text
docker cp db parkingprogram-dev-db:/tmp/
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/migrations/001_parking.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/migrations/002_admission.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/migrations/003_collections.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/migrations/004_session_lookup.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/migrations/005_admission_quote_key.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/tests/m3.sql
```

Look for `M3 schema checks passed`. The check validates database constraints.
The [Windows client installation](docs/windows-deployment.md) is a later release
step and uses native Windows services.

### Start the HTTPS app

Install [mkcert](https://github.com/FiloSottile/mkcert#installation). On
CachyOS, install the `mkcert` and `nss` packages. Then run these commands
from the repository root in Fish or PowerShell:

```text
mkdir .certs
mkcert -install
mkcert -cert-file .certs/localhost.pem -key-file .certs/localhost-key.pem localhost 127.0.0.1
npm start
```

Create `.certs` and generate the certificate once per checkout, or regenerate
it when it expires. The certificate and key stay local. Restart the browser
after installing the local CA if it still shows a certificate warning.

Open [the local app](https://127.0.0.1:3443/) and confirm that the
ParkingProgram page loads without a certificate warning. Stop the app with
Ctrl+C. If you mapped PostgreSQL to port 5433, set `APP_DB_PORT=5433` in
`.env.postgres`; the app reads this file and uses the same local database and
password. Set `APP_PORT` in that file if port 3443 is in use and update the
browser URL accordingly.

### Add a migration

Add the next numbered SQL file under [db/migrations](db/migrations/), for
example `004_session_lookup.sql`. Start it with `BEGIN;` and end it with
`COMMIT;`. Keep previously applied files intact. On an existing development
database with migrations 001–003 already applied, copy and run only the new
file. Replace the example filename with the file you wrote:

```text
docker cp db/migrations/004_session_lookup.sql parkingprogram-dev-db:/tmp/004_session_lookup.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/004_session_lookup.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/tests/m3.sql
```

The final command uses the fixture copied during initial setup. Refresh it
with `docker cp db parkingprogram-dev-db:/tmp/` if it changed. Record which
migrations you applied. The project currently applies them manually with
`psql`. Verify the new file both on an existing development database and in
order on a fresh database. Commit the schema and any affected OpenAPI changes
before generating the affected controllers.

## Project documents

- [Software Requirements Specification](docs/SRS.md): review draft covering
  system behavior, required tenant isolation, and verification trace.
- [Planning and design roadmap](docs/planning-design-roadmap.md): Brandon's solo
  milestones through the implementation handoff; his partner joins during
  implementation.
- [Architecture](docs/architecture.md): deployment, application boundaries, data
  and transactions.
- [Windows deployment](docs/windows-deployment.md) and
  [backup and recovery](docs/windows-recovery.md): M6 runbooks and later Windows
  release checks.
- [Physical database design](docs/database.md): tenant ownership, transaction
  rules, PostgreSQL migrations and repeatable constraint checks.
- [Interface design and Stitch brief](docs/design.md): visual rules,
  identification mark, and screen workflows.
- [Course alignment](docs/course-alignment.md): rubric requirements, evidence
  still needed, and their relationship to the client product.
- [Verification plan](docs/verification-plan.md): planned cases linked to
  requirements, API operations, and reviewed screens.

### C02 local verification

With development PostgreSQL and trusted HTTPS configured, run
`node --env-file=.env.postgres --use-system-ca --test test/c02.test.js`.
The test creates and removes its own schema and populates synthetic accounts.

For an interactive demonstration, create an empty disposable database named
`parkingprogram_c02_test`, apply migrations 001–005, and select it with
`POSTGRES_DB` in your local environment. Set `C02_TEST_PASSWORD` locally to a
synthetic password of at least 15 characters. Run
`node --env-file=.env.postgres db/fixtures/c02.js`, then `npm start` using
the same database. Sign in at `/login` as `admina`, `operatora`, `adminb`
or `operatorb`. The seed runs once on an empty database. See the
[C02 specification and acceptance matrix](docs/c02-acceptance.md).

### C03–C05 local verification

The same fixture supplies synthetic lots with configured tariffs and an open
operator shift. Sign in as `operatora`, register or select a vehicle, and choose
**Cotizar entrada**. Enter the received amounts, calculate change, and confirm
to open the committed receipt. If a response is lost, open the checkout or vehicle search in the same browser profile, sign in with the original account, and use **Verificar resultado**. Pending attempts survive closing the tab.

Run the HTTPS integration suite with
`node --env-file=.env.postgres --use-system-ca --test`.
The tests apply the migrations in temporary schemas, exercise two-lot isolation,
and check receipt recovery after a dropped response and a new app process.
