import { Injectable } from '@nestjs/common';
import {
  ProviderAdapter,
  ProviderCatalogResult,
  ProviderConnectionResult,
  ProviderContext,
  ProviderSignalEnvelope,
} from './provider-adapters/provider-adapter';
import { AalapProviderAdapter } from './provider-adapters/aalap-provider-adapter';
import { HttpProviderAdapter } from './provider-adapters/http-provider-adapter';

/**
 * Sprint 23A — chooses the adapter for a connection.
 *
 * Selection is explicit: `settings.providerProfile === 'AALAP'` uses the Aalap
 * connector. Everything else uses the declarative HTTP adapter, unchanged, so a
 * connection registered before the Aalap connector existed keeps working exactly
 * as it did (the Sprint 22 integration suite registers a source with provider
 * `AALAP` and generic endpoints — it must stay on the generic adapter).
 */
@Injectable()
export class ProviderAdapterRouter implements ProviderAdapter {
  readonly provider = 'ROUTER';

  constructor(
    private readonly generic: HttpProviderAdapter,
    private readonly aalap: AalapProviderAdapter,
  ) {}

  private forContext(ctx: ProviderContext): ProviderAdapter {
    return ctx.settings?.providerProfile === 'AALAP' ? this.aalap : this.generic;
  }

  testConnection(ctx: ProviderContext): Promise<ProviderConnectionResult> {
    return this.forContext(ctx).testConnection(ctx);
  }

  listStrategies(ctx: ProviderContext): Promise<ProviderCatalogResult> {
    return this.forContext(ctx).listStrategies(ctx);
  }

  listSignals(ctx: ProviderContext): Promise<{ signals: unknown[]; complete: boolean }> {
    return this.forContext(ctx).listSignals(ctx);
  }

  parseSignal(ctx: ProviderContext, payload: unknown): ProviderSignalEnvelope {
    return this.forContext(ctx).parseSignal(ctx, payload);
  }

  splitWebhookPayloads(ctx: ProviderContext, payload: unknown): unknown[] {
    const adapter = this.forContext(ctx);
    return adapter.splitWebhookPayloads(ctx, payload);
  }
}
