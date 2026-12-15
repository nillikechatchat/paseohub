import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Pressable, View } from "react-native";

import { getCapabilitiesRpc, listNodesRpc, type Capabilities } from "../shared/rpc";
import { I18nProvider, Text } from "./lib/i18n";
import { useDashStyles } from "./lib/styles";
import type { DashTabId, ServerTab, TopTab } from "./lib/types";
import { ArchivedTasks } from "./sections/ArchivedTasks";
import { AihotNews } from "./sections/AihotNews";
import { CurrentTasks } from "./sections/CurrentTasks";
import { DataSecurity } from "./sections/DataSecurity";
import { Firewall } from "./sections/Firewall";
import { NodesOverview } from "./sections/NodesOverview";
import { Overview } from "./sections/Overview";
import { SystemMonitor } from "./sections/SystemMonitor";
import { TeamTasks } from "./sections/TeamTasks";
import { Workspaces } from "./sections/Workspaces";

const TOP_TABS: { id: TopTab; label: string }[] = [
  { id: "dashboard", label: "📊 工作台" },
  { id: "server", label: "🛡️ 服务器" },
  { id: "news", label: "📰 AI 新闻" },
];

const DASH_TABS: { id: DashTabId; label: string }[] = [
  { id: "overview", label: "概览" },
  { id: "workspaces", label: "工作区" },
  { id: "current", label: "当前任务" },
  { id: "team", label: "团队任务" },
  { id: "archived", label: "归档" },
];

const SERVER_TABS: { id: ServerTab; label: string }[] = [
  { id: "nodes", label: "节点总览" },
  { id: "system", label: "系统监控" },
  { id: "guard", label: "防火墙" },
  { id: "data", label: "数据安全" },
];

const FALLBACK_CAPABILITIES: Capabilities = {
  platform: "unknown",
  language: "en",
  demo: false,
  dashboard: true,
  news: false,
  systemMonitor: true,
  guard: false,
  dataSecurity: false,
};

function tabStyle(active: boolean, c: PluginSurfaceProps["theme"]["colors"], small = false) {
  return {
    paddingVertical: small ? 6 : 8,
    paddingHorizontal: small ? 10 : 14,
    borderRadius: small ? 6 : 8,
    backgroundColor: active ? (small ? "#ffffff10" : c.accent) : "transparent",
  };
}

function labelStyle(active: boolean, c: PluginSurfaceProps["theme"]["colors"], small = false) {
  return {
    fontSize: small ? 12 : 14,
    fontWeight: active ? "600" : "400",
    color: active ? (small ? c.foreground : c.accentForeground) : c.foregroundMuted,
  } as const;
}

