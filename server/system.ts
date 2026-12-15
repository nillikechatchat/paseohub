// Host metrics that work on Linux and macOS.
//
// Linux uses /proc for memory and PSI. macOS uses sysctl/vm_stat. Disk and
// process collection use POSIX `df -kP` and `ps -Ao`, then sort in JavaScript,
// so the same code path runs on both platforms.

import * as os from "node:os";
import { readFileSync } from "node:fs";
import { run, runOn, resolveNode } from "./nodes";
import { getConfig } from "./config";
import { demoAgentProcs, demoSystemSnapshot } from "./demo";
import type { ResolvedNode } from "./config";
import type { AgentProcs, SystemSnapshot } from "../shared/rpc";

function readProc(filePath: string): string {
  try {
    return readFileSync(filePath, "utf-8");
  } catch {
    return "";
  }
}

function load(): { min1: number; min5: number; min15: number } {
  const values = os.loadavg();
  return { min1: values[0] ?? 0, min5: values[1] ?? 0, min15: values[2] ?? 0 };
}

function parseMeminfo(): {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  swapTotalBytes: number;
  swapUsedBytes: number;
} | null {
  const text = readProc("/proc/meminfo");
  if (!text) return null;
  const lines = text.split("\n");
  const get = (key: string) => {
    const line = lines.find((item) => item.startsWith(key));
    return line ? parseInt(line.split(/\s+/)[1], 10) * 1024 : 0;
  };
  const total = get("MemTotal");
  const available = get("MemAvailable");
  const swapTotal = get("SwapTotal");
  const swapFree = get("SwapFree");
  return {
    totalBytes: total,
    usedBytes: Math.max(0, total - available),
    availableBytes: available,
    swapTotalBytes: swapTotal,
    swapUsedBytes: Math.max(0, swapTotal - swapFree),
  };
}

function parseMb(text: string): number {
  const match = text.match(/([\d.]+)M/);
  return match ? Math.round(parseFloat(match[1]) * 1024 * 1024) : 0;
}

async function darwinMemory() {
  const [totalText, pageText, vmStat, swapText] = await Promise.all([
    run("sysctl", ["-n", "hw.memsize"]),
    run("sysctl", ["-n", "hw.pagesize"]),
    run("vm_stat", []),
    run("sysctl", ["-n", "vm.swapusage"]),
  ]);
  const total = parseInt(totalText.stdout.trim(), 10) || os.totalmem();
  const pageSize = parseInt(pageText.stdout.trim(), 10) || 4096;
  const pages = (label: string) => {
    const match = vmStat.stdout.match(new RegExp(`${label}:\\s+(\\d+)`));
    return match ? parseInt(match[1], 10) : 0;
  };
  const availablePages = pages("Pages free") + pages("Pages inactive") + pages("Pages speculative");
  const available = availablePages * pageSize;
  const swapTotal = parseMb(swapText.stdout.match(/total\s*=\s*([\d.]+M)/)?.[1] ?? "0M");
  const swapUsed = parseMb(swapText.stdout.match(/used\s*=\s*([\d.]+M)/)?.[1] ?? "0M");
  return {
    totalBytes: total,
    usedBytes: Math.max(0, total - available),
    availableBytes: available,
    swapTotalBytes: swapTotal,
    swapUsedBytes: swapUsed,
  };
}

async function memory() {
  const linux = parseMeminfo();
  if (linux) return linux;
  if (process.platform === "darwin") return darwinMemory();
  const total = os.totalmem();
  const available = os.freemem();
  return {
    totalBytes: total,
    usedBytes: Math.max(0, total - available),
    availableBytes: available,
    swapTotalBytes: 0,
    swapUsedBytes: 0,
  };
}

function parsePsi(): { ioSome: number; memSome: number; cpuSome: number } | undefined {
  const read = (name: string) => {
    const text = readProc(`/proc/pressure/${name}`);
    const match = text.match(/some avg10=([\d.]+)/);
    return match ? parseFloat(match[1]) : 0;
  };
  if (!readProc("/proc/pressure/cpu")) return undefined;
  return { ioSome: read("io"), memSome: read("memory"), cpuSome: read("cpu") };
}

const PSEUDO_FS = new Set([
  "tmpfs",
  "devtmpfs",
  "devfs",
  "proc",
  "sysfs",
  "cgroup",
  "cgroup2",
  "devpts",
  "mqueue",
  "shm",
  "hugetlbfs",
  "pstore",
  "securityfs",
  "debugfs",
  "tracefs",
  "configfs",
  "fusectl",
  "binfmt_misc",
  "autofs",
  "nsfs",
  "efivarfs",
  "map",
  "none",
]);

