// Lightweight UI translation.
//
// The existing UI is written with Chinese source strings. Wrapping React
// Native's Text once keeps every panel translated without touching each
// string, and the dictionary stays easy to extend.

import { useSettings } from "@getpaseo/plugin/client";
import React, { createContext, useContext } from "react";
import { Text as RNText, type TextProps } from "react-native";

import { DEFAULT_LANGUAGE, hubSettings, type Language } from "../../shared/settings";

const EN: Record<string, string> = {
  "📊 工作台": "📊 Dashboard",
  "🛡️ 服务器": "🛡️ Server",
  "📰 AI 新闻": "📰 AI News",
  "概览": "Overview",
  "工作区": "Workspaces",
  "当前任务": "Current tasks",
  "团队任务": "Team tasks",
  "归档": "Archived",
  "节点总览": "Nodes",
  "系统监控": "System",
  "防火墙": "Firewall",
  "数据安全": "Data security",
  "纳管节点": "Nodes",
  "黑名单总数": "Total bans",
  "24h 攻击事件": "24h attack events",
  "所有可达节点": "All reachable nodes",
  "节点": "Nodes",
  "加载节点状态…": "Loading node status…",
  "查看 →": "View →",
  "状态不可用": "Status unavailable",
  "运行中": "Running",
  "已停止": "Stopped",
  "黑名单": "Blacklist",
  "24h 事件": "24h events",
  "运行时长": "Uptime",
  "⚠️ DB 与 ipset 数量不一致": "⚠️ Database and ipset counts differ",
  "dry-run 模式,不会真正封禁": "Dry-run mode: nothing is actually banned",
  "服务状态": "Service",
  "黑名单 IP": "Blacklist IPs",
  "✓ 同步": "✓ In sync",
  "⚠️ 不同步": "⚠️ Out of sync",
  "dry-run 模式": "Dry-run mode",
  "自动封禁中": "Auto-ban active",
  "手动操作(永久封禁)": "Manual action (permanent ban)",
  "IP 地址": "IP address",
  "封禁": "Ban",
  "解封": "Unban",
  "24h Top 攻击者": "Top attackers (24h)",
  "黑名单(最近 50 条)": "Blacklist (latest 50)",
  "最近攻击事件": "Recent attack events",
  "加载防火墙状态…": "Loading firewall status…",
  "加载系统指标…": "Loading system metrics…",
  "负载 (1/5/15min)": "Load (1/5/15m)",
  "内存": "Memory",
  "开机时长": "Uptime",
  "MB": "MB",
  "未用": "Unused",
  "无 swap": "No swap",
  "正常": "Normal",
  "过载": "Overloaded",
  "内核压力 (PSI avg10)": "Kernel pressure (PSI avg10)",
  "磁盘打满": "Disk saturated",
  "换页压力": "Swap pressure",
  "磁盘": "Disks",
  "Agent 运行时进程": "Agent runtime processes",
  "无 agent 运行时进程": "No agent runtime processes",
  "Top 进程 (CPU)": "Top processes (CPU)",
  "⚠️ 堆积": "⚠️ Piling up",
  "数据安全事件": "Data security events",
  "个人身份信息": "PII",
  "金融数据": "Financial",
  "凭证/凭据": "Credentials",
  "密钥/Token": "Secrets / tokens",
  "配置泄露": "Config leaks",
  "文件篡改": "File integrity",
  "权限变更": "Permission changes",
  "敏感访问": "Sensitive access",
  "加载数据安全状态…": "Loading data security status…",
  "最近数据安全事件": "Recent data security events",
  "暂无数据安全事件": "No data security events",
  "全部": "All",
  "最新": "Latest",
  "热点": "Hot topics",
  "日报": "Daily briefing",
  "加载中…": "Loading…",
  "暂无内容": "Nothing here yet",
  "暂无匹配的任务": "No matching tasks",
  "暂无定时任务。用 paseo schedule create 创建。": "No schedules. Create one with paseo schedule create.",
  "暂无归档任务": "No archived tasks",
  "暂无活跃工作区": "No active workspaces",
  "🎉 暂无需要处理的任务": "🎉 Nothing needs attention",
  "活跃工作区": "Active workspaces",
  "需处理": "Needs attention",
  "需输入": "Needs input",
  "待处理": "Pending",
  "待授权": "Awaiting approval",
  "启动中": "Starting",
  "空闲": "Idle",
  "完成": "Done",
  "已完成": "Completed",
  "失败": "Failed",
  "出错": "Error",
  "已暂停": "Paused",
  "已结束": "Ended",
  "已归档": "Archived",
  "归档中…": "Archiving…",
  "暂停": "Pause",
  "恢复": "Resume",
  "删除": "Delete",
  "运行": "Run",
  "确认?": "Confirm?",
  "确认删除?": "Delete?",
  "确认归档": "Archive",
  "确认归档?": "Archive?",
  "搜索任务标题…": "Search task titles…",
  "搜索归档任务…": "Search archived tasks…",
  "定时任务": "Schedules",
  "模型": "Model",
  "目录": "Directory",
  "本地检出": "Local checkout",
  "刚刚": "just now",
  "即将": "soon",
  "无": "None",
  "技巧": "Tips",
  "产品": "Products",
  "行业": "Industry",
  "论文": "Papers",
  "错误": "Error",
  "泄露分类": "Leak categories",
  "文件完整性": "File integrity",
  "内容篡改": "Content changes",
  "最近数据事件": "Recent data events",
  "核": "cores",
  "可用": "available",
  "个进程": "processes",
  "条": "items",
  "次": "events",
};

