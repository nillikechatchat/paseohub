// A guard provider owns one host-security backend. The rest of the Hub does
// not know whether bans live in zzguard, fail2ban, or something else.

import type {
  BanRecord,
  DataSecurityStats,
  GuardEvent,
  GuardStatus,
} from "../../shared/rpc";
import type { ResolvedNode } from "../config";
import type { RunResult } from "../nodes";

export interface ProviderDetection {
  available: boolean;
  reason?: string;
}

export interface GuardProviderContext {
  node: ResolvedNode;
  dbAll<T = any>(sql: string, params?: (string | number)[]): Promise<T[]>;
  run(cmd: string, args: string[], timeoutMs?: number): Promise<RunResult>;
  readText(filePath?: string): Promise<string>;
}

export interface GuardProvider {
  id: string;
  /** Whether this node has enough configuration and tooling for the provider. */
  detect(ctx: GuardProviderContext): Promise<ProviderDetection>;
  status(ctx: GuardProviderContext): Promise<GuardStatus>;
  listBans(
    ctx: GuardProviderContext,
    limit: number,
    offset: number,
  ): Promise<{ bans: BanRecord[]; total: number }>;
  ban(
    ctx: GuardProviderContext,
    ip: string,
    reason: string,
  ): Promise<{ ok: boolean; message: string }>;
  unban(
    ctx: GuardProviderContext,
    ip: string,
  ): Promise<{ ok: boolean; message: string }>;
  listEvents(
    ctx: GuardProviderContext,
    limit: number,
    attackType?: string,
  ): Promise<{ events: GuardEvent[] }>;
  topAttackers(
    ctx: GuardProviderContext,
    sinceHours: number,
    limit: number,
  ): Promise<{ items: { ip: string; count: number; maxSeverity: number }[] }>;
  dataStats(ctx: GuardProviderContext): Promise<DataSecurityStats>;
  listDataEvents(
    ctx: GuardProviderContext,
    limit: number,
    category?: string,
  ): Promise<{ events: GuardEvent[] }>;
}
