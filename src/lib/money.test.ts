import { describe, expect, it } from 'vitest';
import {
  MoneyError,
  formatMinor,
  formatMinorCompact,
  formatWei,
  parseMajorToMinor,
  scaleMinor,
  subMinor,
  sumMinor,
} from './money';

describe('parseMajorToMinor', () => {
  it('parses plain, grouped and symbol-prefixed amounts', () => {
    expect(parseMajorToMinor('100000', 'INR')).toBe('10000000');
    expect(parseMajorToMinor('1,00,000.50', 'INR')).toBe('10000050');
    expect(parseMajorToMinor('₹1234.5', 'INR')).toBe('123450');
    expect(parseMajorToMinor('  12.34  ', 'USD')).toBe('1234');
    expect(parseMajorToMinor('€0.01', 'EUR')).toBe('1');
  });

  it('returns null for blank input rather than zero', () => {
    // Blank must stay distinguishable from an explicit 0 so the UI can say
    // "unknown" instead of inventing a figure.
    expect(parseMajorToMinor('', 'INR')).toBeNull();
    expect(parseMajorToMinor('   ', 'INR')).toBeNull();
  });

  it('rejects malformed amounts with a message', () => {
    expect(() => parseMajorToMinor('abc', 'INR')).toThrow(MoneyError);
    expect(() => parseMajorToMinor('1.2.3', 'INR')).toThrow(/not a valid amount/);
    expect(() => parseMajorToMinor('1e5', 'INR')).toThrow(MoneyError);
  });

  it('rejects more decimals than the currency supports', () => {
    expect(() => parseMajorToMinor('1.234', 'INR')).toThrow(/at most 2 decimal places/);
    expect(parseMajorToMinor('1.23', 'INR')).toBe('123');
  });

  it('rejects negatives unless explicitly allowed', () => {
    expect(() => parseMajorToMinor('-5', 'USD')).toThrow(/negative/);
    expect(parseMajorToMinor('-5', 'USD', { allowNegative: true })).toBe('-500');
  });

  it('handles very large values without precision loss', () => {
    // Larger than Number.MAX_SAFE_INTEGER in minor units.
    const huge = parseMajorToMinor('123456789012345.67', 'USD');
    expect(huge).toBe('12345678901234567');
    expect(formatMinor(huge, 'USD')).toBe('$123,456,789,012,345.67');
  });
});

describe('formatMinor', () => {
  it('formats with the currency symbol and locale grouping', () => {
    expect(formatMinor('1000000000', 'INR')).toContain('1,00,00,000.00');
    expect(formatMinor('1000000000', 'INR')).toMatch(/^₹/);
    expect(formatMinor('1234', 'USD')).toBe('$12.34');
  });

  it('renders an em dash for missing values instead of a fake zero', () => {
    expect(formatMinor(undefined, 'INR')).toBe('₹—');
    expect(formatMinor('', 'INR')).toBe('₹—');
    expect(formatMinor(null, 'USD')).toBe('$—');
  });

  it('handles negative values', () => {
    expect(formatMinor('-1234', 'USD')).toBe('$−12.34');
  });
});

describe('formatMinorCompact', () => {
  it('uses lakh/crore for INR and k/M for other currencies', () => {
    expect(formatMinorCompact('1000000000', 'INR')).toBe('₹1.00 Cr');
    expect(formatMinorCompact('10000000', 'INR')).toBe('₹1.00 L');
    expect(formatMinorCompact('100000000', 'USD')).toBe('$1.00M');
    expect(formatMinorCompact('1234500', 'USD')).toBe('$12.3k');
  });

  it('renders an em dash for undefined', () => {
    expect(formatMinorCompact(undefined, 'INR')).toBe('—');
  });
});

describe('arithmetic helpers', () => {
  it('sums minor units with BigInt, avoiding float drift', () => {
    // 0.1 + 0.2 in floats is 0.30000000000000004; in minor units it is exact.
    expect(sumMinor(['10', '20'])).toBe('30');
    expect(sumMinor([])).toBe('0');
    expect(sumMinor(['9007199254740993', '1'])).toBe('9007199254740994');
    expect(sumMinor([undefined, null, '5'])).toBe('5');
  });

  it('subtracts without underflow surprises', () => {
    expect(subMinor('100', '40')).toBe('60');
    expect(subMinor('40', '100')).toBe('-60');
  });

  it('scales with round-half-up', () => {
    expect(scaleMinor('100', 1n, 2n)).toBe(50n);
    expect(scaleMinor('101', 1n, 2n)).toBe(51n); // 50.5 rounds up
    expect(scaleMinor('100', 0n, 5n)).toBe(0n);
    expect(scaleMinor('100', 1n, 0n)).toBe(0n);
  });
});

describe('formatWei', () => {
  it('formats wei with up to six decimals', () => {
    expect(formatWei('1000000000000000000')).toBe('1');
    expect(formatWei('1500000000000000000')).toBe('1.5');
    expect(formatWei('0')).toBe('0');
    expect(formatWei(undefined)).toBe('—');
  });
});
