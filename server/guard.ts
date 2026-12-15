// Guard RPC surface. This file only resolves nodes and delegates to the
// configured provider; zzguard-specific SQL and CLI calls live in providers/.

import { getConfig } from "./config";
import {
  dbAll,
  isValidIp,
  loadNodes,
  nodeInfo,
  readTextOn,
  reachable,
  resolveNode,
  runOn,
} from "./nodes";
import { getProvider } from "./providers";
import type { GuardProviderContext } from "./providers";
import {
  demoBans,
  demoDataEvents,
  demoDataStats,
  demoEvents,
  demoGuardStatus,
  demoNodes,
  demoTopAttackers,
} from "./demo";

function contextFor(node: Awaited<ReturnType<typeof resolveNode>>): GuardProviderContext {
  return {
    node,
    dbAll: (sql, params) => dbAll(node, sql, params),
    run: (cmd, args, timeout) => runOn(node, cmd, args, timeout),
    readText: (filePath) => readTextOn(node, filePath),
  };
}

export async function listNodes() {
  const config = getConfig();
  if (config.demoMode) return demoNodes();
  return (await loadNodes(config)).map(nodeInfo);
}

export async function getNodesGuardStatus() {
  const config = getConfig();
  if (config.demoMode) {
    return {
      nodes: demoNodes().map((node) => ({
        node,
        status: demoGuardStatus(node.id),
      })),
    };
  }

  const nodes = await loadNodes(config);
  return {
    nodes: await Promise.all(
      nodes.map(async (node) => {
        const info = nodeInfo(node);
        const provider = getProvider(node.provider);
        if (provider.id === "none") {
          return { node: info, status: null, error: "No guard provider configured." };
        }
        if (!(await reachable(node))) {
          return { node: info, status: null, error: "Node is unreachable." };
        }
        try {
          return { node: info, status: await provider.status(contextFor(node)) };
        } catch (error: any) {
          return { node: info, status: null, error: String(error?.message ?? error) };
        }
      }),
    ),
  };
}

export async function getGuardStatus(nodeId?: string) {
  const config = getConfig();
  if (config.demoMode) return demoGuardStatus(nodeId);

  const node = await resolveNode(config, nodeId);
  const provider = getProvider(node.provider);
  const ctx = contextFor(node);
  const detection = await provider.detect(ctx);
  if (!detection.available) {
    throw new Error(detection.reason || `Guard provider ${provider.id} is unavailable.`);
  }
  return provider.status(ctx);
}

export async function listBans(nodeId: string | undefined, limit: number, offset: number) {
  const config = getConfig();
  if (config.demoMode) return demoBans();

  const node = await resolveNode(config, nodeId);
  return getProvider(node.provider).listBans(contextFor(node), limit, offset);
}

export async function banIp(
  nodeId: string | undefined,
  ip: string,
  reason: string,
): Promise<{ ok: boolean; message: string }> {
  const config = getConfig();
  if (config.demoMode) return { ok: true, message: `Banned ${ip} (demo mode).` };

  const node = await resolveNode(config, nodeId);
  if (!isValidIp(ip)) return { ok: false, message: `Invalid IP: ${ip}` };
  return getProvider(node.provider).ban(contextFor(node), ip, reason);
}

export async function unbanIp(
  nodeId: string | undefined,
  ip: string,
): Promise<{ ok: boolean; message: string }> {
  const config = getConfig();
  if (config.demoMode) return { ok: true, message: `Unbanned ${ip} (demo mode).` };

  const node = await resolveNode(config, nodeId);
  if (!isValidIp(ip)) return { ok: false, message: `Invalid IP: ${ip}` };
  return getProvider(node.provider).unban(contextFor(node), ip);
}

export async function listEvents(
  nodeId: string | undefined,
  limit: number,
  attackType?: string,
) {
  const config = getConfig();
  if (config.demoMode) return demoEvents();

  const node = await resolveNode(config, nodeId);
  return getProvider(node.provider).listEvents(contextFor(node), limit, attackType);
}

export async function topAttackers(
  nodeId: string | undefined,
  sinceHours: number,
  limit: number,
) {
  const config = getConfig();
  if (config.demoMode) return demoTopAttackers();

  const node = await resolveNode(config, nodeId);
  return getProvider(node.provider).topAttackers(contextFor(node), sinceHours, limit);
}

export async function getDataSecurityStats(nodeId?: string) {
  const config = getConfig();
  if (config.demoMode) return demoDataStats();

  const node = await resolveNode(config, nodeId);
  return getProvider(node.provider).dataStats(contextFor(node));
}

export async function listDataEvents(
  nodeId: string | undefined,
  limit: number,
  category?: string,
) {
  const config = getConfig();
  if (config.demoMode) return demoDataEvents();

  const node = await resolveNode(config, nodeId);
  return getProvider(node.provider).listDataEvents(contextFor(node), limit, category);
}
