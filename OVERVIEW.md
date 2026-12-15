Paseo Hub is a dashboard plugin for Paseo. It puts workspaces, agents, schedules, token activity, optional AI news, and optional host-guard panels in one surface.

The dashboard reads workspace and agent state through the Paseo SDK. Schedule actions call the Paseo CLI. System metrics use POSIX tools and work on Linux and macOS. Host-guard panels are optional: the plugin ships a zzguard provider and a no-op provider, and additional providers can implement the same interface. A node registry can add SSH hosts without installing an agent on them.

Setup happens in Settings > Plugins > Paseo Hub. The settings document stores the UI language, an optional demo mode, an optional news API base URL, an optional nodes file path, and a JSON array of nodes. The news panel stays hidden until a base URL is configured. Host-guard panels stay hidden until a node selects a guard provider. Demo mode serves sample data and does not touch any host tool.

Supported systems: Linux and macOS for the system monitor; Linux, macOS, and Windows for the dashboard. Guard panels depend on the provider and its tools. The minimum Paseo version is 0.9.2.

Capabilities and permissions: the plugin runs as trusted, unsandboxed code inside the Paseo daemon. It can read and change Paseo workspaces, agents, and schedules; run the local Paseo CLI; read the configured guard SQLite database; run configured guard and system commands locally or over SSH; and make HTTP requests to the configured news API. It stores no credentials. Provider credentials remain in Paseo, and guard credentials remain in the guard tool. Remote system metrics require python3 or python on the remote host.

Limits: the system monitor does not show PSI on kernels without pressure-stall information. Remote metrics require SSH access with host-key checking. The built-in guard integration targets zzguard; other backends need a provider implementation.
