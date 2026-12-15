import assert from "node:assert/strict";
import test from "node:test";

import { resolveConfig } from "../server/config.ts";

function withEnv<T>(values: Record<string, string | undefined>, fn: () => T): T {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(values)) {
    saved[key] = process.env[key];
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(values)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test("defaults are portable and do not use /etc", () => {
  withEnv(
    {
      XDG_CONFIG_HOME: "/tmp/paseo-hub-test-xdg",
      HOST_GUARD_DB: undefined,
      HOST_GUARD_UNIT: undefined,
      HOST_GUARD_IPSET: undefined,
      AIHOT_BASE_URL: undefined,
      PASEO_HUB_DEMO: undefined,
      PASEO_HUB_LANG: undefined,
    },
    () => {
      const config = resolveConfig({});
      assert.equal(config.language, "en");
      assert.equal(config.demoMode, false);
      assert.equal(config.local.provider, "none");
      assert.equal(config.local.name, "This host");
      assert.equal(config.nodesFile, "/tmp/paseo-hub-test-xdg/paseo-hub/nodes.json");
      assert.equal(config.news.baseUrl, "");
    },
  );
});

test("settings override environment variables", () => {
  withEnv(
    {
      HOST_GUARD_DB: "/tmp/from-env.db",
      HOST_GUARD_UNIT: "zzguard.service",
      HOST_GUARD_IPSET: "zzguard_blacklist",
      AIHOT_BASE_URL: "https://env.example/",
      PASEO_HUB_DEMO: "1",
      PASEO_HUB_LANG: "zh",
    },
    () => {
      const config = resolveConfig({
        language: "en",
        demoMode: false,
        newsBaseUrl: "https://settings.example/",
        nodes: [
          {
            id: "local",
            transport: "local",
            provider: "none",
            guard: { db: "/tmp/from-settings.db" },
          },
        ],
      });
      assert.equal(config.language, "en");
      assert.equal(config.demoMode, false);
      assert.equal(config.news.baseUrl, "https://settings.example");
      assert.equal(config.local.provider, "none");
      assert.equal(config.local.guard.db, "/tmp/from-settings.db");
    },
  );
});

test("HOST_GUARD_* enables the zzguard provider", () => {
  withEnv(
    {
      HOST_GUARD_DB: "/tmp/zzguard.db",
      HOST_GUARD_UNIT: "zzguard.service",
      HOST_GUARD_IPSET: "zzguard_blacklist",
    },
    () => {
      const config = resolveConfig({});
      assert.equal(config.local.provider, "zzguard");
      assert.equal(config.local.guard.unit, "zzguard.service");
      assert.equal(config.local.guard.ipset, "zzguard_blacklist");
    },
  );
});

test("remote zzguard nodes get standard paths", () => {
  const config = resolveConfig({
    nodes: [
      {
        id: "edge",
        name: "Edge",
        transport: "ssh",
        target: "root@edge.example",
        provider: "zzguard",
        guard: {},
      },
    ],
  });
  assert.equal(config.nodes.length, 1);
  assert.equal(config.nodes[0].guard.db, "/var/lib/zzguard/zzguard.db");
  assert.equal(config.nodes[0].guard.control, "/usr/local/bin/zzctl");
});

test("remote nodes require a safe target", () => {
  const config = resolveConfig({
    nodes: [
      {
        id: "bad",
        transport: "ssh",
        target: "root@host; rm -rf /",
        provider: "none",
        guard: {},
      },
    ],
  });
  assert.equal(config.nodes.length, 0);
});
