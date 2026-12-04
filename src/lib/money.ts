/**
 * Integer money helpers.
 *
 * OPEN TRACE never stores currency as a float. Amounts are decimal strings of
 * minor units (paise/cents). All arithmetic converts to BigInt so that summing
 * lakhs of allocations cannot silently lose precision.
 */
import type { CurrencyCode } from '../types';
import { CURRENCIES } from '../types';

export class MoneyError extends Error {}

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

/**
 * Parse a user-entered major-unit amount ("1,00,000.50") into minor units.
 * Returns `null` for blank input and throws `MoneyError` for malformed input,
 * so that callers can surface a field-level validation message.
 */
export function parseMajorToMinor(
  input: string,
  currency: CurrencyCode,
  opts: { allowNegative?: boolean } = {},
): string | null {
  const raw = (input ?? '').trim();
  if (raw === '') return null;
  const cleaned = raw.replace(/,/g, '').replace(/\s/g, '').replace(/^([₹$€])/, '');
  if (!DECIMAL_RE.test(cleaned)) {
    throw new MoneyError(`"${input}" is not a valid amount. Use digits, e.g. 100000.00`);
  }
  const decimals = CURRENCIES[currency].decimals;
  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [whole, fraction = ''] = unsigned.split('.');
  if (fraction.length > decimals) {
    throw new MoneyError(
      `This currency uses at most ${decimals} decimal places; "${input}" has ${fraction.length}.`,
    );
  }
  const padded = fraction.padEnd(decimals, '0');
  const minor = BigInt(whole === '' ? '0' : whole) * BigInt(10) ** BigInt(decimals) + BigInt(padded || '0');
  if (negative) {
    if (!opts.allowNegative) throw new MoneyError('Amount cannot be negative.');
    return (-minor).toString();
  }
  return minor.toString();
}

/** Format minor units for display, e.g. "₹1,00,00,000.00". */
export function formatMinor(
  minor: string | undefined | null,
  currency: CurrencyCode,
  opts: { withSymbol?: boolean; compact?: boolean } = {},
): string {
  const { withSymbol = true } = opts;
  const meta = CURRENCIES[currency];
  if (minor === undefined || minor === null || minor === '') {
    return withSymbol ? `${meta.symbol}—` : '—';
  }
  let value: bigint;
  try {
    value = BigInt(minor);
  } catch {
    return withSymbol ? `${meta.symbol}—` : '—';
  }
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const divisor = 10n ** BigInt(meta.decimals);
  const whole = abs / divisor;
  const fraction = (abs % divisor).toString().padStart(meta.decimals, '0');
  const wholeFormatted = new Intl.NumberFormat(meta.locale, { maximumFractionDigits: 0 }).format(whole);
  const sign = negative ? '−' : '';
  const body = `${sign}${wholeFormatted}${meta.decimals > 0 ? `.${fraction}` : ''}`;
  return withSymbol ? `${meta.symbol}${body}` : body;
}

/** Compact display for metrics: ₹1.00 Cr / $12.4k. */
export function formatMinorCompact(minor: string | undefined, currency: CurrencyCode): string {
  if (minor === undefined || minor === '') return '—';
  let value: bigint;
  try {
    value = BigInt(minor);
  } catch {
    return '—';
  }
  const meta = CURRENCIES[currency];
  const major = Number(value) / 10 ** meta.decimals;
  const symbol = meta.symbol;
  if (meta.symbol === '₹') {
    if (Math.abs(major) >= 1e7) return `${symbol}${(major / 1e7).toFixed(2)} Cr`;
    if (Math.abs(major) >= 1e5) return `${symbol}${(major / 1e5).toFixed(2)} L`;
  }
  if (Math.abs(major) >= 1e9) return `${symbol}${(major / 1e9).toFixed(2)}B`;
  if (Math.abs(major) >= 1e6) return `${symbol}${(major / 1e6).toFixed(2)}M`;
  if (Math.abs(major) >= 1e3) return `${symbol}${(major / 1e3).toFixed(1)}k`;
  return `${symbol}${major.toFixed(0)}`;
}

export function toBigIntSafe(value: string | undefined | null): bigint {
  if (!value) return 0n;
  try {
    return BigInt(value);
  } catch {
    return 0n;
  }
}

export function sumMinor(values: (string | undefined | null)[]): string {
  return values.reduce<bigint>((acc, v) => acc + toBigIntSafe(v), 0n).toString();
}

export function subMinor(a: string, b: string): string {
  return (toBigIntSafe(a) - toBigIntSafe(b)).toString();
}

/** Parse wei to a display string in native units with up to 6 significant decimals. */
export function formatWei(wei: string | undefined): string {
  if (!wei) return '—';
  try {
    const value = BigInt(wei);
    const whole = value / 10n ** 18n;
    const fraction = (value % 10n ** 18n).toString().padStart(18, '0').slice(0, 6).replace(/0+$/, '');
    return `${whole.toString()}${fraction ? `.${fraction}` : ''}`;
  } catch {
    return '—';
  }
}

/** Convert a float ratio (0..1) of a minor-unit amount, rounding half-up. */
export function scaleMinor(minor: string, numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  const base = toBigIntSafe(minor);
  const product = base * numerator;
  // Round half-up on non-negative values; keep sign for negatives.
  const quotient = product / denominator;
  const remainder = product % denominator;
  if (remainder === 0n) return quotient;
  const sign = product < 0n ? -1n : 1n;
  const absRemainder = remainder < 0n ? -remainder : remainder;
  if (absRemainder * 2n >= denominator) return quotient + sign;
  return quotient;
}