const PATTERNS: Array<[RegExp, string]> = [
  [/^(\d+)天(\d+)时$/, "$1d $2h"],
  [/^(\d+)时(\d+)分$/, "$1h $2m"],
  [/^(\d+)分$/, "$1m"],
  [/^(\d+) 个 zzguard 运行中$/, "$1 running"],
  [/^(\d+) 个进程 · (\d+)MB$/, "$1 processes · $2MB"],
  [/^(\d+) 个进程 · (\d+)MB ⚠️ 堆积$/, "$1 processes · $2MB ⚠️ piling up"],
  [/^(\d+) 次 · sev(\d+)$/, "$1 hits · sev$2"],
  [/^(\d+) 个 D 状态进程\(IO 阻塞\)$/, "$1 processes in D state (IO blocked)"],
  [/^ipset (\d+) 条$/, "ipset $1 entries"],
  [/^错误: (.*)$/, "Error: $1"],
  [/^节点连接失败: (.*)$/, "Node connection failed: $1"],
  [/^(\d+) 天前$/, "$1 days ago"],
  [/^(\d+) 小时前$/, "$1 hours ago"],
  [/^(\d+) 分钟前$/, "$1 minutes ago"],
  [/^(\d+) 条$/, "$1 items"],
  [/^(\d+) 次$/, "$1 events"],
  [/^24h (\d+) 条$/, "24h $1 items"],
];

export function translateText(text: string, language: Language): string {
  if (language === "zh" || !text.trim()) return text;
  const trimmed = text.trim();
  const start = text.indexOf(trimmed);
  const leading = text.slice(0, start);
  const trailing = text.slice(start + trimmed.length);
  let translated = EN[trimmed];
  if (!translated && trimmed.length < 80) {
    for (const [pattern, replacement] of PATTERNS) {
      if (pattern.test(trimmed)) {
        translated = trimmed.replace(pattern, replacement);
        break;
      }
    }
  }
  return translated ? `${leading}${translated}${trailing}` : text;
}

function translateChildren(children: React.ReactNode, language: Language): React.ReactNode {
  if (typeof children === "string") return translateText(children, language);
  if (Array.isArray(children)) {
    return children.map((child) => translateChildren(child, language));
  }
  return children;
}

const LanguageContext = createContext<Language>(DEFAULT_LANGUAGE);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const settings = useSettings(hubSettings);
  const language =
    settings.status === "ready" && settings.values.language
      ? settings.values.language
      : DEFAULT_LANGUAGE;
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): Language {
  return useContext(LanguageContext);
}

export function useT() {
  const language = useLanguage();
  return (text: string) => translateText(text, language);
}

/** Drop-in Text that translates string children. */
export function Text(props: TextProps) {
  const language = useLanguage();
  return <RNText {...props}>{translateChildren(props.children, language)}</RNText>;
}
