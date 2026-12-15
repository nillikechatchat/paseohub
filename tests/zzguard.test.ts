import assert from "node:assert/strict";
import test from "node:test";

import type { ResolvedNode } from "../server/config.ts";
import type { GuardProviderContext } from "../server/providers/types.ts";
import { zzguardProvider } from "../server/providers/zzguard.ts";

const node: ResolvedNode = {
  id: "edge",
  name: "Edge",
  transport: "local",
  provider: "zzguard",
  guard: {
    db: "/tmp/zzguard.db",
    unit: "zzguard.service",
    control: "/usr/local/bin/zzctl",
    config: "/etc/zzguard/zzguard.yaml",
    ipset: "zzguard_blacklist",
    sqlite: "sqlite3",
    systemctl: "systemctl",
    ipsetBin: "ipset",
  },
};

function context(
  run: GuardProviderContext["run"],
  dbAll: GuardProviderContext["dbAll"] = async () => [],
  readText: GuardProviderContext["readText"] = async () => "",
): GuardProviderContext {
  return { node, run, dbAll, readText };
}

const ok = (stdout: string) => ({ ok: true, stdout, stderr: "" });

test("detect explains missing configuration", async () => {
  const bare: ResolvedNode = { ...node, guard: {} };
  const result = await zzguardProvider.detect({
    node: bare,
    run: async () => ok(""),
    dbAll: async () => [],
    readText: async () => "",
  });
  assert.equal(result.available, false);
  assert.match(result.reason ?? "", /database path/);
});

test("detect reports a missing systemctl cleanly", async () => {
  const result = await zzguardProvider.detect(
    context(async () => ({ ok: false, stdout: "", stderr: "", code: "ENOENT" })),
  );
  assert.equal(result.available, false);
  assert.match(result.reason ?? "", /systemctl/);
});

test("status parses zzguard state", async () => {
  const seen: string[] = [];
  const run: GuardProviderContext["run"] = async (cmd, args) => {
    seen.push([cmd, ...args].join(" "));
    if (args[0] === "is-active") return ok("active\n");
    if (args[0] === "list") return ok("Number of entries: 7\n");
    if (args[0] === "show") return ok("1000000\n");
    return ok("");
  };
  const dbAll = (async (sql: string) =>
    sql.includes("FROM bans") ? [{ c: 3 }] : [{ c: 9 }]) as GuardProviderContext["dbAll"];
  const readText: GuardProviderContext["readText"] = async (filePath) => {
    if (filePath === "/etc/zzguard/zzguard.yaml") return "dry_run: true\n";
    if (filePath === "/proc/uptime") return "10000.00 0.00\n";
    return "";
  };

  const status = await zzguardProvider.status(context(run, dbAll, readText));
  assert.equal(status.serviceActive, true);
  assert.equal(status.dryRun, true);
  assert.equal(status.ipsetEntries, 7);
  assert.equal(status.dbBans, 3);
  assert.equal(status.events24h, 9);
  assert.equal(status.uptimeSeconds, 9999);
  assert.ok(seen.some((line) => line.startsWith("systemctl is-active zzguard.service")));
});

test("ban validates the address before running the control command", async () => {
  let called = false;
  const result = await zzguardProvider.ban(
    context(async () => {
      called = true;
      return ok("");
    }),
    "999.999.999.999",
    "manual",
  );
  assert.equal(result.ok, false);
  assert.equal(called, false);
});

test("ban passes the configured config file to zzctl", async () => {
  const seen: string[][] = [];
  const result = await zzguardProvider.ban(
    context(async (_cmd, args) => {
      seen.push(args);
      return ok("done");
    }),
    "203.0.113.9",
    "manual",
  );
  assert.equal(result.ok, true);
  assert.deepEqual(seen[0].slice(0, 5), [
    "-c",
    "/etc/zzguard/zzguard.yaml",
    "ban",
    "203.0.113.9",
    "--reason",
  ]);
});

test("listBans keeps the provider schema out of the Hub layer", async () => {
  const queries: string[] = [];
  const result = await zzguardProvider.listBans(
    context(
      async () => ok(""),
      (async (sql: string) => {
        queries.push(sql);
        return sql.includes("COUNT")
          ? [{ c: 1 }]
          : [{ ip: "203.0.113.9", ts: 1, reason: "r", attackType: "manual" }];
      }) as GuardProviderContext["dbAll"],
    ),
    10,
    0,
  );
  assert.equal(result.total, 1);
  assert.equal(result.bans[0].ip, "203.0.113.9");
  assert.ok(queries.some((sql) => sql.includes("FROM bans")));
});
