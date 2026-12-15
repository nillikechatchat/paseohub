// Default provider. The Hub still works as a Paseo dashboard; the host guard
// panels stay hidden until a provider is configured.

import type { GuardProvider } from "./types";

const unavailable = async () => ({
  available: false,
  reason: "No guard provider configured for this node.",
});

export const noneProvider: GuardProvider = {
  id: "none",
  detect: unavailable,
  async status() {
    return {
      serviceActive: false,
      dryRun: false,
      ipsetEntries: 0,
      dbBans: 0,
      firewallAvailable: false,
      events24h: 0,
      uptimeSeconds: 0,
    };
  },
  async listBans() {
    return { bans: [], total: 0 };
  },
  async ban() {
    return { ok: false, message: "No guard provider configured for this node." };
  },
  async unban() {
    return { ok: false, message: "No guard provider configured for this node." };
  },
  async listEvents() {
    return { events: [] };
  },
  async topAttackers() {
    return { items: [] };
  },
  async dataStats() {
    return {
      total: 0,
      events24h: 0,
      fileIntegrityChanges: 0,
      fileMetadataChanges: 0,
      byCategory: {},
      recentEvents: [],
    };
  },
  async listDataEvents() {
    return { events: [] };
  },
};
