import type { PluginServerContext } from "@getpaseo/plugin/server";

import {
  latest, hotTopics, dailyLatest,
  listSchedulesRpc, inspectScheduleRpc, controlScheduleRpc,
  listNodesRpc, getNodesGuardStatusRpc,
  getGuardStatusRpc, listBansRpc, banIpRpc, unbanIpRpc, listEventsRpc, topAttackersRpc,
  getDataSecurityStatsRpc, listDataEventsRpc, getSystemSnapshotRpc, getAgentProcsRpc,
  getCapabilitiesRpc,
} from "./shared/rpc";
import { hubSettings } from "./shared/settings";

import { fetchLatest, fetchHotTopics, fetchDailyLatest } from "./server/aihot";
import { listSchedules, inspectSchedule, controlSchedule } from "./server/schedules";
import {
  listNodes, getNodesGuardStatus,
  getGuardStatus, listBans, banIp, unbanIp, listEvents, topAttackers,
  getDataSecurityStats, listDataEvents,
} from "./server/guard";
import { getSystemSnapshot, getAgentProcs } from "./server/system";
import { getCapabilities } from "./server/capabilities";
import { applySettings } from "./server/config";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(hubSettings);
  const syncSettings = (state: Awaited<ReturnType<typeof settings.read>>) => {
    if (state.status === "ready") {
      applySettings(state.values);
    } else {
      console.error("[paseo-hub] settings are invalid:", state.error);
    }
  };

  void settings.read().then(syncSettings).catch((error) => {
    console.error("[paseo-hub] failed to read settings:", error);
  });
  const unsubscribe = settings.subscribe(syncSettings);

  // ---- Capabilities ----
  server.handle(getCapabilitiesRpc, async () => await getCapabilities());

  // ---- AI News ----
  server.handle(latest, async ({ limit, cursor, category }) => fetchLatest(limit, cursor, category));
  server.handle(hotTopics, async () => fetchHotTopics());
  server.handle(dailyLatest, async () => fetchDailyLatest());

  // ---- Schedules (Dashboard) ----
  server.handle(listSchedulesRpc, async () => ({ schedules: await listSchedules() }));
  server.handle(inspectScheduleRpc, async ({ id }) => ({ schedule: await inspectSchedule(id) }));
  server.handle(controlScheduleRpc, async ({ id, action }) => controlSchedule(id, action));

  // ---- Nodes ----
  server.handle(listNodesRpc, async () => ({ nodes: await listNodes() }));
  server.handle(getNodesGuardStatusRpc, async () => await getNodesGuardStatus());

  // ---- Server Guard ----
  server.handle(getGuardStatusRpc, async ({ node }) => await getGuardStatus(node));
  server.handle(listBansRpc, async ({ node, limit, offset }) => await listBans(node, limit, offset));
  server.handle(banIpRpc, async ({ node, ip, reason }) => await banIp(node, ip, reason));
  server.handle(unbanIpRpc, async ({ node, ip }) => await unbanIp(node, ip));
  server.handle(listEventsRpc, async ({ node, limit, attackType }) => await listEvents(node, limit, attackType));
  server.handle(topAttackersRpc, async ({ node, sinceHours, limit }) => await topAttackers(node, sinceHours, limit));

  // ---- Data Security ----
  server.handle(getDataSecurityStatsRpc, async ({ node }) => await getDataSecurityStats(node));
  server.handle(listDataEventsRpc, async ({ node, limit, category }) => await listDataEvents(node, limit, category));

  // ---- System Monitor ----
  server.handle(getSystemSnapshotRpc, async ({ node }) => await getSystemSnapshot(node));
  server.handle(getAgentProcsRpc, async ({ node }) => await getAgentProcs(node));

  return async () => {
    await unsubscribe();
  };
}