function MainSurfaceInner(props: PluginSurfaceProps) {
  const styles = useDashStyles(props);
  const c = props.theme.colors;
  const [topTab, setTopTab] = useState<TopTab>("dashboard");
  const [dashTab, setDashTab] = useState<DashTabId>("overview");
  const [serverTab, setServerTab] = useState<ServerTab>("nodes");
  const [node, setNode] = useState("local");

  const fetchCapabilities = useRpc(getCapabilitiesRpc);
  const capabilitiesQ = useQuery({
    queryKey: ["ph-capabilities"],
    queryFn: () => fetchCapabilities({}),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const capabilities = capabilitiesQ.data ?? FALLBACK_CAPABILITIES;

  const fetchNodes = useRpc(listNodesRpc);
  const nodesQ = useQuery({
    queryKey: ["ph-nodes"],
    queryFn: () => fetchNodes({}),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const nodes = nodesQ.data?.nodes ?? [];
  const activeNode = nodes.some((item) => item.id === node) ? node : (nodes[0]?.id ?? "local");

  const serverAvailable =
    capabilities.systemMonitor || capabilities.guard || capabilities.dataSecurity;
  const visibleTopTabs = TOP_TABS.filter((tab) => {
    if (tab.id === "server") return serverAvailable;
    if (tab.id === "news") return capabilities.news;
    return true;
  });
  const activeTopTab = visibleTopTabs.some((tab) => tab.id === topTab) ? topTab : "dashboard";

  const visibleServerTabs = SERVER_TABS.filter((tab) => {
    if (tab.id === "nodes") return capabilities.guard || capabilities.dataSecurity;
    if (tab.id === "system") return capabilities.systemMonitor;
    if (tab.id === "guard") return capabilities.guard;
    if (tab.id === "data") return capabilities.dataSecurity;
    return false;
  });
  const activeServerTab = visibleServerTabs.some((tab) => tab.id === serverTab)
    ? serverTab
    : (visibleServerTabs[0]?.id ?? "nodes");

  return (
    <View style={styles.screen}>
      {capabilities.demo ? (
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            backgroundColor: c.statusWarning ?? "#f59e0b22",
          }}
        >
          <Text style={{ color: c.foreground, fontSize: 11 }}>
            Demo mode is on. Every panel shows sample data; turn it off in Settings &gt; Plugins.
          </Text>
        </View>
      ) : null}

      {/* Top-level tab bar */}
      <View
        style={{
          flexDirection: "row",
          paddingHorizontal: 8,
          paddingVertical: 4,
          backgroundColor: c.surface1 ?? c.surface0,
          borderBottomWidth: 1,
          borderBottomColor: c.border ?? "#ffffff10",
          gap: 2,
        }}
      >
        {visibleTopTabs.map((tab) => {
          const active = activeTopTab === tab.id;
          return (
            <Pressable key={tab.id} onPress={() => setTopTab(tab.id)} style={tabStyle(active, c)}>
              <Text style={labelStyle(active, c)}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Content area */}
      <View style={{ flex: 1 }}>
        {activeTopTab === "dashboard" && (
          <View style={{ flex: 1 }}>
            <View
              style={{
                flexDirection: "row",
                paddingHorizontal: 8,
                paddingVertical: 4,
                backgroundColor: c.surface0,
                borderBottomWidth: 1,
                borderBottomColor: c.border ?? "#ffffff10",
                gap: 2,
              }}
            >
              {DASH_TABS.map((tab) => {
                const active = dashTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => setDashTab(tab.id)}
                    style={tabStyle(active, c, true)}
                  >
                    <Text style={labelStyle(active, c, true)}>{tab.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flex: 1 }}>
              {dashTab === "overview" && <Overview {...props} onNavigate={setDashTab} />}
              {dashTab === "workspaces" && <Workspaces {...props} />}
              {dashTab === "current" && <CurrentTasks {...props} />}
              {dashTab === "team" && <TeamTasks {...props} />}
              {dashTab === "archived" && <ArchivedTasks {...props} />}
            </View>
          </View>
        )}

        {activeTopTab === "server" && (
          <View style={{ flex: 1 }}>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                paddingHorizontal: 8,
                paddingVertical: 4,
                backgroundColor: c.surface0,
                borderBottomWidth: 1,
                borderBottomColor: c.border ?? "#ffffff10",
                gap: 2,
              }}
            >
              {visibleServerTabs.map((tab) => {
                const active = activeServerTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => setServerTab(tab.id)}
                    style={tabStyle(active, c, true)}
                  >
                    <Text style={labelStyle(active, c, true)}>{tab.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {activeServerTab !== "nodes" && (
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  backgroundColor: c.surface0,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border ?? "#ffffff10",
                }}
              >
                {nodes.length === 0 ? (
                  <Text style={{ color: c.foregroundMuted, fontSize: 11, paddingHorizontal: 4 }}>
                    Loading nodes…
                  </Text>
                ) : (
                  nodes.map((item) => {
                    const active = item.id === activeNode;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => setNode(item.id)}
                        style={{
                          paddingVertical: 4,
                          paddingHorizontal: 10,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: active ? c.accent : (c.border ?? "#ffffff20"),
                          backgroundColor: active ? c.accent : "transparent",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "700",
                            color: active ? c.accentForeground : c.foregroundMuted,
                          }}
                        >
                          {item.name}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </View>
            )}

            <View style={{ flex: 1 }}>
              {activeServerTab === "nodes" && (
                <NodesOverview
                  {...props}
                  onSelect={(id) => {
                    setNode(id);
                    setServerTab("guard");
                  }}
                />
              )}
              {activeServerTab === "system" && <SystemMonitor {...props} node={activeNode} />}
              {activeServerTab === "guard" && <Firewall {...props} node={activeNode} />}
              {activeServerTab === "data" && <DataSecurity {...props} node={activeNode} />}
            </View>
          </View>
        )}

        {activeTopTab === "news" && (
          <View style={{ flex: 1 }}>
            <AihotNews {...props} />
          </View>
        )}
      </View>
    </View>
  );
}

export function MainSurface(props: PluginSurfaceProps) {
  return (
    <I18nProvider>
      <MainSurfaceInner {...props} />
    </I18nProvider>
  );
}
