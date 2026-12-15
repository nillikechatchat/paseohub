# Paseo Hub

Mission control for a Paseo host: workspaces, agents, schedules, token activity,
optional AI news, and optional host-guard panels.

Paseo Hub is a [Paseo](https://paseo.sh) plugin. It is a dashboard, not a
replacement for the Paseo sidebar. Use it when you want one surface for "what is
running, what needs attention, and what happened on this host".

## What works out of the box

- Workspaces, current tasks, team tasks, and archived tasks.
- Agent status, attention state, and runtime process overview.
- Schedules: list, inspect, pause, resume, run once, and delete through the
  `paseo schedule` CLI.
- Token and agent activity already tracked by Paseo.
- Host metrics on Linux and macOS: load, memory, swap, disk, top processes,
  zombie/D-state counts, and Linux PSI when the kernel exposes it.
- Demo mode: every panel shows sample data before you connect a real backend.

The host-guard panels are optional. They appear only when a guard provider is
configured.

## Install

From GitHub:

```bash
paseo plugin install github:nillikechatchat/paseohub --ref main
paseo plugin ls
paseo plugin logs paseo-hub
```

From a local checkout:

```bash
paseo plugin install /absolute/path/to/paseohub
paseo plugin reload paseo-hub
```

Minimum Paseo version: `0.9.2`. Development is tested against the current
installed CLI; run `paseo --version` before changing the minimum.

## Setup

Open **Settings > Plugins > Paseo Hub**. Settings are stored on the daemon host.

| Setting | What it does |
| --- | --- |
| Language | `en` (default) or `zh` for the Hub panels. |
| Demo mode | Serves sample data from every RPC. Use it to try the UI. |
| News API base URL | Optional. The news panel stays hidden until this is set. |
| News actor | Optional user-agent suffix for the news API. |
| Nodes file | Optional JSON file with extra SSH nodes. Defaults to `~/.config/paseo-hub/nodes.json`. |
| Nodes | JSON array of nodes and their guard provider. |

### Nodes and providers

A node looks like this:

```json
{
  "id": "edge",
  "name": "Edge",
  "transport": "ssh",
  "target": "root@edge.example.net",
  "provider": "zzguard",
  "guard": {
    "db": "/var/lib/zzguard/zzguard.db",
    "unit": "zzguard.service",
    "control": "/usr/local/bin/zzctl",
    "config": "/etc/zzguard/zzguard.yaml",
    "ipset": "zzguard_blacklist"
  }
}
```

`provider` is `none` (default) or `zzguard`. With `none`, the dashboard and
system monitor still work; the firewall and data-security panels are hidden.

For the `local` node, the same object can be used with `id: "local"`. For a
headless install, the older environment variables still work as a fallback:

| Variable | Purpose |
| --- | --- |
| `HOST_GUARD_DB` | zzguard SQLite database |
| `HOST_GUARD_UNIT` | systemd unit, default `zzguard.service` |
| `HOST_GUARD_IPSET` | ipset name, default `zzguard_blacklist` |
| `HOST_GUARD_CONTROL` | control executable, for example `/usr/local/bin/zzctl` |
| `HOST_GUARD_CONFIG` | guard config file passed to the control executable |
| `SQLITE_BIN`, `SYSTEMCTL_BIN`, `IPSET_BIN` | override binary discovery |
| `PASEO_HUB_DEMO=1` | enable demo mode |
| `PASEO_HUB_LANG=en` or `zh` | UI language |
| `PASEO_HUB_PROVIDER=none` or `zzguard` | local provider |
| `AIHOT_BASE_URL`, `AIHOT_ACTOR` | optional news API |

Environment variables are read by the daemon process. Prefer settings unless you
are automating an install.

## Platform support

| Platform | Dashboard | System monitor | Guard panels |
| --- | --- | --- | --- |
| Linux | Yes | Yes | Yes, with a provider |
| macOS | Yes | Yes (no PSI) | Only if the provider's tools exist |
| Windows | Yes | Hidden | Hidden |

Remote nodes are reached over SSH. The remote system probe needs `python3` (or
`python`) on the remote host. Guard commands need the provider's binaries.

## Data and permissions

- The plugin runs as trusted local code inside the Paseo daemon. It has the same
  file, process, and network access as the daemon.
- Workspace and agent data comes from the Paseo SDK, not from a separate copy.
- Schedule actions run the local `paseo` CLI.
- With `zzguard`, the plugin reads the configured SQLite database read-only and
  runs the configured control command for ban/unban actions.
- With SSH nodes, it runs `ssh`, `cat`, `sqlite3`, `systemctl`, `ipset`, `df`,
  `ps`, and the control command on the remote host.
- The news panel makes HTTP requests only to the base URL you configure. It is
  disabled by default.
- No credentials are stored by this plugin. Provider credentials belong to
  Paseo; guard credentials belong to the guard tool.

## Development

```bash
npm install
npm run typecheck
npm test
paseo plugin reload paseo-hub
paseo plugin logs paseo-hub
```

Tests cover config precedence, node merging and validation, and the zzguard
provider's parsing/validation. They do not require a live zzguard install.

## Adding a provider

Put a new implementation in `server/providers/` implementing `GuardProvider`
from `server/providers/types.ts`, then register it in
`server/providers/index.ts`. Keep SQL and CLI details inside the provider; the
rest of the Hub only sees the shared RPC types.

## License

MIT. See the repository [LICENSE](LICENSE).
