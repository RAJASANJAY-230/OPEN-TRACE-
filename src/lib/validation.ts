/**
 * Input validation shared by forms and imports.
 *
 * Validation is deliberately strict about things that would otherwise corrupt
 * the economic model (negative money, mixed currency, malformed addresses) and
 * deliberately permissive about optional fields.
 */
import type { ActivityLevel, CurrencyCode, ImpactLevel } from '../types';

export type FieldErrors = Record<string, string>;

export function requiredString(value: string | undefined, fieldName: string): string | undefined {
  if (!value || value.trim() === '') return `${fieldName} is required.`;
  return undefined;
}

export function optionalHttpUrl(value: string | undefined, fieldName = 'URL'): string | undefined {
  if (!value || value.trim() === '') return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return `${fieldName} must start with https:// or http://.`;
    }
  } catch {
    return `${fieldName} is not a valid URL.`;
  }
  return undefined;
}

/**
 * Syntactic EVM address check.
 *
 * This is intentionally a *syntax* check, not a checksum check: mixing-case
 * EIP-55 addresses would require keccak256, which would pull the whole of viem
 * into the initial bundle for a single validation. The RPC is the authority on
 * whether an address exists; all this needs to do is catch typos.
 */
const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * Wallet addresses are optional, but when present must be syntactically valid
 * or explicitly marked as a demo placeholder (which cannot be mistaken for a
 * live address because `0xDEMO…` fails the 20-byte hex check).
 */
export function optionalWalletAddress(value: string | undefined, fieldName = 'Wallet address'): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (/^0xdemo/i.test(trimmed)) return undefined;
  if (!trimmed.startsWith('0x')) return `${fieldName} must be a 0x-prefixed EVM address.`;
  if (!EVM_ADDRESS_RE.test(trimmed)) {
    return `${fieldName} is not a valid 20-byte EVM address (40 hex characters after 0x).`;
  }
  return undefined;
}

/** Trim, collapse internal whitespace, and strip control characters. */
export function sanitiseText(value: string, maxLength = 500): string {
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function isCurrency(value: string): value is CurrencyCode {
  return value === 'INR' || value === 'USD' || value === 'EUR';
}

export const ACTIVITY_VALUES: ActivityLevel[] = ['active', 'moderate', 'limited'];
export const IMPACT_VALUES: ImpactLevel[] = ['high', 'standard', 'low'];

export function parseActivity(value: string): ActivityLevel | undefined {
  const lower = value.trim().toLowerCase();
  if (lower === 'active' || lower === 'a') return 'active';
  if (lower === 'moderate' || lower === 'm') return 'moderate';
  if (lower === 'limited' || lower === 'l' || lower === 'occasional' || lower === 'limited / occasional') return 'limited';
  return undefined;
}

export function parseImpact(value: string): ImpactLevel | undefined {
  const lower = value.trim().toLowerCase();
  if (lower === 'high' || lower === 'h') return 'high';
  if (lower === 'standard' || lower === 's' || lower === 'medium' || lower === 'm') return 'standard';
  if (lower === 'low' || lower === 'l') return 'low';
  return undefined;
}

/**
 * Guard against a money field that is larger than a sane bound. Large grants
 * exist, but a typo like 1000000000000 should be caught before it distorts
 * every derived metric.
 */
export function checkAmountBounds(minor: string | null, fieldName: string): string | undefined {
  if (minor === null) return undefined;
  const value = BigInt(minor);
  if (value < 0n) return `${fieldName} cannot be negative.`;
  if (value > 10n ** 18n) return `${fieldName} is implausibly large. Check the amount.`;
  return undefined;
}
