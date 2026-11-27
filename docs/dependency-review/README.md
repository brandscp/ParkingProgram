# Dependency RFC and compatibility evidence

<!-- Records the M4 package selection, lockfile, and CVE audit for argon2, express, ejs, and pg. -->

M4 design review, 2026-11-22. This isolated manifest and lockfile reproduce the
reviewed tree before application implementation. Reuse the lock when creating
the application manifest. Review changes and rerun the audit whenever the tree
changes.

| Package selected for review | Responsibility and alternative                                                                                                                                                                                                                                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| argon2 0.45.2               | Hash and verify passwords using Argon2id. The package handles salt generation, encoded parameters and verification. A wrapper around Node crypto would have to handle the encoded password format and comparisons. bcrypt is familiar and meets the course requirement. Argon2id adds a configurable memory cost and is the agreed choice for new accounts. |
| express 5.3.0               | Route pages and REST requests through shared authorization and error middleware. Building the equivalent on Node HTTP would add routing and middleware code to maintain.                                                                                                                                                                                    |
| ejs 7.0.2                   | Render local HTML templates with escaped interpolation. Building HTML strings manually would spread escaping responsibilities across page handlers.                                                                                                                                                                                                         |
| pg 8.23.1                   | Run parameterized PostgreSQL queries and keep one client for each transaction. Express middleware alone cannot speak the database protocol. The project already owns its SQL migrations.                                                                                                                                                                    |

The production audit reported zero known advisories in the resolved tree. See
[machine-readable result](audit.json) and
[exact dependency tree](package-lock.json). An audit checks known advisories as
of the run. Native binaries, application logic, hash parameter tuning and
release testing need separate verification.

## Reproduce on Linux or Windows

From this directory, with Node 24.22.3 and npm 11.19.1, run:

    node --version
    npm --version
    npm ci
    npm audit --omit=dev
    node check.cjs

The check hashes a generated practice password with Argon2id, verifies correct
and incorrect inputs, renders an escaped value via Express/EJS, and constructs
and closes a pg pool. Compare the printed OS, architecture and Node version with
the release target.

| Environment                          | Evidence                                                                                                                                                                                           |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux x64, Node 24.22.3, npm 11.19.1 | Clean install from the lockfile using the populated offline cache and package smoke check passed. npm flagged the argon2 install script for review. The bundled native binary loaded on this host. |
| Windows 11                           | Pending a native run. The package contains a win32-x64 prebuild. Verify the actual host architecture, run the same commands and record the result.                                                 |
| PostgreSQL 17.12                     | A live database connection, migrations and SQL fixture on the selected patch remain pending. Creating the pool in the smoke check opens no database connection.                                    |

Before deployment also test login, session revocation, HTTPS cookies, service
restart and database restoration on the target Windows installation. A clean
install for development can require network access. Normal parking operations
must work on the LAN without Internet.

[Upstream argon2 release](https://github.com/ranisalt/node-argon2/releases/tag/v0.45.2)
