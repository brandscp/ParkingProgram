# Windows backup and recovery

<!-- M6 procedures for tenant-scoped snapshots, media handling and restoration. -->

This design applies to the [Windows installation](windows-deployment.md).
The lot administrator performs routine exports and confirms restores through the
browser. The maintenance worker owns the files and database recovery operations.
Brandon handles host replacement and local credential recovery. The procedures
below specify implementation behavior and Windows release checks.

## 1. Create and retain local snapshots

Use the maintenance service as the scheduler. Compute the most recent due
midnight with `America/Managua`; store actual UTC snapshot instants and show
them in Nicaragua time. Persist the satisfied midnight alongside the backup
catalog and serialize scheduled work per lot. At service startup reconcile
durable state first. If several midnights were missed, take one catch-up after
database readiness and record its real snapshot time. Service health checks
re-evaluate due work after sleep or a DB interruption. A failed attempt leaves
the checkpoint due, reports failure and retries with a bounded delay. Restart
after a completed run for the same midnight leaves a single scheduled success.

1. Reserve a snapshot ID and open a PostgreSQL `REPEATABLE READ READ ONLY`
   transaction. Establish the snapshot with the first data query and record its
   actual start instant. Export rows with explicit columns and parameterized
   `tenant_id` predicates in that transaction. Include settings, tariffs,
   accounts, vehicles, subscriptions, visits, presence, collections, shifts,
   corrections and business operation results. Include the tenant UUID and
   schema revision in the manifest. Exclude sessions, shared reference rows,
   DB roles/secrets, host backup metadata and other lots.
2. Write a versioned data-only package using the existing PostgreSQL client and
   Node standard libraries. Preserve decimal, timestamp and binary values
   losslessly. Use an allowlisted relation/column manifest with row counts,
   format/schema version and snapshot ID. Encrypt/authenticate the package
   using a per-lot AES-256-GCM key, a unique 96-bit nonce per key and a full
   authentication tag. Bind the envelope version and key ID as authenticated
   data. Keep keys in the maintenance ACL directory and an independent secure
   offline copy held by Brandon. Retain older keys while any supported
   recovery copy needs them. Do not distribute a key with its snapshot.
3. Write to a temporary file on the destination volume, flush, close, reread,
   and verify digest, authentication tag and manifest. Publish with a same-
   volume rename. Only then mark that snapshot usable and satisfy the persisted
   midnight. Publish redacted outcomes through `backupStatus`. On restart,
   reconcile interrupted attempts and published files against the catalog,
   verifying files before adopting an interrupted publication. Exclude missing,
   incomplete and unusable files from available restore sources.
4. Keep the latest 30 successful usable **scheduled** snapshots per lot. Only
   prune after a newer copy verifies and its completion is durably recorded.
   Pin copies during USB export or restore. Record cleanup failures and retry
   cleanup without losing the new success. On low space or a failed write,
   keep existing usable backups and alert the administrator. Keep pre-update and
   pre-restore safety copies through verification of the changed system and its
   next usable backup. These copies do not displace any of the scheduled 30.

