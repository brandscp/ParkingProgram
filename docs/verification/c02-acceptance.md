# C02 specification and acceptance matrix

C02 lets an active administrator or operator sign in over HTTPS and work within one parking lot. HTML and REST share the operations in [OpenAPI](../openapi.json). The server resolves the opaque cookie digest to an account, role and lot on each protected request. Session expiry is 30 minutes idle or 16 hours absolute.

Administrators may list and reset active operators in their own lot after confirming identity in person. Reset revokes the operator’s sessions and returns a temporary password once. A restricted session permits session lookup, own-password change and logout. Password change revokes every session for that account. These actions preserve open shifts.

Both interfaces require a trusted origin for mutations and a session-bound CSRF token for authenticated mutations. Over a rolling 15 minutes, the single application process permits five failed sign-ins per normalized login and client address, 30 per address across logins, and five failed current-password checks per account. Further attempts receive 429 until failures age out. Counters reset on process restart.

## Test setup

Use a disposable application database containing Lot A and Lot B. Give each lot
an active administrator and an active operator with distinct synthetic logins
and working Argon2id hashes. Keep these rows available across HTTP requests and
discard the database after the test. The existing
[M3 fixture](../../db/tests/m3.sql) uses placeholder hashes and rolls back within
one SQL connection.

Use the operator list for the scoped read and the administrator’s password reset
for the scoped write. Follow the [HTTP contract](../openapi.json) for request
fields and error bodies. Send valid origin, CSRF and operation fields when
testing authorization so an unrelated validation error cannot mask a failure.

| Case               | Action                                                                                                                                                                          | Expected response and state                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in            | Use the login form and JSON endpoint in separate sessions. Also try an unknown login, an inactive account and a wrong password.                                                 | Both successful paths establish the correct account, role and lot with a fresh host-only Secure, HttpOnly, SameSite=Strict cookie. Credential failures have the same external result within each interface. |
| Scoped read        | Each administrator calls GET /api/operators. Then an operator calls it directly.                                                                                                | Each administrator sees their own operator only. The operator receives 403. An unauthenticated request receives 401.                                                                                        |
| Foreign write      | With a live Lot B operator session, have the Lot A administrator request a reset for that operator, then for an absent ID.                                                      | Both requests return the same 404 error. The B operator’s existing session and original password still work.                                                                                                |
| Wrong role         | Have the Lot A operator call the reset endpoint for their own ID.                                                                                                               | 403. The credential and existing session still work.                                                                                                                                                        |
| Authorized write   | Have the Lot A administrator reset the Lot A operator after in-person confirmation. Repeat with the same request ID.                                                            | First response delivers a temporary credential once. Previous operator sessions are revoked. Replay returns delivery status only. Lot B remains usable.                                                     |
| Restricted session | Sign in with the temporary credential. Try a protected business operation directly, then change the password. Exercise the form and API password-change paths in separate runs. | Only session lookup, password change and logout are allowed. Successful change revokes all sessions for that account. The new password works and the temporary one fails.                                   |
| Request validation | Submit login from an untrusted origin. Submit an authenticated change with missing or invalid CSRF proof. Submit invalid password-change input.                                 | The form and API reject the corresponding requests. The account credential and session state remain intact.                                                                                                 |
| Session lifecycle  | Log out through each interface. Separately exercise 30-minute idle and 16-hour absolute expiry, with an open shift seeded for the operator.                                     | Reuse of each revoked or expired session returns 401 on protected API access. Signing back in preserves the same open shift.                                                                                |

## Local verification

Fresh PostgreSQL 17 setup and upgrade from 003 both passed migration 004 and the M3 checks. The [HTTPS integration test](../../test/integration/c02.test.js) covers the matrix using an isolated schema. Chromium on Linux also completed the trusted HTTPS form workflow from administrator sign-in through operator reset, mandatory password change and logout. Windows and physical LAN workstation testing remain pending.
