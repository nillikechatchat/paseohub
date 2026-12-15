// Resolves Hub settings into a runtime config.
//
// Precedence: Settings > environment > defaults. Environment variables remain
// supported for headless installs and for people upgrading from the 0.1 layout,
// but the normal setup path is Settings > Plugins > Paseo Hub.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import type {
  GuardPaths,
  GuardProviderId,
  HubSettings,
  Language,
} from "../shared/settings";
import {
  ZZGUARD_LOCAL_DEFAULTS,
  ZZGUARD_REMOTE_DEFAULTS,
} from "./providers/zzguardDefaults";

export interface ResolvedNode {
  id: string;
  name: string;
  transport: "local" | "ssh";
  target?: string;
  hostname?: string;
  provider: GuardProviderId;
  guard: GuardPaths;
}

export interface ResolvedConfig {
  language: Language;
  demoMode: boolean;
  news: { baseUrl: string; actor: string };
  nodesFile: string;
  local: ResolvedNode;
  nodes: ResolvedNode[];
}

const DEFAULT_LOCAL_NAME = "This host";

function envBool(name: string): boolean | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  return /^(1|true|yes|on)$/i.test(raw);
}

function envLanguage(): Language | undefined {
  const raw = process.env.PASEO_HUB_LANG;
  return raw === "en" || raw === "zh" ? raw : undefined;
}

function expandHome(value: string): string {
  if (value === "~") return os.homedir();
  if (value.startsWith("~/")) return path.join(os.homedir(), value.slice(2));
  return value;
}

/** Default per-user config directory. Never requires root. */
export function configDir(): string {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(base, "paseo-hub");
}

export function defaultNodesFile(): string {
  return path.join(configDir(), "nodes.json");
}

/** Locate an executable on PATH without shelling out. */
export function findOnPath(name: string): string | undefined {
  if (name.includes(path.sep)) return name;
  const entries = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  for (const dir of entries) {
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      /* keep looking */
    }
  }
  return undefined;
}

function resolveBin(name: string, override: string | undefined): string {
  if (override) return override;
  return findOnPath(name) ?? name;
}


function mergeGuard(...parts: (GuardPaths | undefined)[]): GuardPaths {
  const out: GuardPaths = {};
  for (const part of parts) {
    if (!part) continue;
    for (const [key, value] of Object.entries(part)) {
      if (value !== undefined && value !== "") {
        (out as Record<string, string>)[key] = value;
      }
    }
  }
  return out;
}

function localNode(settings: HubSettings): ResolvedNode {
  const entry = settings.nodes?.find((node) => node.id === "local");
  const envGuard: GuardPaths = {
    db: process.env.HOST_GUARD_DB,
    unit: process.env.HOST_GUARD_UNIT,
    control: process.env.HOST_GUARD_CONTROL,
    config: process.env.HOST_GUARD_CONFIG,
    ipset: process.env.HOST_GUARD_IPSET,
    sqlite: process.env.SQLITE_BIN,
    systemctl: process.env.SYSTEMCTL_BIN,
    ipsetBin: process.env.IPSET_BIN,
  };

  const envProvider: GuardProviderId | undefined =
    process.env.PASEO_HUB_PROVIDER === "zzguard" || process.env.PASEO_HUB_PROVIDER === "none"
      ? process.env.PASEO_HUB_PROVIDER
      : process.env.HOST_GUARD_DB && process.env.HOST_GUARD_UNIT && process.env.HOST_GUARD_IPSET
        ? "zzguard"
        : undefined;

  const provider = entry?.provider ?? envProvider ?? "none";
  const guard = mergeGuard(
    {
      ...ZZGUARD_LOCAL_DEFAULTS,
      sqlite: resolveBin("sqlite3", process.env.SQLITE_BIN),
      systemctl: resolveBin("systemctl", process.env.SYSTEMCTL_BIN),
      ipsetBin: resolveBin("ipset", process.env.IPSET_BIN),
    },
    envGuard,
    entry?.guard,
  );

  return {
    id: "local",
    name: entry?.name || process.env.PASEO_HUB_LOCAL_NAME || DEFAULT_LOCAL_NAME,
    transport: "local",
    hostname: entry?.hostname || os.hostname(),
    provider,
    guard,
  };
}

function remoteNode(raw: NonNullable<HubSettings["nodes"]>[number]): ResolvedNode | null {
  if (raw.id === "local") return null;
  const transport = raw.transport === "ssh" ? "ssh" : "local";
  if (transport === "ssh" && (!raw.target || !/^[A-Za-z0-9_.:@-]+$/.test(raw.target))) {
    return null;
  }
  const provider = raw.provider ?? "none";
  const guard =
    provider === "zzguard"
      ? mergeGuard(ZZGUARD_REMOTE_DEFAULTS, raw.guard)
      : mergeGuard(raw.guard);

  return {
    id: raw.id,
    name: raw.name || raw.id,
    transport,
    target: transport === "ssh" ? raw.target : undefined,
    hostname: raw.hostname,
    provider,
    guard,
  };
}

export function resolveConfig(settings: HubSettings): ResolvedConfig {
  const nodes: ResolvedNode[] = [];
  for (const raw of settings.nodes ?? []) {
    const node = remoteNode(raw);
    if (node) nodes.push(node);
  }

  return {
    language: settings.language ?? envLanguage() ?? "en",
    demoMode: settings.demoMode ?? envBool("PASEO_HUB_DEMO") ?? false,
    news: {
      baseUrl: (settings.newsBaseUrl ?? process.env.AIHOT_BASE_URL ?? "").replace(/\/+$/, ""),
      actor: settings.newsActor ?? process.env.AIHOT_ACTOR ?? "",
    },
    nodesFile: expandHome(
      settings.nodesFile ?? process.env.PASEO_HUB_NODES_FILE ?? defaultNodesFile(),
    ),
    local: localNode(settings),
    nodes,
  };
}

let cached: ResolvedConfig | null = null;

/** Called by the daemon entry on startup and whenever settings change. */
export function applySettings(settings: HubSettings | undefined): ResolvedConfig {
  try {
    cached = resolveConfig(settings ?? {});
  } catch (error) {
    console.error("[paseo-hub] invalid settings, falling back to environment:", error);
    cached = resolveConfig({});
  }
  return cached;
}

export function getConfig(): ResolvedConfig {
  return cached ?? applySettings(undefined);
}
