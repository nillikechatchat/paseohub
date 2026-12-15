// zzguard provider: read-only SQLite queries plus the zzctl control command.
// All schema knowledge for zzguard lives in this file.

import type {
  BanRecord,
  DataSecurityStats,
  GuardEvent,
  GuardStatus,
} from "../../shared/rpc";
import { isValidIp } from "../nodes";
import type { GuardProvider, GuardProviderContext, ProviderDetection } from "./types";

function guardEnabled(ctx: GuardProviderContext): boolean {
  const guard = ctx.node.guard;
  return Boolean(guard.db && guard.unit && guard.ipset);
}

async function detect(ctx: GuardProviderContext): Promise<ProviderDetection> {
  const missing: string[] = [];
  if (!ctx.node.guard.db) missing.push("database path");
  if (!ctx.node.guard.unit) missing.push("service unit");
  if (!ctx.node.guard.ipset) missing.push("ipset name");
  if (missing.length > 0) {
    return {
      available: false,
      reason: `zzguard is selected but ${missing.join(", ")} is not configured.`,
    };
  }
  const probe = await ctx.run(ctx.node.guard.systemctl ?? "systemctl", [
    "is-active",
    ctx.node.guard.unit!,
  ]);
  if (probe.code === "ENOENT") {
    return {
      available: false,
      reason: "systemctl was not found on this node. zzguard needs systemd.",
    };
  }
  return { available: true };
}

async function status(ctx: GuardProviderContext): Promise<GuardStatus> {
  const guard = ctx.node.guard;
  const unit = guard.unit ?? "zzguard.service";
  const [service, ipset, dbCount, eventCount, configText, mono, procUptime] = await Promise.all([
    ctx.run(guard.systemctl ?? "systemctl", ["is-active", unit]),
    guardEnabled(ctx)
      ? ctx.run(guard.ipsetBin ?? "ipset", ["list", guard.ipset!])
      : Promise.resolve({ ok: false, stdout: "", stderr: "" }),
    ctx.dbAll<{ c: number }>("SELECT COUNT(*) AS c FROM bans"),
    ctx.dbAll<{ c: number }>(
      "SELECT COUNT(*) AS c FROM events WHERE ts >= strftime('%s','now') - 86400",
    ),
    ctx.readText(guard.config),
    // Monotonic timestamp + /proc/uptime avoids parsing localized systemctl
    // date strings. Older systemd does not support --timestamp=unix.
    ctx.run(guard.systemctl ?? "systemctl", [
      "show",
      unit,
      "--property=ActiveEnterTimestampMonotonic",
      "--value",
    ]),
    ctx.readText("/proc/uptime"),
  ]);

  // systemctl returns non-zero for an inactive service with empty stderr.
  // A populated stderr that looks like SSH means the node itself is unreachable.
  if (
    !service.ok &&
    /ssh:|connect to host|timed out|timeout|permission denied|no route to host/i.test(
      service.stderr,
    )
  ) {
    throw new Error(`Node ${ctx.node.name} is unreachable: ${service.stderr.trim()}`);
  }

  let ipsetEntries = 0;
  const match = ipset.stdout.match(/Number of entries:\s*(\d+)/);
  if (match) ipsetEntries = parseInt(match[1], 10);

  let uptimeSeconds = 0;
  if (service.stdout.trim() === "active") {
    const bootSeconds = parseFloat(procUptime.split(/\s+/)[0] || "0");
    const activeSeconds = parseInt(mono.stdout.trim(), 10) / 1e6;
    if (Number.isFinite(bootSeconds) && Number.isFinite(activeSeconds)) {
      uptimeSeconds = Math.max(0, Math.floor(bootSeconds - activeSeconds));
    }
  }

  return {
    serviceActive: service.stdout.trim() === "active",
    dryRun: /^\s*dry_run:\s*true/m.test(configText),
    ipsetEntries,
    dbBans: dbCount[0]?.c ?? 0,
    firewallAvailable: ipset.ok,
    events24h: eventCount[0]?.c ?? 0,
    uptimeSeconds,
  };
}

async function listBans(ctx: GuardProviderContext, limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    ctx.dbAll<BanRecord>(
      "SELECT ip, ts, reason, attack_type AS attackType FROM bans ORDER BY ts DESC LIMIT ? OFFSET ?",
      [limit, offset],
    ),
    ctx.dbAll<{ c: number }>("SELECT COUNT(*) AS c FROM bans"),
  ]);
  return { bans: rows ?? [], total: total[0]?.c ?? 0 };
}

async function ban(
  ctx: GuardProviderContext,
  ip: string,
  reason: string,
): Promise<{ ok: boolean; message: string }> {
  if (!ctx.node.guard.control || !ctx.node.guard.config) {
    return { ok: false, message: `Node ${ctx.node.name} has no guard control command configured.` };
  }
  if (!isValidIp(ip)) return { ok: false, message: `Invalid IP: ${ip}` };
  // Writes go through the control executable so SQLite and the firewall stay in sync.
  const result = await ctx.run(ctx.node.guard.control, [
    "-c",
    ctx.node.guard.config,
    "ban",
    ip,
    "--reason",
    String(reason).slice(0, 200),
  ]);
  return result.ok
    ? { ok: true, message: `Banned ${ip} on ${ctx.node.name}` }
    : { ok: false, message: result.stderr.trim() || `Failed to ban ${ip} on ${ctx.node.name}` };
}

