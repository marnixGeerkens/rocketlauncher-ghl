/**
 * rlu-ghl config loader.
 *
 * Credential resolution order (highest precedence first):
 *   1. process.env (shell)            — always wins
 *   2. ./.env (cwd)                   — dev convenience
 *   3. ~/.rlu-ghl/.env                — canonical per-user store
 *
 * HARD RULES enforced here:
 *  - GHL_LOCATION_ID is REQUIRED; never fall back to a default.
 *  - Tokens are never printed; use redact() for any echo.
 */
import * as dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { GHLConfig } from '../types/ghl-types.js';

export const RLU_HOME = join(homedir(), '.rlu-ghl');
export const RLU_ENV = join(RLU_HOME, '.env');
export const RLU_SESSIONS = join(RLU_HOME, 'sessions');

export const DEFAULT_BASE_URL = 'https://services.leadconnectorhq.com';
/** Spec default API Version. Per-call overridable via --api-version / GHL_API_VERSION. */
export const DEFAULT_API_VERSION = '2021-07-28';

let loaded = false;

/** Populate process.env from .env files without overriding already-set shell vars. */
export function loadEnvFiles(): void {
  if (loaded) return;
  // dotenv does not override existing process.env keys (override:false default),
  // so cwd/.env wins over ~/.rlu-ghl/.env, and the shell wins over both.
  if (existsSync('.env')) dotenv.config({ path: '.env' });
  if (existsSync(RLU_ENV)) dotenv.config({ path: RLU_ENV });
  loaded = true;
}

export interface ResolvedConfig extends GHLConfig {
  /** Where the API key/location were sourced from, for diagnostics. */
  source: 'env' | 'mixed';
  hasOAuth: boolean;
  /**
   * Agency-scoped PIT for company-level Tier-1 ops (create sub-account, list
   * locations). Falls back to accessToken when GHL_AGENCY_API_KEY is unset, so
   * a single agency PIT in GHL_API_KEY still works. See makeDispatcher({agency}).
   */
  agencyToken: string;
}

export class ConfigError extends Error {}

/**
 * Resolve the Tier-1 config. Throws ConfigError with an actionable message when
 * a required value is missing.
 */
export function resolveConfig(overrides?: { apiVersion?: string }): ResolvedConfig {
  loadEnvFiles();

  const accessToken =
    process.env.GHL_API_KEY ||
    process.env.GHL_PRIVATE_INTEGRATION_TOKEN || // alias
    process.env.GHL_ACCESS_TOKEN ||
    '';
  const agencyToken = process.env.GHL_AGENCY_API_KEY || accessToken;
  const locationId = process.env.GHL_LOCATION_ID || '';
  const baseUrl = process.env.GHL_BASE_URL || DEFAULT_BASE_URL;
  const version = overrides?.apiVersion || process.env.GHL_API_VERSION || DEFAULT_API_VERSION;
  const hasOAuth = Boolean(process.env.GHL_REFRESH_TOKEN || process.env.GHL_OAUTH_REFRESH_TOKEN);

  if (!locationId) {
    throw new ConfigError(
      'GHL_LOCATION_ID is not set (required — no default). ' +
        `Set it in the shell, ./.env, or ${RLU_ENV}.`,
    );
  }
  if (!accessToken && !hasOAuth) {
    throw new ConfigError(
      'No credentials found. Set GHL_API_KEY (pit-…) or OAuth creds in the shell, ./.env, or ' +
        `${RLU_ENV}.`,
    );
  }

  return { accessToken, agencyToken, locationId, baseUrl, version, source: 'env', hasOAuth };
}

/** Mask a secret for display: keep the prefix + last 4 chars. */
export function redact(secret: string | undefined | null): string {
  if (!secret) return '(none)';
  const s = String(secret);
  if (s.length <= 8) return '••••';
  const prefixMatch = s.match(/^(pit-|eyJ|Bearer\s+)?/);
  const prefix = prefixMatch && prefixMatch[1] ? prefixMatch[1] : '';
  return `${prefix}…${s.slice(-4)}`;
}

/** Redact any token-like substrings from arbitrary text (logs, errors). */
export function redactText(text: string): string {
  return text
    .replace(/pit-[A-Za-z0-9-]{6,}/g, (m) => redact(m))
    .replace(/eyJ[A-Za-z0-9._-]{20,}/g, '…JWT…')
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/g, 'Bearer …');
}
