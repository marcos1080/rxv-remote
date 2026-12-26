# Deploying on beth

beth runs [Arcane](https://getarcane.app), which does the continuous-deployment
work: it polls the registry, notices when `rxv-remote:latest` points at a new
digest, and recreates the container. No updater sidecar is needed.

## One-time setup

**1. Give Arcane the registry credential.** This lives under **Images →
Registries**, not under Settings. Add:

| Field | Value |
|---|---|
| Registry host | `docker-registry.beth.lan` (bare hostname, no scheme) |
| Username / password | the same credential as `docker login` |
| Repository names | `rxv-remote` — optional, only needed to use Arcane as a push target |

Arcane matches a stored credential to an image by hostname, so the host here
has to match the `image:` reference exactly. Without the credential Arcane
cannot query the registry and update checks silently find nothing.

**2. Turn the jobs on.** *Settings → Automations → Updates*:

| Setting | Value |
|---|---|
| Image Update Watcher | on, schedule `@every 15m` (hourly is the default) |
| Auto Update | on |

The watcher only records what has an update; **Auto Update** is the job that
actually recreates containers. The watcher must be on for Auto Update to work.

These can also be set on Arcane's own container instead of in the UI, which is
handy if the UI layout has moved or you would rather keep it in code:

```yaml
environment:
  ARCANE_POLLING_ENABLED: "true"
  ARCANE_POLLING_INTERVAL: "@every 15m"   # cron expression
  ARCANE_AUTO_UPDATE: "true"
  ARCANE_AUTO_UPDATE_INTERVAL: "@every 15m"
  ARCANE_AUTO_UPDATE_DELAY: "0"           # hours
```

**If update checks fail with a certificate error:** Arcane queries the registry
from inside its own container, which has its own trust store — beth's Docker
daemon trusting the self-signed cert does not help it. There is no
"skip verify" variable for container registries (only for OIDC and LDAP), so
mount the CA into Arcane and point Go's TLS stack at it:

```yaml
volumes:
  - /path/to/registry-ca.crt:/etc/ssl/certs/registry-ca.crt:ro
environment:
  SSL_CERT_FILE: /etc/ssl/certs/registry-ca.crt
```

**3. Create the project in Arcane.** It has to be a project Arcane knows about,
not just a container running on the host — Arcane only sees Compose files in its
**Projects Directory** (default `/app/data/projects` inside its container, bind
mounted from the host; set by `ARCANE_PROJECTS_DIRECTORY`, or *Settings →
Storage & Limits*). A stack brought up by hand in, say, `/opt/rxv-remote` will
show its container but will not be a project Arcane can redeploy.

Easiest route — *Projects → Create Project*:

- Name: `rxv-remote`
- Paste the contents of `deploy/docker-compose.yml`
- Add a `.env` file with at least `BROADLINK_HOST` (see `deploy/.env.example`)
- Create, then Deploy

Equivalently, drop `docker-compose.yml` and `.env` into
`<projects-dir>/rxv-remote/` on the host and Arcane will discover it — it scans
that directory, so projects created outside Arcane show up too.

Check it: `curl http://beth:8000/api/health` should report
`{"ok":true,"dry_run":false,"version":"0.1.0"}`. A `dry_run` of `true` means
`BROADLINK_HOST` did not reach the container — the app logs IR instead of
sending it.

**4. Add a deploy webhook** so a push deploys immediately instead of waiting for
the next poll. *System → Webhooks → new webhook*:

- Agent: the local one (beth)
- Target: **project redeploy**, project `rxv-remote`

The token is shown **once** at creation — Arcane only stores a hash. Put the
full trigger URL in the publish environment on your workstation, not in this
repo:

```powershell
# persist for your user
[Environment]::SetEnvironmentVariable(
    'RXV_DEPLOY_WEBHOOK',
    'https://arcane.beth.lan/api/webhooks/trigger/<token>',
    'User')
```

`scripts/publish.ps1` picks that up automatically and POSTs to it after a
successful push. Arcane answers `202 Accepted` immediately and deploys in the
background; the outcome is in its **Event Log**, not the HTTP response. `403`
means the webhook is disabled, `404` an unknown or rotated token.

## What a release then looks like

```powershell
# on the workstation
pwsh -File scripts/publish.ps1 -Version 0.2.0
```

That tests, builds, smoke tests and pushes `:0.2.0` and `:latest`, then POSTs
the deploy webhook. beth is running the new image seconds later. Nothing to do
on the server.

Two independent paths get a release onto beth, which is deliberate:

| Path | When it fires | Needs |
|---|---|---|
| Deploy webhook | immediately on publish | `RXV_DEPLOY_WEBHOOK` set |
| Image Update Watcher + Auto Update | next poll (15m) | the registry credential |

The webhook is the fast path; polling is the safety net for a publish from a
machine without the token, or one where the POST failed. `publish.ps1 -NoDeploy`
skips the webhook and leaves it to the poll.

Because the stack tracks `:latest` by digest, Arcane does not need to rewrite
the compose file — digest updates work regardless of how the tag is written.
(A webhook redeploy of a project with one service recreates that service; the
old behaviour of restarting untouched services was fixed in November 2026.)

## Reverse proxy

`yamaha-receiver.beth.lan` resolves to beth via pi-hole. beth already runs
distro nginx (the same one serving the registry), so the vhost goes in the
usual place:

```bash
sudo cp deploy/nginx/yamaha-receiver.beth.lan.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/yamaha-receiver.beth.lan.conf \
           /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Then `http://yamaha-receiver.beth.lan` serves the UI, with no port.

Two things the config does deliberately:

- **`/api/learn` gets its own location** with a 90s read timeout. It holds the
  request open while you press a button on the real remote (the API allows up
  to 60s), so under the 30s timeout the rest of the app uses, nginx would
  return 504 in the middle of a capture.
- **Everything else fails fast** (5s connect, 30s read). An IR send is a
  sub-second UDP round trip; a hung button should surface as an error, not a
  spinner.

Once the proxy works, set `BIND=127.0.0.1` in the project's `.env` and
redeploy. The app is then reachable only through nginx rather than on
`beth:8000` as well — the proxy talks to it over loopback either way.

### TLS

The vhost is HTTP only. If you want `https://yamaha-receiver.beth.lan`, issue a
cert from the same internal CA that signs the registry and add:

```nginx
listen 443 ssl;
http2 on;
ssl_certificate     /etc/ssl/certs/yamaha-receiver.beth.lan.crt;
ssl_certificate_key /etc/ssl/private/yamaha-receiver.beth.lan.key;
```

Worth it mainly so browsers stop treating the page as insecure; it adds nothing
against anyone already on the LAN, who can reach the API directly regardless.

## Rolling back

Versioned tags stay in the registry, so pin beth to the previous one: open the
project in Arcane, edit its `.env` to `TAG=0.1.0`, and redeploy. (Or edit
`<projects-dir>/rxv-remote/.env` on the host and redeploy from the UI.)

While `TAG` names an explicit version, Arcane will only ever update that
container if *that* tag is re-pushed, so a pinned host stays put — including
when the deploy webhook fires, since a redeploy just re-reads the same pinned
reference. Set `TAG` back to `latest` to rejoin the update stream.

To stop auto-updates without pinning, set
`com.getarcaneapp.arcane.updater: "false"` in the project's compose file and
redeploy.

## Useful labels

Arcane reads these off the container; all are optional.

| Label | Effect |
|---|---|
| `com.getarcaneapp.arcane.updater` | `false` disables auto-install (checks continue) |
| `com.getarcaneapp.arcane.update-check` | `false` disables checking entirely |
| `com.getarcaneapp.arcane.updater.delay` | Hours to wait after a new digest appears (0–8760) |

## Worth knowing

Tracking `:latest` means anything you publish goes live on beth without further
review. The publish script runs both test suites and smoke tests the built
image before it pushes, so a broken image should not reach the registry in the
first place — but that is the only gate. If you would rather approve each one,
leave **Image Update Watcher** on and **Auto Update** off: Arcane will show an
"Update available" badge on the container and you click to apply it.
