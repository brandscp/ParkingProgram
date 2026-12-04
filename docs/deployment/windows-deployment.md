# Windows 11 deployment

<!-- M6 installation and maintenance walkthrough. Execute on a Windows test host before release. -->

This is the D-05 deployment design for the Diriamba installation. The application
and maintenance worker entry points, grants and release bundle are implementation
deliverables. Commands below use PowerShell on Windows unless indicated. Replace
example LAN values with the site's actual settings. Schedule client installation
after the course delivery. Confirm an available local maintenance contact
before go-live. Routine operation is designed for a site without recurring paid
support.

## 1. Record the site settings

Brandon can configure the parking router and needs local Windows administrator
access on the host during installation and maintenance. Arrange client
administrator access with the owner or IT to install trust on each client. Record the
following in a local handover sheet without including credentials:

- Host name, Windows edition and CPU architecture, trusted Wi-Fi/adapter, IPv4
  address, prefix, gateway, DHCP pool, and owner of the router and client devices.
- One canonical origin used by host and clients, normally
  `https://parqueo.home.arpa` on TCP 443 if the LAN resolver serves that record.
  Confirm the network's actual DNS zone before choosing the name.
- Release, PostgreSQL and WinSW versions and hashes, migration level, lot UUID,
  root certificate fingerprint and expiry dates, approved USB identity, and
  location of separately secured recovery material.

Run `Get-NetIPConfiguration`, `Get-NetConnectionProfile`, and
`Get-NetAdapter` on the host. Brandon reserves an address on the router and adds
a local DNS record if the router supports it. Confirm that Wi-Fi uses the same
adapter MAC after reconnecting.
If DNS is unavailable, use the reserved IPv4 address as the canonical URL and
issue an IP SAN. If a reservation is unavailable, configure a static address
through **Settings → Network & internet → IP assignment** only after the
network owner confirms a conflict-free address outside the DHCP pool with the
correct gateway and resolver. Without either a reservation or a confirmed static
allocation, keep this a test installation until reliable addressing is arranged.
Use the regular parking LAN with peer access. Check guest network isolation and
port conflicts before enrolling clients. Record the URL on each workstation.

## 2. Install services and establish privileges

