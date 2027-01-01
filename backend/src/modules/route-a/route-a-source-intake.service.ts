import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { CredentialVaultService } from '../external-source/credential-vault.service';
import { ExternalMappingService } from '../external-source/external-mapping.service';
import { ProviderAdapterRouter } from '../external-source/provider-adapter.router';
import { ProviderContextService } from '../external-source/provider-context.service';
import { validateProviderSettings } from '../external-source/provider-settings';
import { resolveRouteABinding, type ResolvedRouteABinding } from '../external-source/route-a-binding';
import { validateRiskConfig } from '../external-source/risk-config';
import { isIpAllowed } from '../external-source/url-safety';
import type {
  ProviderContext,
  ProviderSignalEnvelope,
} from '../external-source/provider-adapters/provider-adapter';
import { canonicalJson, sha256Hex } from '../../common/canonical-strategy/canonical-strategy';
import {
  assertRouteAConfigOrThrow,
  loadRouteAConfig,
  type RouteAConfig,
} from './route-a.config';
import { RouteASignalProducerService } from './route-a-signal-producer.service';
import {
  ROUTE_A_SIGNAL_EXCHANGES,
  ROUTE_A_SIGNAL_ORDER_TYPES,
  ROUTE_A_SIGNAL_PRODUCTS,
  ROUTE_A_SIGNAL_SEGMENTS,
  ROUTE_A_SIGNAL_VALIDITIES,
  normalizeRouteASignalToken,
  type RouteASignalPayload,
} from './route-a-signal.contract';

export interface RouteASourceIntakeResult {
  eventId: string;
  eventKey: string;
  status: string;
  duplicate: boolean;
  reasonCode: string | null;
  reasonMessage: string | null;
  externalStrategyId: string | null;
  externalTradeReferenceId: string | null;
  direction: string | null;
  strategyId: string | null;
  signalId: string | null;
  outboxId: string | null;
}

export interface RouteASourceIntakeSummary {
  sourceId: string;
  provider: string;
  origin: 'WEBHOOK' | 'POLL' | 'REPLAY';
  received: number;
  duplicate: number;
  emitted: number;
  held: number;
  results: RouteASourceIntakeResult[];
}

const SECRET_KEY_PATTERN =
  /(secret|password|passwd|apikey|api[_-]?key|credential|x-?bypass|cookie|authorization|access[_-]?token|refresh[_-]?token)/i;

export function sanitizeSourcePayload(value: unknown, depth = 0): any {
  if (depth > 8) return null;
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > 4000 ? `${value.slice(0, 4000)}...[truncated]` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 200).map((item) => sanitizeSourcePayload(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_PATTERN.test(key)) continue;
      out[key] = sanitizeSourcePayload(child, depth + 1);
    }
    return out;
  }
  return null;
}

function getHeader(headers: Record<string, unknown>, name: string): string | null {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers || {})) {
    if (key.toLowerCase() !== wanted) continue;
    const raw = Array.isArray(value) ? value[0] : value;
    return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
  }
  return null;
}

function normalizeExchange(raw: unknown, fallback?: string): 'NSE' | 'BSE' | null {
  const v = String(raw ?? '').trim().toUpperCase();
  if (v === 'NSE' || v === 'NFO') return 'NSE';
  if (v === 'BSE' || v === 'BFO') return 'BSE';
  const fb = String(fallback ?? '').trim().toUpperCase();
  if (fb === 'NSE' || fb === 'BSE') return fb as 'NSE' | 'BSE';
  return null;
}

function normalizeFromSet<T extends string>(raw: unknown, allowed: readonly T[], fallback?: string): T | null {
  const value = String(raw ?? '').trim().toUpperCase();
  if ((allowed as readonly string[]).includes(value)) return value as T;
  const fb = String(fallback ?? '').trim().toUpperCase();
  if ((allowed as readonly string[]).includes(fb)) return fb as T;
  return null;
}

const MAX_SOURCE_SIGNAL_QUANTITY = 2147483647;