async function diskUsage(): Promise<SystemSnapshot["disks"]> {
  // -kP is POSIX and works on both GNU df and BSD df. Values are KiB.
  const result = await run("df", ["-kP"]);
  const disks: SystemSnapshot["disks"] = [];
  for (const line of result.stdout.split("\n").slice(1)) {
    const match = line.match(/^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+(.+)$/);
    if (!match) continue;
    const [, filesystem, total, used, , percent, mount] = match;
    if (PSEUDO_FS.has(filesystem.toLowerCase())) continue;
    disks.push({
      mount: mount.trim(),
      totalBytes: parseInt(total, 10) * 1024,
      usedBytes: parseInt(used, 10) * 1024,
      usePercent: parseFloat(percent) || 0,
    });
  }
  return disks;
}

async function topProcs(): Promise<SystemSnapshot["topProcs"]> {
  const result = await run("ps", ["-Ao", "pid=,pcpu=,rss=,comm="]);
  const procs: SystemSnapshot["topProcs"] = [];
  for (const line of result.stdout.split("\n")) {
    const parts = line.trim().split(/\s+/, 4);
    if (parts.length < 4) continue;
    const pid = parseInt(parts[0], 10);
    const cpuPercent = parseFloat(parts[1]);
    const memMb = parseInt(parts[2], 10) / 1024;
    if (Number.isNaN(pid)) continue;
    procs.push({
      pid,
      command: parts[3].split("/").pop() || parts[3],
      cpuPercent,
      memMb: Math.round(memMb * 10) / 10,
    });
  }
  procs.sort((a, b) => b.cpuPercent - a.cpuPercent);
  return procs.slice(0, 10);
}

async function procStates(): Promise<{ dStateCount: number; zombieCount: number }> {
  const result = await run("ps", ["-Ao", "stat="]);
  let dStateCount = 0;
  let zombieCount = 0;
  for (const line of result.stdout.split("\n")) {
    const state = line.trim();
    if (state.startsWith("D")) dStateCount++;
    else if (state.startsWith("Z")) zombieCount++;
  }
  return { dStateCount, zombieCount };
}

const REMOTE_SYSTEM_PROBE = `
import json, os, re, subprocess, time

def run(*args):
    try:
        return subprocess.run(args, capture_output=True, text=True).stdout
    except Exception:
        return ""

def read(path):
    try:
        with open(path) as f:
            return f.read()
    except Exception:
        return ""

sysname = os.uname().sysname
load = os.getloadavg() if hasattr(os, "getloadavg") else (0.0, 0.0, 0.0)
mem = {}
for line in read("/proc/meminfo").splitlines():
    if ":" in line:
        key, value = line.split(":", 1)
        mem[key] = int(value.strip().split()[0]) * 1024

if mem:
    total = mem.get("MemTotal", 0)
    available = mem.get("MemAvailable", 0)
    swap_total = mem.get("SwapTotal", 0)
    swap_free = mem.get("SwapFree", 0)
else:
    total = int(run("sysctl", "-n", "hw.memsize").strip() or 0)
    page = int(run("sysctl", "-n", "hw.pagesize").strip() or 4096)
    vm = run("vm_stat")
    def pages(label):
        m = re.search(label + r":\\s+(\\d+)", vm)
        return int(m.group(1)) if m else 0
    available = (pages("Pages free") + pages("Pages inactive") + pages("Pages speculative")) * page
    swap_text = run("sysctl", "-n", "vm.swapusage")
    def mb(label):
        m = re.search(label + r"\\s*=\\s*([\\d.]+)M", swap_text)
        return int(float(m.group(1)) * 1024 * 1024) if m else 0
    swap_total = mb("total")
    swap_free = swap_total - mb("used")

if sysname == "Linux":
    up = int(float(read("/proc/uptime").split()[0] or 0))
else:
    boot = run("sysctl", "-n", "kern.boottime")
    m = re.search(r"sec = (\\d+)", boot)
    up = int(time.time() - int(m.group(1))) if m else 0

psi = None
try:
    def psi_value(name):
        text = read("/proc/pressure/" + name)
        if "avg10=" not in text:
            return 0.0
        return float(text.split("avg10=")[1].split()[0])
    if read("/proc/pressure/cpu"):
        psi = {"ioSome": psi_value("io"), "memSome": psi_value("memory"), "cpuSome": psi_value("cpu")}
except Exception:
    psi = None

pseudo = {"tmpfs", "devtmpfs", "devfs", "proc", "sysfs", "cgroup", "cgroup2", "devpts",
          "mqueue", "shm", "hugetlbfs", "pstore", "securityfs", "debugfs", "tracefs",
          "configfs", "fusectl", "binfmt_misc", "autofs", "nsfs", "efivarfs", "map", "none"}
disks = []
for line in run("df", "-kP").splitlines()[1:]:
    m = re.match(r"^(\\S+)\\s+(\\d+)\\s+(\\d+)\\s+(\\d+)\\s+(\\d+)%\\s+(.+)$", line)
    if not m:
        continue
    fs, total_k, used_k, avail_k, pct, mount = m.groups()
    if fs.lower() in pseudo:
        continue
    disks.append({"mount": mount.strip(), "totalBytes": int(total_k) * 1024,
                  "usedBytes": int(used_k) * 1024, "usePercent": float(pct)})

procs = []
for line in run("ps", "-Ao", "pid=,pcpu=,rss=,comm=").splitlines():
    parts = line.strip().split(None, 3)
    if len(parts) < 4:
        continue
    p = parts[3].split("/")[-1]
    procs.append({"pid": int(parts[0]), "cpuPercent": float(parts[1]),
                  "memMb": round(int(parts[2]) / 1024, 1), "command": p})
procs.sort(key=lambda item: item["cpuPercent"], reverse=True)
procs = procs[:10]

d_state = 0
zombie = 0
for line in run("ps", "-Ao", "stat=").splitlines():
    s = line.strip()
    if s.startswith("D"):
        d_state += 1
    elif s.startswith("Z"):
        zombie += 1

result = {
    "ts": int(time.time()),
    "hostname": os.uname().nodename,
    "uptimeSeconds": up,
    "cpuCores": os.cpu_count() or 1,
    "load": {"min1": float(load[0]), "min5": float(load[1]), "min15": float(load[2])},
    "memory": {"totalBytes": total, "usedBytes": max(0, total - available),
               "availableBytes": available, "swapTotalBytes": swap_total,
               "swapUsedBytes": max(0, swap_total - swap_free)},
    "disks": disks,
    "topProcs": procs,
    "dStateCount": d_state,
    "zombieCount": zombie,
}
if psi is not None:
    result["psi"] = psi
print(json.dumps(result))
`;