Use [PostgreSQL consistent read transactions](https://www.postgresql.org/docs/17/sql-set-transaction.html)
and [Node authenticated encryption](https://nodejs.org/docs/latest-v24.x/api/crypto.html#deciphersetauthtagbuffer-encoding)
as the implementation references.

## 2. Copy to and recover from USB

Brandon provisions dedicated media and a service-writable folder on the host,
records the volume identity and approved folder, and checks it with `Get-Volume`
and `Get-Partition`. The lot administrator inserts the approved USB at the host,
selects an already completed local snapshot from **Copias y restauración** and
confirms export. The service accepts a snapshot ID from the browser and uses
only the approved host volume and folder.
The worker authenticates the requester, pins the source, resolves the approved
volume identity, and checks the destination is within the designated folder
and has sufficient free space. Reject reparse-point escapes and recheck the
volume when reopening a file.

Copy to a temporary file on that USB, flush and close, reopen and compare
SHA-256 with the source, and publish the verified copy under its snapshot ID.
Return success only after publication. Unplugged, wrong, read-only or full media
and failed digest checks leave the local source intact and report a separate
USB failure. Clean up incomplete files when the volume is available. The
administrator waits for confirmed success, safely ejects, and can optionally
rotate copies off the host. A lost response is resolved using the original
actor and request ID with `operationResult` before resubmitting identical
input. The worker records each export outcome independently of tenant data.

For recovery, the worker recognizes only candidate files in the provisioned
folder. Verify the package authentication, compatible schema and exact tenant
UUID before listing a candidate for that lot. An encrypted package for another
lot is never exposed through the administrator interface. List a snapshot ID
once, preferring the verified local copy when both sources hold identical
content. Verify again after copying to an ACL-protected staging area. Corrupt
or disconnected media leaves the live database intact.

## 3. Restore the selected lot

1. The lot administrator stops taking entries and payments for the affected
   lot, opens **Copias y restauración**, checks the real snapshot timestamp
   and explicitly accepts losing later changes. Use `restoreSnapshot` with
   the matching snapshot ID and a new request UUID. Confirm that the requesting
   administrator will still have a matching active account after replacement.
   If the account is missing from the snapshot, defer to local recovery.
2. The web service submits a constrained job through a durable DB queue,
   using the authenticated tenant, actor and request key. Pass only validated
   fields and a reference to the current session. The worker rechecks session,
   unrestricted administrator role, tenant and snapshot authority before
   opening the scoped file. Persist the job and input digest in the external
   journal before replacement. Serialize duplicates by tenant, actor and
   request key. Reject reuse with changed inputs.
3. Stage and verify the package in a private workspace. Accept only the
   supported schema version and data types. Import typed rows through fixed
   statements into isolated staging and validate the tenant on every row,
   manifest counts, references and login conflicts. Preserve specific
   historical IDs. Verify there is a usable administrator. On a live host,
   retain current credential and access state for matching accounts; restored
   accounts without a current counterpart stay disabled pending local review.
   This prevents an old snapshot from reactivating revoked access.
4. Acquire the lot-row lock and persist its maintenance flag, then drain
   in-flight work. Ordinary handlers and local write jobs check that flag
   under the same lock before deriving state or writing. Suspend normal lot
   reads and reports during recovery. Permit recovery status and the
   authentication actions needed to resume. Capture and verify a pre-restore
   safety copy with the gate closed before changing live rows. Keep the gate
   closed across service restarts. Other lots stay outside this maintenance
   window.
5. In a single transaction, reacquire the lot lock, repeat final checks, and
   run the fixed, scoped replacement routine. Preserve the tenant registry,
   shared categories and other lots. Revoke all affected lot sessions and
   discard stale quotes. Keep current backup files and the external journal.
   Reconcile DB backup projections from the host catalog. Delete the affected
   `backup_export` projections before replacing accounts, then rebuild the rows
   whose foreign keys still resolve. Keep the historical export attribution
   in the host journal. Write the restore commit marker to maintenance
   metadata in the same transaction as the
   replacement, outside the tables being restored.
6. Before reopening, compare staged and recovered tables/counts, verify account
   availability, active visits, capacity/presence, coverage, subscriptions,
   collections, shifts, settings and corrections. Run constraints before
   commit and verify again after commit while the gate is closed. Compare
   unaffected lot data in the two-lot acceptance fixture. Record the outcome
   durably, then reopen the lot. A signed-out administrator reauthenticates
   and checks `restoreStatus` or the original request ID. If physical presence
   changed since the snapshot, reconcile current presence as the administrator
   before taking ordinary parking commands.

### SQL changes required before implementation

The existing M3 schema's immutable-history triggers reject normal updates and
deletes. Add a migration for the maintenance queue, gate, commit marker and
scoped replacement routine. Permit deletion of the affected lot's immutable
rows only inside the fixed, schema-qualified restore routine, using a no-login
owner and restricted execute permission for the worker. Grant the web role
no execution or privilege to assume that owner's identity. Keep inserts and
constraints active, including the deferred relationship between visits and daily
coverage. Delete in reverse dependency order and insert in forward order.
Process self-referencing charges and credits as complete per-table sets.
Always include the selected `tenant_id` in every live-row statement. Bind the
routine to the one approved job and its verified staging batch. Run
`SET CONSTRAINTS ALL IMMEDIATE` before committing. Use no global trigger
toggle or installation-wide replacement for a browser restore.

Store a minimal record of committed business request IDs removed by the
rollback in the same replacement transaction, outside the restored data.
Requests for those IDs return HTTP 409 with `operation_removed_by_restore`
so an already collected payment is reconciled before a new command.
Preserve the retained IDs across subsequent restores, and check live committed
results before the retained removal record if a later restore reinstates one.
Wire this behavior to `operationResult` and command replay. The journal and
queue use historical actor identifiers independent of live account rows.

### Interruption and host replacement

If validation fails or the transaction rolls back, keep the original lot and
record the failure. Resume ordinary operations only after confirming the original
lot is usable. If power fails during replacement, on restart compare the journal
with the transaction's commit marker before retrying or reopening. No marker
means the replacement did not commit. With the matching marker, resume
post-commit verification without applying the replacement again. A failed
post-commit check or inconsistent journal/marker keeps the lot paused for local
maintenance. Use the verified safety copy through the same scoped procedure if
the new state cannot be verified. Preserve failure history and request IDs.

If the host disk is lost, Brandon rebuilds Windows services, roles, ACLs and
schema from the recorded compatible deployment and provisions the recorded lot
UUID. Retrieve the separately stored snapshot key and the last usable USB copy.
Run the same validation and scoped restore with the public listener closed and
an explicit lot administrator confirmation recorded locally. In a cold rebuild
the current credential state is unavailable. Restore account IDs and roles,
issue new credentials through the established local administrator/operator
recovery procedure, and only then open access. Keep staff on paper until the
database is verified and presence is reconciled. Local copies on a failed disk
are inaccessible, and lost USB keys make those packages unusable. Changes after
the selected copy may be lost, including records of request IDs created after
that copy if the original disk is gone. Reconcile those receipts with the
administrator before accepting retries. There is no fixed restoration-time
commitment.

## 4. Windows release evidence to collect

| Case | Required evidence |
| --- | --- |
| Clean installation, ACLs and reachability | Build/install the pinned Windows artifacts and native Argon2. Verify service accounts and ACL denials, boot with no user signed in, check the LAN address after reboot, verify Chrome/Edge trust and sign-in, and check port 5432 is blocked off-host. Disconnect Internet and exercise normal workflows. |
| Startup and midnight (AC-17) | From Windows with all browsers closed, capture a midnight snapshot. Stop the worker over multiple boundaries and verify one real-time catch-up on startup. Test reboot, clock handling, 30-copy rotation and a failed replacement with all older copies retained. |
| USB copy and real restore (AC-14, QUAL-06) | Try missing, full and unplugged media. Verify separate failure status and source preservation. Copy to approved media and restore from it after removing the local source in the test environment. Check sign-in, settings, visits, coverage, payments, shift and correction history against the fixture. |
| Scoped maintenance (TA-04) | Seed A and B. Attempt cross-lot export and restore, include a staged ID collision, and verify B is unchanged by a successful A restore. Check operator denial, rotated/restored credentials, session revocation and preservation of host journal history. |
| Interrupted replacement and request recovery | Interrupt before commit and after commit but before the journal reports success. Verify closed gates on restart, original or recovered state as appropriate, and duplicate recognition, including payments removed by the restore. |
| Host-loss drill and maintenance | Reinstall on a fresh test machine from the handover record and recover using USB and separately stored keys. Test a normal release update, an interrupted migration, and TLS renewal in both browsers. Record actual recovery time and discrepancies. |

Capture release/schema versions, operator role, expected and actual results,
redacted logs and timestamps. Use synthetic data. The walkthrough leaves
Windows execution and a real restore to the release checks above.
