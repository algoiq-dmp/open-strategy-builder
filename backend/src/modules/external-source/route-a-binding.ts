import { readProviderSettings } from './provider-settings';
import type {
  ProviderRouteAExecutionDefaults,
  ProviderRouteASettings,
} from './provider-adapters/provider-adapter';

/**
 * Resolves the non-secret Route A binding stored on an external source's
 * `settings.routeA`. Defaults are deterministic and never invent a real
 * source: `sourceId` defaults to the connection id, Aalap profile defaults to
 * `AALAP_CALL`, and everything else remains empty/blocked until configured.
 */
export interface ResolvedRouteABinding {
  enabled: boolean;
  sourceId: string;
  sourceType: string;
  ownerSubLogin: string;
  strategyAllowlist: string[];
  paperTestSource: boolean;
  pollingEnabled: boolean;
  executionDefaults: ProviderRouteAExecutionDefaults;
}

export function resolveRouteABinding(source: {
  id: string;
  provider?: string | null;
  settings?: unknown;
}): ResolvedRouteABinding {
  const settings = readProviderSettings(source.settings);
  const routeA: ProviderRouteASettings = settings.routeA ?? {};
  const provider = String(source.provider ?? '').toUpperCase();
  const profile = String(settings.providerProfile ?? '').toUpperCase();
  const sourceId = String(routeA.sourceId ?? '').trim() || String(source.id);
  const configuredType = String(routeA.sourceType ?? '').trim().toUpperCase();
  const sourceType = configuredType || (provider === 'AALAP' || profile === 'AALAP' ? 'AALAP_CALL' : 'OTHER');
  const ownerRaw = String(routeA.ownerSubLogin ?? '').trim().toUpperCase();
  const ownerSubLogin = /^K[0-9]{2}-[0-9]{2}$/.test(ownerRaw) ? ownerRaw : '';
  const allowlist = Array.isArray(routeA.strategyAllowlist)
    ? routeA.strategyAllowlist.map((item) => String(item).trim()).filter(Boolean)
    : [];
  const defaults = routeA.executionDefaults ?? {};
  const executionDefaults: ProviderRouteAExecutionDefaults = {
    ...(defaults.orderType ? { orderType: String(defaults.orderType).trim().toUpperCase() as any } : {}),
    ...(defaults.product ? { product: String(defaults.product).trim().toUpperCase() as any } : {}),
    ...(defaults.validity ? { validity: String(defaults.validity).trim().toUpperCase() as any } : {}),
    ...(defaults.exchange ? { exchange: String(defaults.exchange).trim().toUpperCase() as any } : {}),
    ...(defaults.segment ? { segment: String(defaults.segment).trim().toUpperCase() as any } : {}),
  };
  return {
    enabled: routeA.enabled === true,
    sourceId,
    sourceType,
    ownerSubLogin,
    strategyAllowlist: allowlist,
    paperTestSource: routeA.paperTestSource === true,
    pollingEnabled: routeA.pollingEnabled === true,
    executionDefaults,
  };
}
