import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "../lib/i18n";
import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { getNodesGuardStatusRpc } from "../../shared/rpc";

function fmtUptime(s: number): string {
  if (!s) return "—";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}天${h}时`;
  if (h > 0) return `${h}时${m}分`;
  return `${m}分`;
}

function StatCard({ label, value, sub, color, c }: { label: string; value: string; sub?: string; color?: string; c: PluginTheme["colors"] }) {
  return (
    <View style={{ flex: 1, backgroundColor: c.surface1 ?? c.surface0, borderRadius: 10, padding: 12, minWidth: 140 }}>
      <Text style={{ fontSize: 11, color: c.foregroundMuted, marginBottom: 4 }}>{label}</Text>
      <Text style={{ fontSize: 18, fontWeight: "700", color: color ?? c.foreground }}>{value}</Text>
      {sub ? <Text style={{ fontSize: 10, color: c.foregroundMuted, marginTop: 2 }}>{sub}</Text> : null}
    </View>
  );
}

function SectionTitle({ children, c }: { children: React.ReactNode; c: PluginTheme["colors"] }) {
  return <Text style={{ fontSize: 14, fontWeight: "700", color: c.foreground, marginTop: 16, marginBottom: 8 }}>{children}</Text>;
}

type Props = PluginSurfaceProps & { onSelect: (nodeId: string) => void };

export function NodesOverview({ theme, layout, onSelect }: Props) {
  const c = theme.colors;
  const fetchNodes = useRpc(getNodesGuardStatusRpc);
  const nodesQ = useQuery({
    queryKey: ["sg-node-status"],
    queryFn: () => fetchNodes({}),
    refetchInterval: 15_000,
  });

  const nodes = nodesQ.data?.nodes ?? [];
  const online = nodes.filter((n) => n.status?.serviceActive).length;
  const totalBans = nodes.reduce((sum, n) => sum + (n.status?.dbBans ?? 0), 0);
  const totalEvents = nodes.reduce((sum, n) => sum + (n.status?.events24h ?? 0), 0);
  const pad = layout.compact ? 12 : 16;

  return (
    <ScrollView
      style={{ flex: 1 }}
      refreshControl={<RefreshControl refreshing={nodesQ.isFetching} onRefresh={() => nodesQ.refetch()} />}
    >
      <View style={{ padding: pad, gap: 12 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <StatCard c={c} label="纳管节点" value={String(nodes.length)} sub={`${online} providers running`} />
          <StatCard c={c} label="黑名单总数" value={String(totalBans)} sub="所有可达节点" color={c.statusWarning} />
          <StatCard c={c} label="24h 攻击事件" value={String(totalEvents)} sub="所有可达节点" />
        </View>

        <SectionTitle c={c}>节点</SectionTitle>
        {nodesQ.isLoading ? (
          <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>加载节点状态…</Text>
        ) : null}
        {!nodesQ.isLoading && nodes.length === 0 ? (
          <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>No nodes yet. Add one in Settings &gt; Plugins &gt; Paseo Hub.</Text>
        ) : null}

        {nodes.map(({ node, status, error }) => {
          const active = status?.serviceActive ?? false;
          const sync = status ? status.dbBans === status.ipsetEntries : false;
          return (
            <View
              key={node.id}
              style={{
                backgroundColor: c.surface1 ?? c.surface0,
                borderRadius: 10,
                padding: 12,
                gap: 8,
                borderWidth: 1,
                borderColor: error ? c.statusDanger : c.border,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ color: c.foreground, fontSize: 15, fontWeight: "700", flex: 1 }} numberOfLines={1}>
                  {node.name}
                </Text>
                <Text style={{
                  color: node.kind === "ssh" ? c.accent : c.foregroundMuted,
                  fontSize: 10,
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 4,
                  paddingHorizontal: 5,
                  paddingVertical: 1,
                }}>
                  {node.kind === "ssh" ? "SSH" : "LOCAL"}
                </Text>
                <Pressable
                  onPress={() => onSelect(node.id)}
                  style={{ backgroundColor: c.surface2 ?? c.border, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 }}
                >
                  <Text style={{ color: c.accent, fontSize: 11 }}>查看 →</Text>
                </Pressable>
              </View>

              {node.hostname ? (
                <Text style={{ color: c.foregroundMuted, fontSize: 10 }}>{node.hostname}</Text>
              ) : null}

              {error || !status ? (
                <Text style={{ color: c.statusDanger, fontSize: 12 }}>
                  {error ?? "状态不可用"}
                </Text>
              ) : (
                <>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                    <View style={{ minWidth: 90 }}>
                      <Text style={{ color: c.foregroundMuted, fontSize: 10 }}>{node.provider ?? "guard"}</Text>
                      <Text style={{ color: active ? c.statusSuccess : c.statusDanger, fontSize: 13, fontWeight: "600" }}>
                        {active ? "运行中" : "已停止"}
                      </Text>
                    </View>
                    <View style={{ minWidth: 90 }}>
                      <Text style={{ color: c.foregroundMuted, fontSize: 10 }}>黑名单</Text>
                      <Text style={{ color: sync ? c.foreground : c.statusWarning, fontSize: 13, fontWeight: "600" }}>
                        {status.dbBans} / ipset {status.ipsetEntries}
                      </Text>
                    </View>
                    <View style={{ minWidth: 90 }}>
                      <Text style={{ color: c.foregroundMuted, fontSize: 10 }}>24h 事件</Text>
                      <Text style={{ color: c.foreground, fontSize: 13, fontWeight: "600" }}>{status.events24h}</Text>
                    </View>
                    <View style={{ minWidth: 90 }}>
                      <Text style={{ color: c.foregroundMuted, fontSize: 10 }}>运行时长</Text>
                      <Text style={{ color: c.foreground, fontSize: 13, fontWeight: "600" }}>{fmtUptime(status.uptimeSeconds)}</Text>
                    </View>
                  </View>
                  {!sync ? (
                    <Text style={{ color: c.statusWarning, fontSize: 11 }}>⚠️ DB 与 ipset 数量不一致</Text>
                  ) : null}
                  {status.dryRun ? (
                    <Text style={{ color: c.statusWarning, fontSize: 11 }}>dry-run 模式,不会真正封禁</Text>
                  ) : null}
                </>
              )}
            </View>
          );
        })}
        <View style={{ height: 40 }} />
      </View>
    </ScrollView>
  );
}
