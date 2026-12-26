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

**3. Bring the stack up.**

```bash
mkdir -p /opt/rxv-remote && cd /opt/rxv-remote
# copy deploy/docker-compose.yml and deploy/.env.example here
cp .env.example .env     # set BROADLINK_HOST
docker compose up -d
```

Check it: `curl http://localhost:8000/api/health` should report
`{"ok":true,"dry_run":false,"version":"0.1.0"}`. A `dry_run` of `true` means
`BROADLINK_HOST` did not reach the container — the app logs IR instead of
sending it.

## What a release then looks like

```powershell
# on the workstation
pwsh -File scripts/publish.ps1 -Version 0.2.0
```

That tests, builds, smoke tests and pushes `:0.2.0` and `:latest`. Within the
watcher interval Arcane sees the new `latest` digest and recreates the
container. Nothing to do on beth.

Because the stack tracks `:latest` by digest, Arcane does not need to rewrite
the compose file — digest updates work regardless of how the tag is written.

## Rolling back

Versioned tags stay in the registry, so pin beth to the previous one:

```bash
cd /opt/rxv-remote
sed -i 's/^TAG=.*/TAG=0.1.0/' .env
docker compose up -d
```

While `TAG` names an explicit version, Arcane will only ever update that
container if *that* tag is re-pushed, so a pinned host stays put. Set `TAG` back
to `latest` to rejoin the update stream.

To stop auto-updates without pinning, set the label in
`deploy/docker-compose.yml` to `com.getarcaneapp.arcane.updater: "false"` and
re-run `docker compose up -d`.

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
