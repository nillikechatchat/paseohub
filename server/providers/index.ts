import type { GuardProvider } from "./types";
import { noneProvider } from "./none";
import { zzguardProvider } from "./zzguard";

export function getProvider(id: string | undefined): GuardProvider {
  switch (id) {
    case "zzguard":
      return zzguardProvider;
    default:
      return noneProvider;
  }
}

export type { GuardProvider, GuardProviderContext, ProviderDetection } from "./types";