async function remoteSystemSnapshot(node: ResolvedNode): Promise<SystemSnapshot> {
  const encoded = Buffer.from(REMOTE_SYSTEM_PROBE, "utf-8").toString("base64");
  const args = ["-c", `import base64;exec(base64.b64decode('${encoded}'))`];
  let result = await runOn(node, "python3", args, 15000);
  if (!result.ok && result.code === "ENOENT") {
    result = await runOn(node, "python", args, 15000);
  }
  if (!result.ok) {
    throw new Error(
      result.code === "ENOENT"
        ? `Node ${node.name} needs python3 (or python) for the remote system probe.`
        : result.stderr.trim() || `Failed to collect metrics from ${node.name}.`,
    );
  }
  return JSON.parse(result.stdout) as SystemSnapshot;
}

export async function getSystemSnapshot(nodeId?: string): Promise<SystemSnapshot> {
  const config = getConfig();
  if (config.demoMode) return demoSystemSnapshot();

  const node = await resolveNode(config, nodeId);
  if (node.transport === "ssh") return remoteSystemSnapshot(node);

  const [mem, disks, procs, states] = await Promise.all([
    memory(),
    diskUsage(),
    topProcs(),
    procStates(),
  ]);
  return {
    ts: Math.floor(Date.now() / 1000),
    hostname: os.hostname(),
    uptimeSeconds: Math.floor(os.uptime()),
    cpuCores: os.cpus().length,
    load: load(),
    memory: mem,
    disks,
    psi: parsePsi(),
    topProcs: procs,
    ...states,
  };
}

// ---------- agent runtime processes ----------

const AGENT_PROC_PATTERNS: Array<[string, string]> = [
  ["paseo-daemon", "Paseo Daemon"],
  ["opencode", "opencode serve"],
  ["codex", "codex app-server"],
  ["glm-acp", "glm-acp-agent"],
  ["claude", "claude"],
];

export async function getAgentProcs(nodeId?: string): Promise<AgentProcs> {
  const config = getConfig();
  if (config.demoMode) return demoAgentProcs();

  const node = await resolveNode(config, nodeId);
  const result = await runOn(node, "ps", ["-Ao", "pid=,rss=,args="]);
  const groups = AGENT_PROC_PATTERNS.map(([name]) => ({
    name,
    count: 0,
    totalMemMb: 0,
    pids: [] as number[],
  }));

  for (const line of result.stdout.split("\n")) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 3) continue;
    const pid = parseInt(parts[0], 10);
    const rss = parseInt(parts[1], 10);
    const args = parts.slice(2).join(" ");
    for (let i = 0; i < AGENT_PROC_PATTERNS.length; i++) {
      const [name, pattern] = AGENT_PROC_PATTERNS[i];
      if (name === "claude" && /glm-acp-agent/.test(args)) continue;
      if (args.includes(pattern)) {
        groups[i].count++;
        groups[i].totalMemMb += Math.round(rss / 1024);
        groups[i].pids.push(pid);
        break;
      }
    }
  }

  return {
    ts: Math.floor(Date.now() / 1000),
    groups: groups.filter((group) => group.count > 0),
  };
}
