# Database setup

<!-- Local PostgreSQL schema and synthetic demo workflows. -->

## Apply and verify the schema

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
The [Windows client installation](deployment/windows-deployment.md) is a later release
step and uses native Windows services.

## Populate a demo database

Follow the [development setup](../README.md#development-setup) to install
dependencies and start the `parkingprogram-dev-db` container. Set up
[trusted local HTTPS certificates](../README.md#start-the-https-app). From
the repo root, create a separate database and apply all numbered migrations
in order. Stop if any command fails. Run this block once per fresh demo database.

```text
docker exec parkingprogram-dev-db createdb -U postgres parkingprogram_demo
docker cp db/migrations/. parkingprogram-dev-db:/tmp/parkingprogram-demo-migrations
docker exec parkingprogram-dev-db sh -ec 'for file in /tmp/parkingprogram-demo-migrations/*.sql; do psql -X -q -v ON_ERROR_STOP=1 -U postgres -d parkingprogram_demo -f "$file"; done'
```

In Fish, run:

```fish
env POSTGRES_DB=parkingprogram_demo DEMO_PASSWORD='ParkingDemo2026!' node --use-system-ca --env-file=.env.postgres db/fixtures/demo.js
env POSTGRES_DB=parkingprogram_demo npm start
```

In PowerShell, run:

```powershell
$env:POSTGRES_DB = 'parkingprogram_demo'
$env:DEMO_PASSWORD = 'ParkingDemo2026!'
node --use-system-ca --env-file=.env.postgres db/fixtures/demo.js
Remove-Item Env:DEMO_PASSWORD
npm start
```

Wait for `Demo ready: three vehicles, two paid admissions, one exit.` before
starting the app. In PowerShell, clear the database override with
`Remove-Item Env:POSTGRES_DB` after stopping the demo app.

Open [the demo login](https://127.0.0.1:3443/login) and use the synthetic
password you set above. Sign in as `operatora` and search for these plates:

| Plate | Demo workflow |
| --- | --- |
| `DEMO-101` | Paid entry. The vehicle is inside and ready for exit. |
| `DEMO-102` | Paid entry followed by an exit. |
| `DEMO-103` | Registered vehicle ready for **Cotizar entrada**. |

Sign in as `admina` to show the two receipts under **Recibos** and C$100 in
**Ingresos** for the seed date. Use `adminb` or `operatorb` to show the
second lot's separate records. The seeded operator shifts last eight hours.
For a later rehearsal, close the expired shift and open a new one, and select
the seed date in receipt and revenue filters.

To reuse the same records, start the app again with the database override.
The fixture requires an empty `parkingprogram_demo` database. For a clean
rehearsal or recovery from an interrupted seed, stop the app and run
`docker exec parkingprogram-dev-db dropdb -U postgres parkingprogram_demo`
only if you want to delete that demo's records, then repeat this section.

## Add a migration

Add the next numbered SQL file under [db/migrations](../db/migrations/), for
example `006_example.sql`. Start it with `BEGIN;` and end it with
`COMMIT;`. Keep previously applied files intact. On an existing development
database with migrations 001–005 already applied, copy and run only the new
file. Replace the example filename with the file you wrote:

```text
docker cp db/migrations/006_example.sql parkingprogram-dev-db:/tmp/006_example.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/006_example.sql
docker exec parkingprogram-dev-db psql -X -v ON_ERROR_STOP=1 -U postgres -d parkingprogram -f /tmp/db/tests/m3.sql
```

The final command uses the fixture copied during initial setup. Refresh it
with `docker cp db parkingprogram-dev-db:/tmp/` if it changed. Record which
migrations you applied. The project currently applies them manually with
`psql`. Verify the new file both on an existing development database and in
order on a fresh database. Commit the schema and any affected OpenAPI changes
before generating the affected controllers.
