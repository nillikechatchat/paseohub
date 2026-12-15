// AI news is optional. The panel is hidden unless settings provide a base URL,
// so the plugin never calls a third-party endpoint the user did not configure.

import { getConfig } from "./config";
import { demoNewsDaily, demoNewsHotTopics, demoNewsLatest } from "./demo";

const CACHE_TTL = 60_000;

type CacheEntry = { t: number; data: unknown };
const cache = new Map<string, CacheEntry>();

async function aihotGet<T>(path: string): Promise<T> {
  const config = getConfig();
  const base = config.news.baseUrl;
  if (!base) throw new Error("AI news is not configured. Set a news API base URL in Paseo Hub settings.");

  const key = `${base}${path}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.t < CACHE_TTL) return hit.data as T;

  const actor = config.news.actor;
  const userAgent = `paseo-hub/0.2${actor ? ` aihot-actor/${actor}` : ""}`;
  const response = await fetch(`${base}${path}`, {
    headers: { "User-Agent": userAgent, Accept: "application/json" },
  });
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    throw new Error(`AI news is rate limited. Retry after ${retryAfter ?? "60"}s.`);
  }
  if (!response.ok) throw new Error(`AI news request failed: ${response.status}`);

  const data = (await response.json()) as T;
  cache.set(key, { t: now, data });
  return data;
}

// v1 raw field types
type V1Item = {
  id: string; title: string; summary?: string;
  source?: { name?: string };
  links?: { aihot?: string; original?: string };
  publishedAt?: string; category?: string;
  score?: number | null; selected?: boolean; reason?: string;
};
type V1ItemsResp = { items?: V1Item[]; page?: { hasMore?: boolean; nextCursor?: string; cursor?: string; hasNext?: boolean } };
type V1HotResp = { items?: Array<{
  rank: number; title: string; source?: { name?: string };
  links?: { aihot?: string; original?: string; story?: string };
  sourceCount?: number; signalCount?: number; sourceNames?: string[]; latestAt?: string;
}> };
type V1DailyLead = string | { title?: string; leadParagraph?: string } | null;
type V1DailyResp = { report?: {
  date: string; generatedAt?: string; links?: { aihot?: string };
  lead?: V1DailyLead;
  sections?: Array<{ label: string; items?: Array<{ title: string; summary?: string }> }>;
} };

export async function fetchLatest(
  limit: number | undefined,
  cursor: string | undefined,
  category: string | undefined,
) {
  const config = getConfig();
  if (config.demoMode) return demoNewsLatest(limit);

  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString() ? `?${params.toString()}` : "";
  const response = await aihotGet<V1ItemsResp>(`/api/v1/items${qs}`);
  const items = (response.items ?? []).map((item) => ({
    id: item.id,
    title: item.title,
    summary: item.summary,
    sourceName: item.source?.name,
    originalUrl: item.links?.original,
    aihotUrl: item.links?.aihot,
    publishedAt: item.publishedAt,
    category: item.category,
    score: item.score ?? null,
    selected: item.selected,
    reason: item.reason,
  }));
  const lim = limit ?? 20;
  const page = response.page ?? {};
  const nextCursor = page.nextCursor ?? page.cursor ?? null;
  const hasMore = items.length <= lim && !!(page.hasMore ?? page.hasNext);
  return { items: items.slice(0, lim), cursor: nextCursor, hasMore };
}

export async function fetchHotTopics() {
  const config = getConfig();
  if (config.demoMode) return demoNewsHotTopics();

  const response = await aihotGet<V1HotResp>(`/api/v1/hot-topics`);
  const items = (response.items ?? []).map((topic) => ({
    rank: topic.rank,
    title: topic.title,
    sourceName: topic.source?.name,
    originalUrl: topic.links?.original,
    aihotUrl: topic.links?.aihot,
    storyUrl: topic.links?.story,
    sourceCount: topic.sourceCount,
    signalCount: topic.signalCount,
    sourceNames: topic.sourceNames,
    latestAt: topic.latestAt,
  }));
  return { items };
}

export async function fetchDailyLatest() {
  const config = getConfig();
  if (config.demoMode) return demoNewsDaily();

  const response = await aihotGet<V1DailyResp>(`/api/v1/dailies/latest`);
  const report = response.report;
  if (!report) throw new Error("The daily briefing is not available.");
  // lead used to be a plain string; the current API returns { title, leadParagraph }.
  const lead = report.lead && typeof report.lead === "object" ? report.lead : null;
  return {
    date: report.date,
    generatedAt: report.generatedAt,
    aihotUrl: report.links?.aihot,
    lead: lead ? (lead.title ?? null) : ((report.lead as string | null | undefined) ?? null),
    leadParagraph: lead?.leadParagraph ?? null,
    sections: (report.sections ?? []).map((section) => ({
      label: section.label,
      items: (section.items ?? []).map((item) => ({
        title: item.title,
        summary: item.summary,
      })),
    })),
  };
}
