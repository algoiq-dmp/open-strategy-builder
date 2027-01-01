import { BadRequestException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { ExternalSourceConnection, ExternalAuthType } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { CredentialVaultService, CredentialVaultError } from './credential-vault.service';
import {
  ProviderContext,
  ProviderCredentials,
  ProviderSettings,
} from './provider-adapters/provider-adapter';

/**
 * Sprint 22 — decrypts a connection once, for every consumer that needs to talk
 * to a provider. Keeping this in one place means the credential envelope is
 * opened in exactly one function, which is the function security review has to
 * read.
 */

export interface LoadedSource {
  source: ExternalSourceConnection;
  settings: ProviderSettings;
  credentials: ProviderCredentials;
  ctx: ProviderContext;
}

const CREDENTIAL_FIELDS: Array<keyof ProviderCredentials> = [
  'apiKey',
  'apiSecret',
  'accessToken',
  'refreshToken',
  'username',
  'password',
  'webhookSecret',
];

const REQUIRED: Record<ExternalAuthType, Array<keyof ProviderCredentials>> = {
  [ExternalAuthType.API_KEY]: ['apiKey'],
  [ExternalAuthType.JWT_LOGIN]: ['username', 'password'],
  [ExternalAuthType.OAUTH2_CLIENT_CREDENTIALS]: ['apiSecret'],
  [ExternalAuthType.BASIC]: ['username', 'password'],
  [ExternalAuthType.HMAC_WEBHOOK]: ['webhookSecret'],
  [ExternalAuthType.NONE]: [],
};

/**
 * Keeps only the known credential fields and rejects non-string values. Anything
 * else a caller sends is dropped rather than sealed into the vault, so a typo
 * cannot silently become a stored secret nobody reads.
 */
export function pickCredentials(raw: unknown): ProviderCredentials {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('credentials must be an object');
  }
  const source = raw as Record<string, unknown>;
  const credentials: ProviderCredentials = {};

  for (const field of CREDENTIAL_FIELDS) {
    const value = source[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string') {
      throw new BadRequestException(`credential field "${field}" must be a string`);
    }
    const trimmed = value.trim();
    if (trimmed.length > 0) credentials[field] = trimmed;
  }

  if (Object.keys(credentials).length === 0) {
    throw new BadRequestException('at least one credential value is required');
  }
  return credentials;
}

/** Throws when the configured auth type has no credentials to authenticate with. */
export function assertCredentialsComplete(
  authType: ExternalAuthType,
  credentials: ProviderCredentials,
  clientId?: string | null,
): void {
  const required = REQUIRED[authType] ?? [];
  const missing = required.filter((field) => !credentials[field]);

  // An access token satisfies the token-based protocols without a login pair.
  if (
    missing.length > 0 &&
    credentials.accessToken &&
    (authType === ExternalAuthType.JWT_LOGIN ||
      authType === ExternalAuthType.OAUTH2_CLIENT_CREDENTIALS)
  ) {
    return;
  }

  if (missing.length > 0) {
    throw new BadRequestException(
      `authType ${authType} requires credential field(s): ${missing.join(', ')}`,
    );
  }

  if (authType === ExternalAuthType.OAUTH2_CLIENT_CREDENTIALS && !clientId) {
    throw new BadRequestException('authType OAUTH2_CLIENT_CREDENTIALS requires clientId');
  }
}

@Injectable()
export class ProviderContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: CredentialVaultService,
  ) {}

  async load(sourceId: string): Promise<LoadedSource> {
    const source = await this.prisma.externalSourceConnection.findUnique({
      where: { id: sourceId },
    });
    if (!source) {
      throw new NotFoundException(`external source ${sourceId} not found`);
    }

    const settings = (source.settings ?? {}) as ProviderSettings;
    const credentials = this.openCredentials(source);

    const ctx: ProviderContext = {
      sourceId: source.id,
      provider: source.provider,
      baseUrl: source.apiBaseUrl,
      authType: source.authType,
      clientId: source.clientId,
      username: source.username,
      credentials,
      settings,
    };

    return { source, settings, credentials, ctx };
  }

  /** Opens the sealed credential envelope, mapping a vault failure to a safe HTTP error. */
  openCredentials(source: ExternalSourceConnection): ProviderCredentials {
    if (!source.credentialCipher) return {};
    try {
      return this.vault.open<ProviderCredentials>(source.credentialCipher, source.id);
    } catch (error) {
      if (error instanceof CredentialVaultError) {
        throw new InternalServerErrorException(error.message);
      }
      throw new InternalServerErrorException(
        'EXTERNAL-SRC-CREDENTIAL-UNREADABLE: stored credentials could not be opened; rotate them for this source',
      );
    }
  }
}
