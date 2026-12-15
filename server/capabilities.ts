import { getConfig } from "./config";
import { loadNodes } from "./nodes";
import type { Capabilities } from "../shared/rpc";

/**
 * Tells the app which panels are worth showing. A panel that cannot work on
 * this host is hidden, not rendered as an empty page with an error.
 */
export async function getCapabilities(): Promise<Capabilities> {
  const config = getConfig();
  const platform = process.platform;
  const systemMonitor = config.demoMode || platform === "linux" || platform === "darwin";

  let guard = config.demoMode;
  if (!guard) {
    const nodes = await loadNodes(config);
    guard = nodes.some((node) => node.provider !== "none");
  }

  const news = config.demoMode || Boolean(config.news.baseUrl);

  return {
    platform,
    language: config.language,
    demo: config.demoMode,
    dashboard: true,
    news,
    newsReason: news
      ? undefined
      : "Set a news API base URL in Paseo Hub settings to enable the news panel.",
    systemMonitor,
    systemMonitorReason: systemMonitor
      ? undefined
      : `The system monitor supports Linux and macOS, not ${platform}.`,
    guard,
    guardReason: guard
      ? undefined
      : "No guard provider is configured. Add one in settings, or turn on demo mode.",
    dataSecurity: guard,
  };
}