/** Strict positive whole-number quantity (matches Kuber Alpha int32 quantity contract). */
function parsePositiveIntegerQuantity(value: unknown): number | null {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value <= 0 ||
    value > MAX_SOURCE_SIGNAL_QUANTITY
  ) {
    return null;
  }
  return value;
}

/**
 * Optional non-negative finite price/trigger price from a provider envelope.
 * A field that is present but not a finite non-negative number is rejected
 * (never silently ignored or replaced with another value).
 */
function readOptionalPrice(
  value: unknown,
  field: string,
  missing: string[],
): number | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    missing.push(field);
    return undefined;
  }
  return value;
}

export function buildRouteASignalFromEnvelope(
  envelope: ProviderSignalEnvelope,
  binding: ResolvedRouteABinding,
): { ok: true; signal: RouteASignalPayload; signalType: 'ENTRY' | 'EXIT' } | { ok: false; missing: string[] } {
  const direction = String(envelope.direction ?? '').trim().toUpperCase();
  const missing: string[] = [];
  let signalType: 'ENTRY' | 'EXIT' | null = null;
  if (direction === 'ENTRY') signalType = 'ENTRY';
  else if (direction === 'EXIT') signalType = 'EXIT';
  else missing.push('signalType');

  const leg = Array.isArray(envelope.legs) ? envelope.legs[0] : undefined;
  if (!leg) {
    missing.push('signal.leg');
    return { ok: false, missing };
  }
  const side = normalizeFromSet(leg.action, ['BUY', 'SELL'] as const);
  if (!side) missing.push('signal.side');
  const symbol = String(envelope.instrument ?? '').trim();
  if (!symbol || symbol.length > 64) missing.push('signal.symbol');
  // Main Kuber Alpha ParseToken requires a positive Int64 numeric token; normalise
  // provider-supplied numeric strings to canonical digits and hold non-numeric tokens
  // at intake (never invent/convert an instrument symbol into a token).
  const token = normalizeRouteASignalToken(leg.instrumentToken) ?? '';
  if (!token) missing.push('signal.token');
  let quantity: number | null = null;
  if (leg.quantity !== null && leg.quantity !== undefined) {
    // Provider supplied an explicit quantity: it must already be a positive integer.
    quantity = parsePositiveIntegerQuantity(leg.quantity);
    if (quantity === null) missing.push('signal.quantity');
  } else if (leg.lots !== null && leg.lots !== undefined) {
    if (parsePositiveIntegerQuantity(leg.lots) === null) {
      missing.push('signal.quantity');
    } else if (leg.lotSize !== null && leg.lotSize !== undefined) {
      if (parsePositiveIntegerQuantity(leg.lotSize) === null) {
        missing.push('signal.quantity');
      } else {
        quantity = parsePositiveIntegerQuantity((leg.lots as number) * (leg.lotSize as number));
        if (quantity === null) missing.push('signal.quantity');
      }
    }
  }
  if (quantity === null && (leg.quantity === null || leg.quantity === undefined) &&
      (leg.lots === null || leg.lots === undefined)) {
    if (envelope.quantity !== null && envelope.quantity !== undefined) {
      quantity = parsePositiveIntegerQuantity(envelope.quantity);
      if (quantity === null) missing.push('signal.quantity');
    }
  }
  if (quantity === null) missing.push('signal.quantity');
  const exchange = normalizeExchange(envelope.exchange, binding.executionDefaults.exchange);
  if (!exchange) missing.push('signal.exchange');
  const segment = normalizeFromSet(
    envelope.segment,
    ROUTE_A_SIGNAL_SEGMENTS,
    binding.executionDefaults.segment,
  );
  if (!segment) missing.push('signal.segment');
  const orderType = normalizeFromSet(
    leg.orderType,
    ROUTE_A_SIGNAL_ORDER_TYPES,
    binding.executionDefaults.orderType,
  );
  if (!orderType) missing.push('signal.orderType');
  const product = normalizeFromSet(binding.executionDefaults.product, ROUTE_A_SIGNAL_PRODUCTS);
  if (!product) missing.push('signal.product');
  const validity = normalizeFromSet(binding.executionDefaults.validity, ROUTE_A_SIGNAL_VALIDITIES);
  if (!validity) missing.push('signal.validity');

  // Price/trigger price fields are parsed before the missing-field return so an
  // invalid supplied value is reported and never silently dropped.
  const price = readOptionalPrice(leg.limitPrice, 'signal.price', missing);
  const triggerPrice = readOptionalPrice(leg.triggerPrice, 'signal.triggerPrice', missing);
  if (missing.length > 0 || !signalType || !side || !exchange || !segment || !orderType || !product || !validity || !quantity) {
    return { ok: false, missing: Array.from(new Set(missing)) };
  }
  // Kuber Alpha requires price > 0 for LIMIT/SL and triggerPrice > 0 for SL/SL-M;
  // never invent a price/trigger from spot or another field.
  const orderRuleMissing: string[] = [];
  if ((orderType === 'LIMIT' || orderType === 'SL') && (price === undefined || price <= 0)) {
    orderRuleMissing.push('signal.price');
  }
  if ((orderType === 'SL' || orderType === 'SL-M') && (triggerPrice === undefined || triggerPrice <= 0)) {
    orderRuleMissing.push('signal.triggerPrice');
  }
  if (orderRuleMissing.length > 0) {
    return { ok: false, missing: Array.from(new Set([...missing, ...orderRuleMissing])) };
  }
  const legId = leg.externalLegId ? String(leg.externalLegId).slice(0, 64) : undefined;
  return {
    ok: true,
    signalType,
    signal: {
      signalType,
      side,
      exchange,
      segment,
      orderType,
      product,
      validity,
      symbol,
      token,
      quantity,
      ...(price !== undefined ? { price } : {}),
      ...(triggerPrice !== undefined ? { triggerPrice } : {}),
      ...(legId ? { legId } : {}),
    },
  };
}

