import { isPlainObject } from './risk-config';
import { ProviderSettings } from './provider-adapters/provider-adapter';
import { ROUTE_A_SOURCE_TYPES } from '../route-a/route-a-signal.contract';

/**
 * Validates the non-secret policy document stored on a connection. Typos here
 * are expensive (a wrong `itemsPath` disables a whole catalog), so they are
 * rejected at write time with a field-level message instead of failing at 09:15.
 */

const ENDPOINT_KEYS = ['auth', 'test', 'listStrategies', 'listSignals'] as const;

function validateEndpoint(name: string, value: unknown, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`endpoints.${name} must be an object`);
    return;
  }
  if (typeof value.path !== 'string' || value.path.trim().length === 0) {
    errors.push(`endpoints.${name}.path is required`);
  } else if (
    !value.path.startsWith('/') ||
    value.path.startsWith('//') ||
    value.path.includes('://') ||
    value.path.includes('\\') ||
    value.path.split('/').includes('..')
  ) {
    errors.push(
      `endpoints.${name}.path must be a relative path starting with "/" on the configured provider host`,
    );
  }
  if (value.method !== undefined && value.method !== 'GET' && value.method !== 'POST') {
    errors.push(`endpoints.${name}.method must be GET or POST`);
  }
  if (value.itemsPath !== undefined && typeof value.itemsPath !== 'string') {
    errors.push(`endpoints.${name}.itemsPath must be a string`);
  }
}

function validateMapping(name: string, value: unknown, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`${name} must be an object of field paths`);
    return;
  }
  for (const [field, path] of Object.entries(value)) {
    if (typeof path !== 'string' || path.trim().length === 0) {
      errors.push(`${name}.${field} must be a non-empty field path`);
    }
  }
}

