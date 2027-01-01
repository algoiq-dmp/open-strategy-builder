import { describe, it, expect, vi } from 'vitest';
import { ExternalAuthType } from '@prisma/client';
import { ProviderAdapterRouter } from '../modules/external-source/provider-adapter.router';
import { ProviderContext } from '../modules/external-source/provider-adapters/provider-adapter';
import { validateProviderSettings } from '../modules/external-source/provider-settings';

function context(settings: Record<string, unknown>): ProviderContext {
  return {
    sourceId: 'source-1',
    provider: 'AALAP',
    baseUrl: 'http://aalap.local:1120',
    authType: ExternalAuthType.JWT_LOGIN,
    clientId: null,
    username: null,
    credentials: {},
    settings: settings as any,
  };
}

function adapterSpy(name: string) {
  return {
    provider: name,
    testConnection: vi.fn(async () => ({ ok: true, message: name, checkedAt: '' })),
    listStrategies: vi.fn(async () => ({ strategies: [], complete: false })),
    listSignals: vi.fn(async () => ({ signals: [], complete: false })),
    parseSignal: vi.fn(() => ({ externalStrategyId: name }) as any),
    splitWebhookPayloads: vi.fn((_ctx: ProviderContext, payload: unknown) => [payload]),
  };
}

describe('ProviderAdapterRouter', () => {
  it('uses the Aalap connector only when settings.providerProfile is AALAP', async () => {
    const generic = adapterSpy('generic');
    const aalap = adapterSpy('aalap');
    const router = new ProviderAdapterRouter(generic as any, aalap as any);

    await router.testConnection(context({ providerProfile: 'AALAP' }));
    expect(aalap.testConnection).toHaveBeenCalledTimes(1);
    expect(generic.testConnection).not.toHaveBeenCalled();

    await router.testConnection(context({ providerProfile: 'GENERIC' }));
    expect(generic.testConnection).toHaveBeenCalledTimes(1);
  });

  it('keeps routing to the generic adapter when the profile is absent, even for an AALAP-named provider', async () => {
    // A source registered before the Aalap connector existed configures generic
    // endpoints; selecting the connector merely by provider name would break it.
    const generic = adapterSpy('generic');
    const aalap = adapterSpy('aalap');
    const router = new ProviderAdapterRouter(generic as any, aalap as any);

    await router.listStrategies(context({ endpoints: { listStrategies: { path: '/strategies' } } }));

    expect(generic.listStrategies).toHaveBeenCalledTimes(1);
    expect(aalap.listStrategies).not.toHaveBeenCalled();
  });

  it('routes every operation, including webhook splitting, to the selected adapter', async () => {
    const generic = adapterSpy('generic');
    const aalap = adapterSpy('aalap');
    const router = new ProviderAdapterRouter(generic as any, aalap as any);
    const ctx = context({ providerProfile: 'AALAP' });

    await router.listStrategies(ctx);
    await router.listSignals(ctx);
    router.parseSignal(ctx, { payload: 1 });
    router.splitWebhookPayloads(ctx, { action: 'STRATEGY_ENTRY', data: [] });

    expect(aalap.listStrategies).toHaveBeenCalled();
    expect(aalap.listSignals).toHaveBeenCalled();
    expect(aalap.parseSignal).toHaveBeenCalled();
    expect(aalap.splitWebhookPayloads).toHaveBeenCalled();
    expect(generic.listStrategies).not.toHaveBeenCalled();
    expect(generic.splitWebhookPayloads).not.toHaveBeenCalled();
  });
});

describe('validateProviderSettings — Sprint 23A fields', () => {
  it('accepts an Aalap profile with its connector options', () => {
    expect(
      validateProviderSettings({
        providerProfile: 'AALAP',
        aalap: { bypassHeader: 'x-bypass', userAgent: 'agent/1.0', signalDate: '2026-12-14', pollClosedCalls: true },
        webhook: { mode: 'SHARED_SECRET', secretHeader: 'x-webhook-secret' },
      }),
    ).toEqual([]);
  });

  it('rejects an unknown provider profile', () => {
    expect(validateProviderSettings({ providerProfile: 'ZERODHA' })).toContain('providerProfile must be GENERIC or AALAP');
  });

  it('rejects a malformed signal date and non-boolean poll flag', () => {
    const errors = validateProviderSettings({
      providerProfile: 'AALAP',
      aalap: { signalDate: '14-12-2026', pollClosedCalls: 'yes' },
    });
    expect(errors).toContain('aalap.signalDate must be formatted YYYY-MM-DD');
    expect(errors).toContain('aalap.pollClosedCalls must be a boolean');
  });

  it('rejects an unknown webhook mode', () => {
    expect(validateProviderSettings({ webhook: { mode: 'BASIC' } })).toContain('webhook.mode must be HMAC or SHARED_SECRET');
  });
});
