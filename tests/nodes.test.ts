import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { resolveConfig } from "../server/config.ts";
import { loadNodes } from "../server/nodes.ts";

test("loadNodes merges the file and settings without duplicates", async () => {
  const dir = await mkdtemp(join(tmpdir(), "paseo-hub-nodes-"));
  const file = join(dir, "nodes.json");
  try {
    await writeFile(
      file,
      JSON.stringify({
        nodes: [
          { id: "edge", name: "From file", transport: "ssh", target: "root@edge", provider: "none" },
          { id: "file-only", name: "File only", transport: "local", provider: "none" },
        ],
      }),
    );
    const config = resolveConfig({
      nodesFile: file,
      nodes: [
        {
          id: "edge",
          name: "From settings",
          transport: "ssh",
          target: "root@edge",
          provider: "none",
          guard: {},
        },
      ],
    });
    const nodes = await loadNodes(config);
    const ids = nodes.map((node) => node.id);
    assert.deepEqual(ids, ["local", "edge", "file-only"]);
    assert.equal(nodes.find((node) => node.id === "edge")?.name, "From settings");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("loadNodes rejects unsafe remote targets from the file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "paseo-hub-nodes-"));
  const file = join(dir, "nodes.json");
  try {
    await writeFile(
      file,
      JSON.stringify({
        nodes: [{ id: "bad", transport: "ssh", target: "host && curl bad", provider: "none" }],
      }),
    );
    const nodes = await loadNodes(resolveConfig({ nodesFile: file }));
    assert.deepEqual(nodes.map((node) => node.id), ["local"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
