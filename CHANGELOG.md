# Changelog

## 0.2.0

- Settings are stored through Paseo (`Settings > Plugins > Paseo Hub`); environment variables remain a fallback.
- Added a no-op guard provider and capability detection. Unavailable panels are hidden instead of showing empty error pages.
- Moved zzguard SQL and CLI details behind `GuardProvider`; the Hub layer no longer contains the zzguard schema.
- Local node config moved from `/etc/paseo-hub/nodes.json` to `~/.config/paseo-hub/nodes.json`, overridable in settings.
- Removed hardcoded system binaries; executables are discovered on `PATH` or overridden by settings.
- System monitor is portable: `node:os`, POSIX `df -kP`, and `ps -Ao` work on Linux and macOS. Linux-only PSI is optional.
- Remote system probe falls back from `python3` to `python` and reports a clear error when neither exists.
- AI news is disabled until a base URL is configured; no third-party endpoint is called by default.
- Demo mode serves sample data for every panel.
- English is the default UI language, with Chinese available in settings.
- Added provider/config/node tests, a plugin README, an overview page, CI, and open-source contribution docs.

## 0.1.0

- Initial public snapshot: Paseo dashboard, schedule controls, AI news, host guard panels for zzguard, and token/agent views.
