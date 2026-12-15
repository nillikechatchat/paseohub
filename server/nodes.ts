// Node registry and command helpers.
//
// Local nodes use the resolved guard paths. Extra nodes come from settings or
// an optional JSON file and are reached over SSH, so the Hub needs no agent or
// extra port on the remote machine.

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import * as os from "node:os";
import { isIP } from "node:net";
import { promisify } from "node:util";

import type { ResolvedConfig, ResolvedNode } from "./config";
import type { NodeInfo } from "../shared/rpc";

const execFileAsync = promisify(execFile);

export interface RunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  /** Numeric exit code, or a libuv code such as ENOENT. */
  code?: number | string;
}

export async function run(cmd: string, args: string[], timeoutMs = 8000): Promise<RunResult> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout ?? "", stderr: stderr ?? "" };
  } catch (error: any) {
    return {
      ok: false,
      stdout: error?.stdout ?? "",
      stderr: error?.stderr ?? String(error?.message ?? error),
      code: error?.code,
    };
  }
}

const SSH_OPTS = [
  "-o", "BatchMode=yes",
  "-o", "ConnectTimeout=5",
  "-o", "StrictHostKeyChecking=yes",
  "-o", "LogLevel=ERROR",
  // Reuse one connection: a status refresh runs several commands at once.
  "-o", "ControlMaster=auto",
  "-o", `ControlPath=${process.env.PASEO_HOME ?? os.homedir()}/paseo-hub-ssh-%C`,
  "-o", "ControlPersist=60",
];

function shellQuote(value: string): string {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

export async function runOn(
  node: ResolvedNode,
  cmd: string,
  args: string[],
  timeoutMs = 8000,
): Promise<RunResult> {
  if (node.transport === "local") return run(cmd, args, timeoutMs);
  const remote = [cmd, ...args].map(shellQuote).join(" ");
  return run("ssh", [...SSH_OPTS, node.target!, remote], timeoutMs + 3000);
}

export async function readTextOn(node: ResolvedNode, filePath?: string): Promise<string> {
  if (!filePath) return "";
  if (node.transport === "local") {
    return fs.readFile(filePath, "utf-8").catch(() => "");
  }
  const result = await runOn(node, "cat", [filePath]);
  return result.ok ? result.stdout : "";
}

/** Read-only SQLite query. The sqlite3 CLI has no parameter binding. */
export async function dbAll<T = any>(
  node: ResolvedNode,
  sql: string,
  params: (string | number)[] = [],
): Promise<T[]> {
  if (!node.guard.db) return [];
  const args = ["-json", "-readonly", node.guard.db];
  let index = 0;
  const finalSql = sql.replace(/\?/g, () => {
    const value = params[index++];
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    return `'${String(value).replace(/'/g, "''")}'`;
  });
  args.push(finalSql);
  const result = await runOn(node, node.guard.sqlite ?? "sqlite3", args);
  if (!result.ok || !result.stdout.trim()) return [];
  try {
    return JSON.parse(result.stdout) as T[];
  } catch {
    return [];
  }
}

export function isValidIp(ip: string): boolean {
  // node:net isIP returns 0/4/6 and rejects values such as 999.999.999.999.
  return isIP(ip) !== 0;
}

export function nodeInfo(node: ResolvedNode): NodeInfo {
  return {
    id: node.id,
    name: node.name,
    kind: node.transport,
    hostname: node.hostname,
    provider: node.provider,
  };
}

function normalizeFileNode(raw: any): ResolvedNode | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!/^[a-z0-9_-]{1,32}$/.test(id) || id === "local") return null;
  const transport = raw.transport === "ssh" ? "ssh" : "local";
  if (transport === "ssh") {
    if (typeof raw.target !== "string" || !/^[A-Za-z0-9_.:@-]+$/.test(raw.target)) return null;
  }
  const provider = raw.provider === "zzguard" ? "zzguard" : "none";
  return {
    id,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : id,
    transport,
    target: transport === "ssh" ? raw.target : undefined,
    hostname: typeof raw.hostname === "string" ? raw.hostname : undefined,
    provider,
    guard: raw.guard && typeof raw.guard === "object" ? { ...raw.guard } : {},
  };
}

/**
 * Merge, in order: environment/settings local node, settings remote nodes,
 * JSON file nodes. Settings win over the file for the same id.
 */
export async function loadNodes(config: ResolvedConfig): Promise<ResolvedNode[]> {
  const nodes: ResolvedNode[] = [{ ...config.local }];
  for (const node of config.nodes) {
    if (!nodes.some((existing) => existing.id === node.id)) nodes.push(node);
  }

  let raw: any = null;
  try {
    raw = JSON.parse(await fs.readFile(config.nodesFile, "utf-8"));
  } catch {
    return nodes;
  }

  const items: any[] = Array.isArray(raw?.nodes) ? raw.nodes : Array.isArray(raw) ? raw : [];
  for (const item of items) {
    if (item && item.id === "local") {
      const local = nodes[0];
      if (typeof item.name === "string" && item.name.trim()) local.name = item.name.trim();
      if (typeof item.hostname === "string") local.hostname = item.hostname;
      if (item.guard && typeof item.guard === "object") {
        local.guard = { ...local.guard, ...item.guard };
      }
      continue;
    }
    const node = normalizeFileNode(item);
    if (node && !nodes.some((existing) => existing.id === node.id)) nodes.push(node);
  }
  return nodes;
}

export async function resolveNode(
  config: ResolvedConfig,
  id?: string,
): Promise<ResolvedNode> {
  const nodes = await loadNodes(config);
  const node = nodes.find((item) => item.id === (id || "local"));
  if (!node) throw new Error(`Unknown node: ${id ?? ""}`);
  return node;
}

export async function reachable(node: ResolvedNode): Promise<boolean> {
  const result = await runOn(node, "true", [], 6000);
  return result.ok;
}
