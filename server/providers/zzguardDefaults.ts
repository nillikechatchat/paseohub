// Default paths for the built-in zzguard provider. Keeping them in the
// providers directory prevents the Hub configuration layer from owning
// zzguard-specific layout.

import type { GuardPaths } from "../../shared/settings";

export const ZZGUARD_LOCAL_DEFAULTS: GuardPaths = {
  unit: "zzguard.service",
  ipset: "zzguard_blacklist",
};

export const ZZGUARD_REMOTE_DEFAULTS: GuardPaths = {
  db: "/var/lib/zzguard/zzguard.db",
  unit: "zzguard.service",
  control: "/usr/local/bin/zzctl",
  config: "/etc/zzguard/zzguard.yaml",
  ipset: "zzguard_blacklist",
  sqlite: "sqlite3",
  systemctl: "systemctl",
  ipsetBin: "ipset",
};
