import { describe, expect, it } from 'vitest';
import {
  checkAmountBounds,
  optionalHttpUrl,
  optionalWalletAddress,
  parseActivity,
  parseImpact,
  requiredString,
  sanitiseText,
} from './validation';

describe('optionalWalletAddress', () => {
  it('accepts a real checksummed-length address', () => {
    expect(optionalWalletAddress('0x52908400098527886E0F7030069857D2E4169EE7')).toBeUndefined();
  });

  it('accepts blank (the field is optional)', () => {
    expect(optionalWalletAddress('')).toBeUndefined();
    expect(optionalWalletAddress(undefined)).toBeUndefined();
    expect(optionalWalletAddress('   ')).toBeUndefined();
  });

  it('allows an explicit demo placeholder', () => {
    // Demo addresses must not be mistakable for live addresses, so they are
    // permitted but never valid EVM addresses.
    expect(optionalWalletAddress('0xDEMOSOURCEFOUNDATION0000000000000000000')).toBeUndefined();
  });

  it('rejects malformed addresses with a specific reason', () => {
    expect(optionalWalletAddress('not-an-address')).toMatch(/0x-prefixed/);
    expect(optionalWalletAddress('0x123')).toMatch(/40 hex characters/);
    expect(optionalWalletAddress(`0x${'g'.repeat(40)}`)).toMatch(/40 hex characters/);
  });
});

describe('optionalHttpUrl', () => {
  it('accepts http(s) and blank', () => {
    expect(optionalHttpUrl('https://example.org/a')).toBeUndefined();
    expect(optionalHttpUrl('http://example.org')).toBeUndefined();
    expect(optionalHttpUrl('')).toBeUndefined();
  });

  it('rejects other schemes and junk', () => {
    expect(optionalHttpUrl('javascript:alert(1)', 'URL')).toMatch(/https/);
    expect(optionalHttpUrl('data:text/html,x', 'URL')).toMatch(/https/);
    expect(optionalHttpUrl('example.org', 'URL')).toMatch(/not a valid URL/);
  });
});

describe('amount bounds', () => {
  it('accepts realistic and zero amounts', () => {
    expect(checkAmountBounds('0', 'Amount')).toBeUndefined();
    expect(checkAmountBounds('1000000000', 'Amount')).toBeUndefined();
  });

  it('rejects negatives and absurd values', () => {
    expect(checkAmountBounds('-1', 'Amount')).toMatch(/negative/);
    expect(checkAmountBounds('1000000000000000000000', 'Amount')).toMatch(/implausibly large/);
  });
});

describe('requiredString', () => {
  it('flags blank values only', () => {
    expect(requiredString('', 'Name')).toMatch(/required/);
    expect(requiredString('  ', 'Name')).toMatch(/required/);
    expect(requiredString('Aurora', 'Name')).toBeUndefined();
  });
});

describe('sanitiseText', () => {
  it('strips control characters and collapses whitespace', () => {
    expect(sanitiseText('  Aurora\u0000  Ledger \n')).toBe('Aurora Ledger');
  });

  it('enforces a maximum length', () => {
    expect(sanitiseText('a'.repeat(50), 10)).toHaveLength(10);
  });
});

describe('rating parsing', () => {
  it('maps friendly spellings to canonical values', () => {
    expect(parseActivity('Active')).toBe('active');
    expect(parseActivity('occasional')).toBe('limited');
    expect(parseActivity('Limited / occasional')).toBe('limited');
    expect(parseActivity('nonsense')).toBeUndefined();
  });

  it('accepts Medium as Standard for impact', () => {
    expect(parseImpact('Medium')).toBe('standard');
    expect(parseImpact('HIGH')).toBe('high');
    expect(parseImpact('')).toBeUndefined();
  });
});