/**
 * Normalized Route A source intake (Sprint 4): signed provider webhooks,
 * adapter-backed polling and replay of held events into the Sprint 2 producer.
 *
 * No direct execution; no provider endpoints invented; missing mappings,
 * risk/template or execution fields are recorded as HELD with a reason.
 */
@Injectable()
export class RouteASourceIntakeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RouteASourceIntakeService.name);
  private timer: NodeJS.Timeout | null = null;
  private polling = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly contexts: ProviderContextService,
    private readonly adapters: ProviderAdapterRouter,
    private readonly vault: CredentialVaultService,
    private readonly mappings: ExternalMappingService,
    private readonly producer: RouteASignalProducerService,
  ) {}

  private get db(): any {
    return this.prisma as any;
  }

  onModuleInit() {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.sourceIntakeEnabled) return;
    if (process.env.VITEST || process.env.NODE_ENV === 'test') return;
    if (process.env.ROUTE_A_WORKER_DISABLED === 'true' || process.env.ROUTE_A_SOURCE_POLLING_DISABLED === 'true') return;
    this.timer = setInterval(() => {
      void this.pollAllSourcesSafe();
    }, config.sourcePollIntervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async pollAllSourcesSafe() {
    if (this.polling) return;
    this.polling = true;
    try {
      await this.pollAllSources();
    } catch (error) {
      this.logger.warn(`Route A source poll tick failed: ${(error as Error)?.message || error}`);
    } finally {
      this.polling = false;
    }
  }

  private requireEnabled(): RouteAConfig {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.sourceIntakeEnabled) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_SOURCE_INTAKE_DISABLED',
        message: 'Route A source intake is disabled (ROUTE_A_SOURCE_INTAKE_ENABLED=false).',
      });
    }
    return config;
  }

  private async loadSourceContext(sourceId: string) {
    const loaded = await this.contexts.load(sourceId);
    const binding = resolveRouteABinding(loaded.source);
    return { ...loaded, binding };
  }

  private assertBindingUsable(source: any, binding: ResolvedRouteABinding): void {
    if (!source.isEnabled) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'ROUTE_A_SOURCE_DISABLED',
        message: 'The external source is disabled.',
      });
    }
    if (!binding.enabled) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'ROUTE_A_SOURCE_BINDING_DISABLED',
        message: 'Route A source binding is not enabled (settings.routeA.enabled=true required).',
      });
    }
    if (!binding.ownerSubLogin) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'ROUTE_A_SOURCE_OWNER_BINDING_REQUIRED',
        message: 'Route A source binding requires ownerSubLogin (^K[0-9]{2}-[0-9]{2}$); sources must be owner-bound.',
      });
    }
  }

  private async verifyWebhook(loaded: Awaited<ReturnType<RouteASourceIntakeService['loadSourceContext']>>, headers: Record<string, unknown>, rawBody: Buffer, remoteIp?: string | null): Promise<void> {
    const settings = loaded.settings ?? {};
    const webhook = settings.webhook ?? {};
    const secret = String(loaded.credentials?.webhookSecret ?? '').trim();
    if (!secret) {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'ROUTE_A_WEBHOOK_SECRET_MISSING',
        message: 'No webhook secret is configured for this source (credentials.webhookSecret).',
      });
    }
    if (Array.isArray(webhook.allowedIps) && webhook.allowedIps.length > 0) {
      if (!isIpAllowed(remoteIp ?? null, webhook.allowedIps)) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'ROUTE_A_WEBHOOK_IP_NOT_ALLOWED',
          message: 'Webhook source IP is not in settings.webhook.allowedIps.',
        });
      }
    }
    const mode = webhook.mode ?? (settings.providerProfile === 'AALAP' || String(loaded.source.provider).toUpperCase() === 'AALAP' ? 'SHARED_SECRET' : 'HMAC');
    if (mode === 'SHARED_SECRET') {
      const headerName = webhook.secretHeader || 'x-webhook-secret';
      const provided = getHeader(headers, headerName);
      const result = this.vault.verifySharedSecret(provided, secret);
      if (!result.ok) {
        throw new UnauthorizedException({ statusCode: 401, error: 'ROUTE_A_WEBHOOK_SIGNATURE_INVALID', message: result.message, code: result.code });
      }
      if (webhook.requireTimestamp === true) {
        const tsHeader = webhook.timestampHeader || 'x-webhook-timestamp';
        const ts = getHeader(headers, tsHeader);
        const tolerance = webhook.toleranceSeconds ?? 300;
        const sent = Number(ts);
        const nowSeconds = Math.floor(Date.now() / 1000);
        const sentSeconds = sent > 1e12 ? Math.floor(sent / 1000) : sent;
        if (!ts || !Number.isFinite(sent) || Math.abs(nowSeconds - sentSeconds) > tolerance) {
          throw new UnauthorizedException({ statusCode: 401, error: 'ROUTE_A_WEBHOOK_TIMESTAMP_INVALID', message: 'Webhook timestamp is missing or outside the tolerance window.' });
        }
      }
      return;
    }
    const signatureHeader = webhook.signatureHeader || 'x-webhook-signature';
    const timestampHeader = webhook.timestampHeader || 'x-webhook-timestamp';
    const signature = getHeader(headers, signatureHeader) ?? '';
    const timestamp = getHeader(headers, timestampHeader);
    const result = this.vault.verifyWebhookSignature({
      secret,
      signature,
      timestamp,
      rawBody,
      toleranceSeconds: webhook.toleranceSeconds ?? 300,
    });
    if (!result.ok) {
      throw new UnauthorizedException({ statusCode: 401, error: 'ROUTE_A_WEBHOOK_SIGNATURE_INVALID', message: result.message, code: result.code });
    }
  }

  async ingestWebhook(
    sourceId: string,
    rawBody: string | Buffer,
    headers: Record<string, unknown> = {},
    remoteIp?: string | null,
  ): Promise<RouteASourceIntakeSummary & { duplicate: number }> {
    this.requireEnabled();
    const loaded = await this.loadSourceContext(sourceId);
    this.assertBindingUsable(loaded.source, loaded.binding);
    const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody ?? '', 'utf8');
    await this.verifyWebhook(loaded, headers, bodyBuffer, remoteIp);
    let payload: unknown;
    try {
      payload = JSON.parse(bodyBuffer.toString('utf8'));
    } catch {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_SOURCE_WEBHOOK_INVALID_JSON',
        message: 'Webhook body must be valid JSON.',
      });
    }
    return this.processPayload(loaded.source, loaded.ctx, loaded.binding, payload, 'WEBHOOK');
  }

  private async processPayload(
    source: any,
    ctx: ProviderContext,
    binding: ResolvedRouteABinding,
    payload: unknown,
    origin: 'WEBHOOK' | 'POLL' | 'REPLAY',
  ): Promise<RouteASourceIntakeSummary> {
    let parts: unknown[];
    try {
      parts = this.adapters.splitWebhookPayloads(ctx, payload);
    } catch (error) {
      throw new BadRequestException({
        statusCode: 400,
        error: (error as any)?.code || 'ROUTE_A_SOURCE_PAYLOAD_INVALID',
        message: (error as Error)?.message || 'Provider payload could not be split.',
      });
    }
    const results: RouteASourceIntakeResult[] = [];
    for (const part of parts) {
      results.push(await this.processPart(source, ctx, binding, part, origin));
    }
    return this.summarize(source, origin, results);
  }

  private summarize(source: any, origin: 'WEBHOOK' | 'POLL' | 'REPLAY', results: RouteASourceIntakeResult[]): RouteASourceIntakeSummary {
    return {
      sourceId: source.id,
      provider: source.provider,
      origin,
      received: results.length,
      duplicate: results.filter((r) => r.duplicate).length,
      emitted: results.filter((r) => r.status === 'EMITTED' && !r.duplicate).length,
      held: results.filter((r) => r.status === 'HELD').length,
      results,
    };
  }

  private eventResult(event: any, duplicate = false): RouteASourceIntakeResult {
    return {
      eventId: event.id,
      eventKey: event.eventKey,
      status: event.status,
      duplicate,
      reasonCode: event.reasonCode ?? null,
      reasonMessage: event.reasonMessage ?? null,
      externalStrategyId: event.externalStrategyId ?? null,
      externalTradeReferenceId: event.externalTradeReferenceId ?? null,
      direction: event.direction ?? null,
      strategyId: event.strategyId ?? null,
      signalId: event.signalId ?? null,
      outboxId: event.outboxId ?? null,
    };
  }

  private eventData(source: any, binding: ResolvedRouteABinding, eventKey: string, part: unknown, envelope?: ProviderSignalEnvelope) {
    return {
      sourceId: source.id,
      provider: source.provider,
      sourceType: binding.sourceType,
      eventKey,
      externalStrategyId: envelope?.externalStrategyId ?? null,
      externalTradeReferenceId: envelope?.externalTradeReferenceId ?? null,
      externalSignalId:
        envelope?.externalSignalId ??
        envelope?.externalEntrySignalId ??
        envelope?.externalExitSignalId ??
        null,
      direction: envelope?.direction ? String(envelope.direction).toUpperCase() : null,
      instrument: envelope?.instrument ?? null,
      payload: sanitizeSourcePayload(part) as any,
    };
  }

  private async createOrGetEvent(data: any): Promise<{ event: any; created: boolean }> {
    const existing = this.db.routeASourceEvent?.findUnique
      ? await this.db.routeASourceEvent.findUnique({
          where: { sourceId_eventKey: { sourceId: data.sourceId, eventKey: data.eventKey } },
        })
      : null;
    if (existing) return { event: existing, created: false };
    try {
      const created = await this.db.routeASourceEvent.create({
        data: { ...data, status: 'RECEIVED', receivedAt: new Date() },
      });
      return { event: created, created: true };
    } catch (error) {
      if ((error as any)?.code === 'P2002' && this.db.routeASourceEvent?.findUnique) {
        const raced = await this.db.routeASourceEvent.findUnique({
          where: { sourceId_eventKey: { sourceId: data.sourceId, eventKey: data.eventKey } },
        });
        if (raced) return { event: raced, created: false };
      }
      throw error;
    }
  }

  private async markEvent(eventId: string, data: Record<string, any>): Promise<any> {
    if (!this.db.routeASourceEvent?.update) return { id: eventId, ...data };
    return this.db.routeASourceEvent.update({
      where: { id: eventId },
      data: { ...data, processedAt: new Date() },
    });
  }

  private async processPart(
    source: any,
    ctx: ProviderContext,
    binding: ResolvedRouteABinding,
    part: unknown,
    origin: 'WEBHOOK' | 'POLL' | 'REPLAY',
    existingEvent?: any,
  ): Promise<RouteASourceIntakeResult> {
    let envelope: ProviderSignalEnvelope;
    try {
      envelope = this.adapters.parseSignal(ctx, part);
    } catch (error) {
      const partHash = sha256Hex(canonicalJson(part)).slice(0, 40);
      const eventKey = `parse:${partHash}`;
      const { event, created } = existingEvent
        ? { event: existingEvent, created: false }
        : await this.createOrGetEvent(this.eventData(source, binding, eventKey, part));
      if (!created && !existingEvent) return this.eventResult(event, true);
      const reasonCode = String((error as any)?.code || 'EXTERNAL-SRC-SIGNAL-INVALID').slice(0, 200);
      const updated = await this.markEvent(event.id, {
        status: 'HELD',
        reasonCode,
        reasonMessage: String((error as Error)?.message || 'Provider signal could not be parsed.').slice(0, 1000),
      });
      return this.eventResult(updated, false);
    }
    return this.processEnvelope(source, ctx, binding, envelope, part, origin, existingEvent);
  }

  private async processEnvelope(
    source: any,
    _ctx: ProviderContext,
    binding: ResolvedRouteABinding,
    envelope: ProviderSignalEnvelope,
    rawPart: unknown,
    origin: 'WEBHOOK' | 'POLL' | 'REPLAY',
    existingEvent?: any,
  ): Promise<RouteASourceIntakeResult> {
    const direction = String(envelope.direction ?? '').trim().toUpperCase();
    const providerEventId =
      envelope.externalSignalId ||
      envelope.externalEntrySignalId ||
      envelope.externalExitSignalId ||
      `part:${sha256Hex(canonicalJson(rawPart)).slice(0, 24)}`;
    const eventKey = existingEvent?.eventKey
      ? existingEvent.eventKey
      : sha256Hex(
          canonicalJson({
            sourceId: source.id,
            externalStrategyId: envelope.externalStrategyId,
            externalTradeReferenceId: envelope.externalTradeReferenceId,
            direction,
            providerEventId,
          }),
        ).slice(0, 48);
    const { event, created } = existingEvent
      ? { event: existingEvent, created: true }
      : await this.createOrGetEvent(this.eventData(source, binding, eventKey, rawPart, envelope));
    if (!created && !existingEvent) return this.eventResult(event, true);
    if (!existingEvent && event.status === 'EMITTED') return this.eventResult(event, true);

    const hold = async (reasonCode: string, reasonMessage: string) => {
      const updated = await this.markEvent(event.id, { status: 'HELD', reasonCode, reasonMessage });
      return this.eventResult(updated, false);
    };

    // Source-level strategy allowlist (when configured) is checked before mapping.
    if (
      binding.strategyAllowlist.length > 0 &&
      !binding.strategyAllowlist.includes(envelope.externalStrategyId)
    ) {
      return hold(
        'ROUTE_A_SOURCE_STRATEGY_NOT_ALLOWLISTED',
        `External strategy ${envelope.externalStrategyId} is not in the source Route A strategyAllowlist.`,
      );
    }

    const resolution = await this.mappings.resolve(source.id, envelope.externalStrategyId);
    if (resolution.status !== 'RESOLVED') {
      if (resolution.status === 'NOT_FOUND') {
        return hold(
          'ROUTE_A_SOURCE_MAPPING_NOT_FOUND',
          `No mapping/rule template is configured for ${source.provider} strategy ${envelope.externalStrategyId}.`,
        );
      }
      return hold(
        'ROUTE_A_SOURCE_MAPPING_INACTIVE',
        `Mapping/template is inactive: ${resolution.reason}.`,
      );
    }
    const template = resolution.template;
    const riskValidation = validateRiskConfig(template.riskConfig);
    if (!riskValidation.ok) {
      return hold(
        'ROUTE_A_SOURCE_TEMPLATE_RISK_INVALID',
        `Rule template ${template.templateCode} riskConfig is invalid: ${riskValidation.errors.slice(0, 3).join('; ')}`,
      );
    }
    if (!template.baseStrategyId) {
      return hold(
        'ROUTE_A_SOURCE_BASE_STRATEGY_MISSING',
        `Rule template ${template.templateCode} has no baseStrategyId; Route A requires a saved Strategy to map to canonical STR- identity.`,
      );
    }
    const built = buildRouteASignalFromEnvelope(envelope, binding);
    if (!built.ok) {
      return hold(
        'ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING',
        `Provider signal is missing execution fields: ${built.missing.join(', ')}.`,
      );
    }

    const sourceEventId = providerEventId;
    const idempotencyKey = `route-a:${binding.sourceId}:${eventKey}`;
    const reasonPrefix = binding.paperTestSource ? 'PAPER TEST SOURCE: ' : '';
    const signalReason =
      `${reasonPrefix}${source.provider} ${direction} signal for ${envelope.externalStrategyId} ` +
      `(trade ${envelope.externalTradeReferenceId}) via Route A source ${binding.sourceId}`.slice(0, 1000);
    const ruleReference =
      `${binding.paperTestSource ? 'PAPER_TEST_SOURCE:' : ''}${origin}:${source.provider}:` +
      `${envelope.externalStrategyId}:${envelope.externalTradeReferenceId}:${eventKey.slice(0, 12)}`.slice(0, 500);

    try {
      const outbox = await this.producer.enqueueFromSource({
        strategyId: template.baseStrategyId,
        sourceId: binding.sourceId,
        sourceType: binding.sourceType,
        ownerSubLogin: binding.ownerSubLogin || undefined,
        idempotencyKey,
        sourceEventId,
        signal: built.signal as Record<string, any>,
        strategyContext: { signalReason, ruleReference },
      });
      const updated = await this.markEvent(event.id, {
        status: 'EMITTED',
        reasonCode: null,
        reasonMessage: null,
        strategyId: template.baseStrategyId,
        signalId: outbox.signalId,
        outboxId: outbox.id,
      });
      return this.eventResult(updated, false);
    } catch (error) {
      const response = (error as any)?.response;
      const reasonCode = String(
        response?.error || (error as any)?.code || 'ROUTE_A_SOURCE_SIGNAL_BLOCKED',
      ).slice(0, 200);
      const detailList = Array.isArray(response?.details)
        ? response.details.map((item: unknown) => String(item)).slice(0, 8)
        : [];
      const baseMessage = String(
        response?.message || (error as Error)?.message || 'Signal was blocked by eligibility/validation.',
      );
      const reasonMessage = (detailList.length > 0 ? `${baseMessage}: ${detailList.join('; ')}` : baseMessage).slice(0, 1000);
      return hold(reasonCode, reasonMessage);
    }
  }

  async pollSource(sourceId: string) {
    this.requireEnabled();
    const loaded = await this.loadSourceContext(sourceId);
    this.assertBindingUsable(loaded.source, loaded.binding);
    let fetched: { signals: unknown[]; complete: boolean };
    try {
      fetched = await this.adapters.listSignals(loaded.ctx);
    } catch (error) {
      const code = String((error as any)?.code || 'ROUTE_A_SOURCE_POLL_FAILED').slice(0, 200);
      const message = String((error as Error)?.message || 'Provider signal poll failed.').slice(0, 1000);
      return {
        sourceId: loaded.source.id,
        provider: loaded.source.provider,
        ok: false,
        fetched: 0,
        emitted: 0,
        held: 0,
        duplicate: 0,
        errorCode: code,
        errorMessage: message,
        results: [] as RouteASourceIntakeResult[],
      };
    }
    const results: RouteASourceIntakeResult[] = [];
    for (const signal of fetched?.signals ?? []) {
      results.push(await this.processPart(loaded.source, loaded.ctx, loaded.binding, signal, 'POLL'));
    }
    const summary = this.summarize(loaded.source, 'POLL', results);
    return {
      sourceId: loaded.source.id,
      provider: loaded.source.provider,
      ok: true,
      fetched: results.length,
      emitted: summary.emitted,
      held: summary.held,
      duplicate: summary.duplicate,
      results: summary.results,
    };
  }

  async pollAllSources() {
    this.requireEnabled();
    const rows = this.db.externalSourceConnection?.findMany
      ? await this.db.externalSourceConnection.findMany({ where: { isEnabled: true } })
      : [];
    const summaries: any[] = [];
    for (const row of rows) {
      const binding = resolveRouteABinding(row);
      if (!binding.enabled || !binding.pollingEnabled) continue;
      try {
        summaries.push(await this.pollSource(row.id));
      } catch (error) {
        summaries.push({
          sourceId: row.id,
          provider: row.provider,
          ok: false,
          fetched: 0,
          emitted: 0,
          held: 0,
          duplicate: 0,
          errorCode: String((error as any)?.code || 'ROUTE_A_SOURCE_POLL_FAILED'),
          errorMessage: (error as Error)?.message || String(error),
          results: [],
        });
      }
    }
    return {
      generatedAt: new Date().toISOString(),
      sourcesPolled: summaries.length,
      emitted: summaries.reduce((sum, s) => sum + Number(s.emitted || 0), 0),
      held: summaries.reduce((sum, s) => sum + Number(s.held || 0), 0),
      summaries,
    };
  }

  async listEvents(limit = 100, filters: { sourceId?: string; status?: string } = {}) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const where: Record<string, any> = {};
    if (filters.sourceId) where.sourceId = String(filters.sourceId).trim();
    if (filters.status) where.status = String(filters.status).trim().toUpperCase();
    const events = this.db.routeASourceEvent?.findMany
      ? await this.db.routeASourceEvent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take,
          select: {
            id: true,
            sourceId: true,
            provider: true,
            sourceType: true,
            eventKey: true,
            externalStrategyId: true,
            externalTradeReferenceId: true,
            externalSignalId: true,
            direction: true,
            instrument: true,
            status: true,
            reasonCode: true,
            reasonMessage: true,
            strategyId: true,
            signalId: true,
            outboxId: true,
            receivedAt: true,
            processedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        })
      : [];
    return { generatedAt: new Date().toISOString(), count: events.length, events };
  }

  async replayEvent(eventId: string) {
    this.requireEnabled();
    const event = this.db.routeASourceEvent?.findUnique
      ? await this.db.routeASourceEvent.findUnique({ where: { id: eventId } })
      : null;
    if (!event) throw new NotFoundException(`Route A source event ${eventId} not found`);
    const loaded = await this.loadSourceContext(event.sourceId);
    this.assertBindingUsable(loaded.source, loaded.binding);
    const result = await this.processPart(
      loaded.source,
      loaded.ctx,
      loaded.binding,
      event.payload,
      'REPLAY',
      event,
    );
    return { replayed: true, result };
  }
}