async function unban(
  ctx: GuardProviderContext,
  ip: string,
): Promise<{ ok: boolean; message: string }> {
  if (!ctx.node.guard.control || !ctx.node.guard.config) {
    return { ok: false, message: `Node ${ctx.node.name} has no guard control command configured.` };
  }
  if (!isValidIp(ip)) return { ok: false, message: `Invalid IP: ${ip}` };
  const result = await ctx.run(ctx.node.guard.control, [
    "-c",
    ctx.node.guard.config,
    "unban",
    ip,
  ]);
  if (!result.ok) {
    return { ok: false, message: result.stderr.trim() || `Failed to unban ${ip} on ${ctx.node.name}` };
  }
  const removed = /已解封|unbanned|removed/i.test(result.stdout);
  return removed
    ? { ok: true, message: `Unbanned ${ip} on ${ctx.node.name}` }
    : { ok: false, message: `${ip} is not in the ${ctx.node.name} blacklist.` };
}

async function listEvents(
  ctx: GuardProviderContext,
  limit: number,
  attackType?: string,
) {
  const rows = attackType
    ? await ctx.dbAll<GuardEvent>(
        "SELECT ts, ip, attack_type AS attackType, severity, source, detail FROM events WHERE attack_type = ? ORDER BY ts DESC LIMIT ?",
        [attackType, limit],
      )
    : await ctx.dbAll<GuardEvent>(
        "SELECT ts, ip, attack_type AS attackType, severity, source, detail FROM events ORDER BY ts DESC LIMIT ?",
        [limit],
      );
  return { events: rows ?? [] };
}

async function topAttackers(
  ctx: GuardProviderContext,
  sinceHours: number,
  limit: number,
) {
  const rows = await ctx.dbAll<{ ip: string; count: number; maxSeverity: number }>(
    "SELECT ip, COUNT(*) AS count, MAX(severity) AS maxSeverity FROM events WHERE ts >= strftime('%s','now') - ? GROUP BY ip ORDER BY count DESC LIMIT ?",
    [sinceHours * 3600, limit],
  );
  return { items: rows ?? [] };
}

async function dataStats(ctx: GuardProviderContext): Promise<DataSecurityStats> {
  const [byCategory, total24h, totalAll, recentEvents, fileChanges, fileMetadata] =
    await Promise.all([
      ctx.dbAll<{ category: string; c: number }>(
        "SELECT CASE WHEN attack_type='data_pii' THEN 'pii' " +
          "WHEN attack_type='data_financial' THEN 'financial' " +
          "WHEN attack_type='data_credential' THEN 'credential' " +
          "WHEN attack_type='data_secret' THEN 'secret' " +
          "WHEN attack_type='data_config' THEN 'config' " +
          "WHEN attack_type='data_file_integrity' THEN 'integrity' " +
          "WHEN attack_type='data_file_metadata' THEN 'metadata' " +
          "WHEN attack_type='data_sensitive_access' THEN 'access' " +
          "ELSE 'other' END AS category, COUNT(*) AS c " +
          "FROM events WHERE attack_type LIKE 'data_%' GROUP BY category",
      ),
      ctx.dbAll<{ c: number }>(
        "SELECT COUNT(*) AS c FROM events WHERE attack_type LIKE 'data_%' AND ts >= strftime('%s','now') - 86400",
      ),
      ctx.dbAll<{ c: number }>(
        "SELECT COUNT(*) AS c FROM events WHERE attack_type LIKE 'data_%'",
      ),
      ctx.dbAll<{ ts: number; ip: string; attack_type: string; detail: string }>(
        "SELECT ts, ip, attack_type, detail FROM events WHERE attack_type LIKE 'data_%' ORDER BY ts DESC LIMIT 10",
      ),
      ctx.dbAll<{ c: number }>(
        "SELECT COUNT(*) AS c FROM events WHERE attack_type='data_file_integrity'",
      ),
      ctx.dbAll<{ c: number }>(
        "SELECT COUNT(*) AS c FROM events WHERE attack_type='data_file_metadata'",
      ),
    ]);

  return {
    total: totalAll[0]?.c ?? 0,
    events24h: total24h[0]?.c ?? 0,
    fileIntegrityChanges: fileChanges[0]?.c ?? 0,
    fileMetadataChanges: fileMetadata[0]?.c ?? 0,
    byCategory: Object.fromEntries((byCategory ?? []).map((row) => [row.category, row.c])),
    recentEvents: (recentEvents ?? []).map((event) => ({
      ts: event.ts,
      ip: event.ip,
      attackType: event.attack_type,
      detail: event.detail,
    })),
  };
}

async function listDataEvents(
  ctx: GuardProviderContext,
  limit: number,
  category?: string,
) {
  const typeFilter = category ? ` AND attack_type = 'data_${category}'` : "";
  const rows = await ctx.dbAll<GuardEvent>(
    "SELECT ts, ip, attack_type AS attackType, severity, source, detail " +
      `FROM events WHERE attack_type LIKE 'data_%'${typeFilter} ORDER BY ts DESC LIMIT ?`,
    [limit],
  );
  return { events: rows ?? [] };
}

export const zzguardProvider: GuardProvider = {
  id: "zzguard",
  detect,
  status,
  listBans,
  ban,
  unban,
  listEvents,
  topAttackers,
  dataStats,
  listDataEvents,
};
