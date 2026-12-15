// Persisted host settings for Paseo Hub.
//
// The same definition is used by the daemon (to read values) and by the app
// (useSettings + the Settings > Plugins screen). Keep this file free of Node,
// React, and filesystem imports: it is bundled into both runtimes.

import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const Language = z.enum(["en", "zh"]);
export type Language = z.infer<typeof Language>;

export const GuardProviderId = z.enum(["none", "zzguard"]);
export type GuardProviderId = z.infer<typeof GuardProviderId>;

// Every path is optional. A provider fills in its own defaults, and the local
// node can still be configured through HOST_GUARD_* for headless installs.
export const GuardPathsSchema = z.object({
  db: z.string().optional(),
  unit: z.string().optional(),
  control: z.string().optional(),
  config: z.string().optional(),
  ipset: z.string().optional(),
  sqlite: z.string().optional(),
  systemctl: z.string().optional(),
  ipsetBin: z.string().optional(),
});
export type GuardPaths = z.infer<typeof GuardPathsSchema>;

export const HubNodeSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,32}$/),
  name: z.string().optional(),
  transport: z.enum(["local", "ssh"]).default("local"),
  target: z.string().optional(),
  hostname: z.string().optional(),
  provider: GuardProviderId.default("none"),
  guard: GuardPathsSchema.default({}),
});
export type HubNode = z.infer<typeof HubNodeSchema>;

export const HubSettingsSchema = z.object({
  language: Language.optional(),
  demoMode: z.boolean().optional(),
  newsBaseUrl: z.string().optional(),
  newsActor: z.string().optional(),
  nodesFile: z.string().optional(),
  nodes: z.array(HubNodeSchema).optional(),
});

export type HubSettings = z.infer<typeof HubSettingsSchema>;

export const hubSettings = defineSettings({
  id: "paseo-hub",
  scope: "host",
  version: 1,
  schema: HubSettingsSchema,
});

export const DEFAULT_LANGUAGE: Language = "en";