Prepare the reviewed release on a connected build machine. Use the agreed
[Node/PostgreSQL baseline](../architecture/architecture.md#data-transactions-and-remaining-work),
supported patches, the committed npm lockfile, and `npm ci --omit=dev` for the
runtime tree. Build or install native Argon2 for the target Windows architecture
and smoke-test it there. Carry the matching binaries, static assets, release
hashes and migrations to the host so production install and ordinary operation
can proceed offline. Select a stable WinSW binary for the host architecture and
record its version, provenance and review before packaging.
[WinSW release artifacts](https://github.com/winsw/winsw/releases)

Register the bundled PostgreSQL 17 service using `pg_ctl register -N ParkingDb
-D <PGDATA> -S auto -U "NT SERVICE\ParkingDb"` for a fresh cluster, or use the
installer's equivalent Windows service registration. Initialize the fresh data
directory with UTF-8 and SCRAM credentials (use `initdb --auth=scram-sha-256
--pwprompt`); keep the bootstrap credential with Brandon. Restrict
`listen_addresses` to `127.0.0.1` and configure `pg_hba.conf` with explicit
`127.0.0.1/32` SCRAM rules for the application database and named roles. Remove
broad allow rules and configure `password_encryption = 'scram-sha-256'`. Apply
the [numbered migrations](../architecture/database.md#migration-tooling-decision-and-verification)
with `psql -X -v ON_ERROR_STOP=1`. Check `$LASTEXITCODE` after each script and
record the applied version in the release record. Stop on failure. Provision the
fixed lot and three individual accounts through the local setup procedure.
[PostgreSQL service registration](https://www.postgresql.org/docs/17/app-pg-ctl.html)

| Identity | Access |
| --- | --- |
| `NT SERVICE\ParkingDb` | Own PostgreSQL data and log directories. No application key or removable-media access. |
| `NT SERVICE\ParkingApp` | Read immutable application files, app DB credential and leaf TLS material. Write only app logs. App DB role has ordinary application rights and bounded maintenance job submission/status access. |
| `NT SERVICE\ParkingMaintenance` | Read immutable worker files and its own DB/encryption credentials. Write snapshot, staging, journal and worker log directories and the designated USB directory. Worker DB role has the scoped recovery entry point; a no-login role owns its fixed restore routine. |
| Brandon during local maintenance | Install, provision, apply schema and grants, rotate credentials and certificates, rebuild host, reset lot administrator credentials and diagnose failures. Keep the migration credential offline between maintenance windows. |
| Lot administrator and operators | Browser access only. A lot administrator can export or confirm restore for their lot and reset its operator passwords. Operators cannot enter recovery. |

Keep release files and wrappers in an administrator-writable installation tree,
for example `C:\Program Files\ParkingProgram\releases\<release>`. Keep mutable
state in segregated directories under `C:\ProgramData\ParkingProgram`. Create
fresh secured directories before writing data. For example, apply and inspect
the ACL of the maintenance secrets directory after registering the service:

```powershell
$path = 'C:\ProgramData\ParkingProgram\maintenance-secrets'
icacls.exe $path /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' 'NT SERVICE\ParkingMaintenance:(OI)(CI)RX'
icacls.exe $path
```

Apply the same ownership and inheritance checks to child files. Use Modify
only on the service's own mutable directories and provisioned USB directory.
Keep credentials in service-specific ACL-protected files outside the release,
repository, wrapper XML, command line and logs. Keep the app TLS passphrase with
its private material. Restrict database data and PostgreSQL logs to the database
service and trusted host administration. Reproduce SQL roles and grants with
reviewed versioned setup instructions. Use separately generated DB secrets on a
rebuilt host. Keep PostgreSQL configured for durable commits.
[Microsoft service accounts](https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/understand-service-accounts)

Install one WinSW wrapper and matching XML per Node entry point. Set a unique
service ID, absolute Node/entry-point/config paths, automatic startup and a
dependency on `ParkingDb`. Use bundled-mode `ParkingApp.exe install` and
`ParkingMaintenance.exe install` from the containing directory. Before starting,
set their Windows logon principals to the corresponding `NT SERVICE\<id>`
virtual accounts through Services or `sc.exe config`; verify each with
`sc.exe qc <id>`. Configure SCM recovery to restart after failures with delays
such as 10, 30 and 60 seconds. Use `sc.exe qfailure <id>` to inspect recovery.
Database readiness requires an authenticated connection and the expected
migration level. Workers wait and retry during startup; the web app reports
unavailable while readiness or the lot's maintenance state is unknown.
Run `Start-Service ParkingDb,ParkingMaintenance,ParkingApp` after the database,
grants, certificates and ACLs are ready.
[WinSW installation and configuration](https://winsw.github.io/v2/doc/installation/)
[Windows service configuration](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/sc-config)

## 3. Issue HTTPS trust and open the LAN listener

Use OpenSSL 3 on an offline signing workstation to create an installation CA.
Keep its passphrase-protected private key offline with a secured recovery copy.
Generate the server key and CSR in protected storage. Transport the CSR to the
signing workstation and return the signed leaf. The following example uses
RSA-3072 with a five-year root and an annual leaf. Use one line per command.

```text
openssl req -x509 -newkey rsa:3072 -sha256 -days 1825 -keyout parking-ca.key -out parking-ca.pem -subj "/CN=Parking Diriamba CA" -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" -addext "subjectKeyIdentifier=hash"
openssl req -new -newkey rsa:3072 -sha256 -keyout parking-host.key -out parking-host.csr -subj "/CN=parqueo.home.arpa"
openssl x509 -req -in parking-host.csr -CA parking-ca.pem -CAkey parking-ca.key -CAcreateserial -out parking-host.crt -days 365 -sha256 -extfile parking-host.ext
openssl verify -purpose sslserver -verify_hostname parqueo.home.arpa -CAfile parking-ca.pem parking-host.crt
openssl pkcs12 -export -inkey parking-host.key -in parking-host.crt -out parking-host.pfx
openssl x509 -in parking-ca.pem -outform DER -out parking-ca.cer
```

Use this `parking-host.ext` with the real DNS name. For an IP origin replace the
last line with `subjectAltName=IP:<address>` and verify using `-verify_ip <address>`.
Set the CSR subject to the same canonical host.

```ini
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
subjectAltName=DNS:parqueo.home.arpa
```

OpenSSL prompts for the key and PFX passphrases. Deploy the leaf PFX and its
passphrase through the app-only secrets directory. Use Node `https.createServer`
with `pfx`, `passphrase` and TLS 1.2 minimum. Bind to the selected host IPv4
on 443. Configure that same HTTPS origin for host-header validation, redirects,
Origin/CSRF checks and host-only secure cookies. Browsers on the host use the
same URL as other workstations.
[OpenSSL certificate signing](https://docs.openssl.org/3.5/man1/openssl-x509/)
[Node HTTPS server](https://r2.nodejs.org/docs/latest-v24.x/api/https.html#httpscreateserveroptions-requestlistener)

On the host and each supported Windows client, compare the public CA file's
SHA-256 digest with the copy recorded out of band. From an elevated terminal:

```powershell
Get-FileHash .\parking-ca.cer -Algorithm SHA256
certutil.exe -addstore Root .\parking-ca.cer
```

Restart Chrome and Edge and check the expected chain, SAN, validity and secure
sign-in. Windows client administrators install just the public CA certificate.
Treat name, clock or trust errors as setup failures and use the paper procedure
while correcting them. For renewal, schedule a maintenance check 30 days before
leaf expiry. Use a new CSR and a leaf that expires before its issuer. Swap the
PFX and passphrase together, restart the app and verify in both browsers. If the
root changes, enroll the new root before cutover and remove the old root by its
recorded thumbprint after the transition. If a private key is compromised, replace it
and remove affected trust promptly.
[Windows root store](https://learn.microsoft.com/en-us/troubleshoot/windows-server/certificates-and-public-key-infrastructure-pki/valid-root-ca-certificates-untrusted)
[Chrome certificate verification](https://blog.chromium.org/2022/09/announcing-launch-of-chrome-root-program.html)
[Edge certificate verification](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-security-cert-verification)

Use a Private firewall profile for the trusted site network, with inbound
default blocking and no wider existing rules for Node or PostgreSQL. Example:

```powershell
New-NetFirewallRule -Name ParkingProgramHttps -DisplayName 'ParkingProgram HTTPS' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 443 -LocalAddress '192.168.50.10' -RemoteAddress '192.168.50.0/24' -Profile Private
Get-NetTCPConnection -State Listen -LocalPort 443,5432
```

On the host, confirm PostgreSQL listens only on loopback. From a client use
`Resolve-DnsName parqueo.home.arpa` for DNS deployments, then
`Test-NetConnection <host> -Port 443` and the same command with port 5432.
Verify 443 succeeds from the parking subnet, 5432 is unreachable from the LAN,
and 443 is denied from an outside subnet if it can route to the host. Keep router
port forwards disabled. Disconnect WAN while retaining the LAN and test sign-in,
local assets and normal work from each supported browser.
[Windows Firewall rule reference](https://learn.microsoft.com/powershell/module/netsecurity/new-netfirewallrule)

## 4. Restart, outage and update procedures

- Keep the host awake on AC during operating and backup hours. Verify the clock,
  power recovery and Wi-Fi reconnect on boot without a signed-in user. Confirm
  router power separately. If hardware cannot auto-start after loss of power,
  record who turns it back on. Monitor services with `Get-Service
  ParkingDb,ParkingMaintenance,ParkingApp` and Event Viewer. Check boot-time
  volume, DB, clock and certificate failures before reopening.
- During an outage use the external paper ledger. Once the host and services
  recover, check backup and maintenance state. The lot administrator reconciles
  current presence and area per PARK-09/10 before returning to ordinary work
  after paper operation. Historical outage billing remains in the ledger.
- Brandon installs signed or hash-verified releases during a maintenance
  window. Review migrations and advisories, validate a restore on a test host,
  and create a verified pre-change recovery copy. Pause work and drain in-flight
  writes before stopping app and worker. Install to a new versioned release
  directory, apply migrations in order, switch the configured entry points and
  start services. Verify schema, permissions, browser trust and a test workflow
  before reopening. Roll back binaries only if compatible with the changed
  schema. For a failed or irreversible migration, keep maintenance active and
  use a rehearsed forward fix or the compatible recovery procedure.

See [backup, restore and Windows release checks](windows-recovery.md).