export function validateProviderSettings(settings: unknown): string[] {
  const errors: string[] = [];
  if (!isPlainObject(settings)) return ['settings must be a JSON object'];

  if (settings.timeoutMs !== undefined) {
    const value = settings.timeoutMs;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 1000 || value > 60000) {
      errors.push('timeoutMs must be a number between 1000 and 60000');
    }
  }

  if (settings.retryAttempts !== undefined) {
    const value = settings.retryAttempts;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 4) {
      errors.push('retryAttempts must be an integer between 0 and 4');
    }
  }

  if (settings.retryBackoffMs !== undefined) {
    const value = settings.retryBackoffMs;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 5000) {
      errors.push('retryBackoffMs must be a number between 0 and 5000');
    }
  }

  if (settings.endpoints !== undefined) {
    if (!isPlainObject(settings.endpoints)) {
      errors.push('endpoints must be an object');
    } else {
      for (const key of ENDPOINT_KEYS) {
        const endpoint = (settings.endpoints as Record<string, unknown>)[key];
        if (endpoint !== undefined) validateEndpoint(key, endpoint, errors);
      }
    }
  }

  if (settings.catalogMapping !== undefined) {
    validateMapping('catalogMapping', settings.catalogMapping, errors);
  }
  if (settings.signalMapping !== undefined) {
    validateMapping('signalMapping', settings.signalMapping, errors);
  }

  if (settings.providerProfile !== undefined) {
    if (settings.providerProfile !== 'GENERIC' && settings.providerProfile !== 'AALAP') {
      errors.push('providerProfile must be GENERIC or AALAP');
    }
  }

  if (settings.aalap !== undefined) {
    if (!isPlainObject(settings.aalap)) {
      errors.push('aalap must be an object');
    } else {
      const aalap = settings.aalap as Record<string, unknown>;
      if (aalap.bypassHeader !== undefined && typeof aalap.bypassHeader !== 'string') {
        errors.push('aalap.bypassHeader must be a string');
      }
      if (aalap.userAgent !== undefined && typeof aalap.userAgent !== 'string') {
        errors.push('aalap.userAgent must be a string');
      }
      if (aalap.signalDate !== undefined) {
        const valid =
          typeof aalap.signalDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(aalap.signalDate);
        if (!valid) errors.push('aalap.signalDate must be formatted YYYY-MM-DD');
      }
      if (aalap.pollClosedCalls !== undefined && typeof aalap.pollClosedCalls !== 'boolean') {
        errors.push('aalap.pollClosedCalls must be a boolean');
      }
    }
  }

  if (settings.webhook !== undefined) {
    if (!isPlainObject(settings.webhook)) {
      errors.push('webhook must be an object');
    } else {
      const webhook = settings.webhook as Record<string, unknown>;
      if (webhook.mode !== undefined && webhook.mode !== 'HMAC' && webhook.mode !== 'SHARED_SECRET') {
        errors.push('webhook.mode must be HMAC or SHARED_SECRET');
      }
      if (webhook.secretHeader !== undefined && typeof webhook.secretHeader !== 'string') {
        errors.push('webhook.secretHeader must be a string');
      }
      if (webhook.signatureHeader !== undefined && typeof webhook.signatureHeader !== 'string') {
        errors.push('webhook.signatureHeader must be a string');
      }
      if (webhook.timestampHeader !== undefined && typeof webhook.timestampHeader !== 'string') {
        errors.push('webhook.timestampHeader must be a string');
      }
      if (
        webhook.toleranceSeconds !== undefined &&
        (typeof webhook.toleranceSeconds !== 'number' ||
          !Number.isFinite(webhook.toleranceSeconds) ||
          webhook.toleranceSeconds < 0 ||
          webhook.toleranceSeconds > 3600)
      ) {
        errors.push('webhook.toleranceSeconds must be between 0 and 3600');
      }
      if (webhook.requireSignature !== undefined && typeof webhook.requireSignature !== 'boolean') {
        errors.push('webhook.requireSignature must be a boolean');
      }
      if (webhook.requireSignature === true && webhook.mode === 'SHARED_SECRET') {
        errors.push('webhook.requireSignature=true requires webhook.mode=HMAC');
      }
      if (
        webhook.requireTimestamp !== undefined &&
        typeof webhook.requireTimestamp !== 'boolean'
      ) {
        errors.push('webhook.requireTimestamp must be a boolean');
      }
      if (webhook.allowedIps !== undefined) {
        if (
          !Array.isArray(webhook.allowedIps) ||
          webhook.allowedIps.some(
            (entry) => typeof entry !== 'string' || !/^[0-9a-fA-F:.]+\/\d{0,3}$/.test(entry.trim()) && !/^[0-9a-fA-F:.]+$/.test(entry.trim()),
          )
        ) {
          errors.push('webhook.allowedIps must be an array of IP addresses or IPv4 CIDRs');
        }
      }
    }
  }

  if (settings.catalogComplete !== undefined && typeof settings.catalogComplete !== 'boolean') {
    errors.push('catalogComplete must be a boolean');
  }

  if (settings.allowedExternalStrategyIds !== undefined) {
    const value = settings.allowedExternalStrategyIds;
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.trim() === '')) {
      errors.push('allowedExternalStrategyIds must be an array of non-empty strings');
    }
  }

  if (settings.routeA !== undefined) {
    if (!isPlainObject(settings.routeA)) {
      errors.push('routeA must be an object');
    } else {
      const routeA = settings.routeA as Record<string, unknown>;
      for (const flag of ['enabled', 'paperTestSource', 'pollingEnabled'] as const) {
        if (routeA[flag] !== undefined && typeof routeA[flag] !== 'boolean') {
          errors.push(`routeA.${flag} must be a boolean`);
        }
      }
      if (routeA.sourceId !== undefined) {
        if (typeof routeA.sourceId !== 'string' || routeA.sourceId.trim().length < 1 || routeA.sourceId.trim().length > 128) {
          errors.push('routeA.sourceId must be a string of 1-128 characters');
        }
      }
      if (routeA.sourceType !== undefined) {
        if (typeof routeA.sourceType !== 'string' || !(ROUTE_A_SOURCE_TYPES as readonly string[]).includes(routeA.sourceType.trim().toUpperCase())) {
          errors.push(`routeA.sourceType must be one of ${ROUTE_A_SOURCE_TYPES.join(', ')}`);
        }
      }
      if (routeA.ownerSubLogin !== undefined) {
        if (typeof routeA.ownerSubLogin !== 'string' || !/^K[0-9]{2}-[0-9]{2}$/i.test(routeA.ownerSubLogin.trim())) {
          errors.push('routeA.ownerSubLogin must match ^K[0-9]{2}-[0-9]{2}$');
        }
      }
      if (routeA.strategyAllowlist !== undefined) {
        if (
          !Array.isArray(routeA.strategyAllowlist) ||
          routeA.strategyAllowlist.some((item) => typeof item !== 'string' || !item.trim())
        ) {
          errors.push('routeA.strategyAllowlist must be an array of non-empty strings');
        }
      }
      if (routeA.executionDefaults !== undefined) {
        if (!isPlainObject(routeA.executionDefaults)) {
          errors.push('routeA.executionDefaults must be an object');
        } else {
          const defaults = routeA.executionDefaults as Record<string, unknown>;
          const enums: Record<string, string[]> = {
            orderType: ['LIMIT', 'MARKET', 'SL', 'SL-M'],
            product: ['NRML', 'MIS', 'CNC'],
            validity: ['DAY', 'IOC'],
            exchange: ['NSE', 'BSE'],
            segment: ['FO', 'CM', 'CD', 'MCX'],
          };
          for (const [key, allowed] of Object.entries(enums)) {
            if (defaults[key] !== undefined) {
              if (typeof defaults[key] !== 'string' || !allowed.includes(String(defaults[key]).trim().toUpperCase())) {
                errors.push(`routeA.executionDefaults.${key} must be one of ${allowed.join(', ')}`);
              }
            }
          }
        }
      }
    }
  }

  return errors;
}

export function readProviderSettings(settings: unknown): ProviderSettings {
  return isPlainObject(settings) ? (settings as ProviderSettings) : {};
}
