import { describe, expect, it } from 'vitest';
import { computeAllocation, scoreContributor, formatScore } from './allocation';
import type { ActivityLevel, Contributor, ImpactLevel, Organization } from '../types';

function contributor(
  id: string,
  activity: ActivityLevel,
  impact: ImpactLevel,
  wallet: string | undefined = '0xabc',
): Contributor {
  return { id, name: `Person ${id}`, activity, impact, wallet };
}

function org(id: string, contributors: Contributor[]): Organization {
  return { id, name: `Org ${id}`, contributors };
}

describe('scoreContributor', () => {
  it('uses the published activity and impact weights', () => {
    // Active 1.00 × High 1.50 = 1.50 → 15,000 score units
    expect(scoreContributor('active', 'high')).toBe(15_000);
    expect(scoreContributor('active', 'standard')).toBe(10_000);
    expect(scoreContributor('active', 'low')).toBe(6_000);
    expect(scoreContributor('moderate', 'high')).toBe(9_750);
    expect(scoreContributor('moderate', 'standard')).toBe(6_500);
    expect(scoreContributor('moderate', 'low')).toBe(3_900);
    expect(scoreContributor('limited', 'high')).toBe(4_500);
    expect(scoreContributor('limited', 'standard')).toBe(3_000);
    expect(scoreContributor('limited', 'low')).toBe(1_800);
  });

  it('formats a score as a 4dp decimal', () => {
    expect(formatScore(15_000)).toBe('1.5000');
    expect(formatScore(9_750)).toBe('0.9750');
  });
});

describe('computeAllocation', () => {
  it('splits the pool in proportion to score', () => {
    const orgs = [org('a', [contributor('a1', 'active', 'high')]), org('b', [contributor('b1', 'limited', 'low')])];
    const result = computeAllocation(10_000n, orgs);
    // 15,000 : 1,800 → floors 8,928 and 1,071; the one leftover unit goes to
    // the larger remainder, which is a1 (9,600 vs 7,200).
    expect(result.totalScoreUnits).toBe(16_800);
    expect(result.perContributor.find((r) => r.contributor.id === 'a1')!.allocationMinor).toBe(8_929n);
    expect(result.perContributor.find((r) => r.contributor.id === 'b1')!.allocationMinor).toBe(1_071n);
    expect(result.checkSumMinor).toBe(10_000n);
  });

  it('always assigns exactly the pool, even with awkward ratios', () => {
    const orgs = [
      org('a', [
        contributor('a1', 'active', 'high'),
        contributor('a2', 'moderate', 'low'),
        contributor('a3', 'limited', 'standard'),
      ]),
      org('b', [contributor('b1', 'limited', 'low'), contributor('b2', 'moderate', 'standard')]),
    ];
    // 999,999 paise over 5 people does not divide evenly.
    const result = computeAllocation(999_999n, orgs);
    expect(result.checkSumMinor).toBe(999_999n);
    expect(result.unallocatedMinor).toBe(0n);
    // No row may exceed the pool and no row may be negative.
    for (const row of result.perContributor) {
      expect(row.allocationMinor).toBeGreaterThanOrEqual(0n);
      expect(row.allocationMinor).toBeLessThanOrEqual(999_999n);
    }
  });

  it('is exact for the demo pool of ₹1,00,00,000', () => {
    const orgs = [
      org('a', [
        contributor('a1', 'active', 'high'),
        contributor('a2', 'active', 'high'),
        contributor('a3', 'active', 'standard'),
        contributor('a4', 'active', 'standard'),
        contributor('a5', 'moderate', 'high'),
      ]),
      org('b', [
        contributor('b1', 'active', 'standard'),
        contributor('b2', 'moderate', 'standard'),
      ]),
    ];
    const result = computeAllocation(1_000_000_000n, orgs);
    expect(result.checkSumMinor).toBe(1_000_000_000n);
    const orgA = result.perOrganization.find((o) => o.organizationId === 'a')!;
    const orgB = result.perOrganization.find((o) => o.organizationId === 'b')!;
    expect(orgA.allocationMinor).toBeGreaterThan(orgB.allocationMinor);
  });

  it('sums organisation allocations to the same total as the ledger', () => {
    const orgs = [
      org('a', [contributor('a1', 'active', 'high'), contributor('a2', 'limited', 'low')]),
      org('b', [contributor('b1', 'moderate', 'high')]),
      org('c', [contributor('c1', 'active', 'standard'), contributor('c2', 'moderate', 'standard'), contributor('c3', 'limited', 'high')]),
    ];
    const result = computeAllocation(7_777n, orgs);
    const orgSum = result.perOrganization.reduce((acc, o) => acc + o.allocationMinor, 0n);
    expect(orgSum).toBe(result.checkSumMinor);
    expect(orgSum).toBe(7_777n);
  });

  it('keeps contributors without a wallet in the ledger', () => {
    const orgs = [
      org('a', [
        { id: 'a1', name: 'Person a1', activity: 'active', impact: 'high' },
        contributor('a2', 'limited', 'low', '0xdef'),
      ]),
    ];
    const result = computeAllocation(1_000n, orgs);
    expect(result.perContributor).toHaveLength(2);
    expect(result.needsWalletCount).toBe(1);
    // The wallet-less contributor is still allocated.
    const noWallet = result.perContributor.find((r) => r.contributor.id === 'a1')!;
    expect(noWallet.needsWallet).toBe(true);
    expect(noWallet.allocationMinor).toBeGreaterThan(0n);
  });

  it('handles an empty pool without dividing by zero', () => {
    const result = computeAllocation(0n, [org('a', [contributor('a1', 'active', 'high')])]);
    expect(result.checkSumMinor).toBe(0n);
    expect(result.perContributor[0].allocationMinor).toBe(0n);
  });

  it('flags a pool with nobody eligible instead of silently dropping it', () => {
    const result = computeAllocation(5_000n, [org('a', [])]);
    expect(result.hasPoolButNoEligible).toBe(true);
    expect(result.checkSumMinor).toBe(0n);
    expect(result.unallocatedMinor).toBe(5_000n);
  });

  it('treats a negative pool as zero', () => {
    const result = computeAllocation(-500n, [org('a', [contributor('a1', 'active', 'high')])]);
    expect(result.poolMinor).toBe(0n);
    expect(result.checkSumMinor).toBe(0n);
  });

  it('respects an explicit eligibility list', () => {
    const orgs = [
      org('a', [contributor('a1', 'active', 'high'), contributor('a2', 'active', 'high')]),
    ];
    const result = computeAllocation(1_000n, orgs, new Set(['a1']));
    expect(result.eligibleCount).toBe(1);
    expect(result.excludedCount).toBe(1);
    expect(result.perContributor).toHaveLength(1);
    expect(result.perContributor[0].allocationMinor).toBe(1_000n);
  });

  it('produces deterministic output regardless of input order', () => {
    const people = [
      contributor('x1', 'active', 'high'),
      contributor('x2', 'moderate', 'standard'),
      contributor('x3', 'limited', 'low'),
      contributor('x4', 'active', 'low'),
    ];
    const forward = computeAllocation(1_234_567n, [org('a', people)]);
    const reversed = computeAllocation(1_234_567n, [org('a', [...people].reverse())]);
    const map = (r: typeof forward) =>
      [...r.perContributor]
        .sort((a, b) => a.contributor.id.localeCompare(b.contributor.id))
        .map((row) => `${row.contributor.id}:${row.allocationMinor}`);
    expect(map(forward)).toEqual(map(reversed));
  });

  it('rounding never invents or loses a minor unit across many random pools', () => {
    const orgs = [
      org('a', [
        contributor('a1', 'active', 'high'),
        contributor('a2', 'moderate', 'low'),
        contributor('a3', 'limited', 'standard'),
      ]),
      org('b', [contributor('b1', 'limited', 'high'), contributor('b2', 'active', 'low')]),
      org('c', [contributor('c1', 'moderate', 'high')]),
    ];
    for (let pool = 1n; pool < 400n; pool += 37n) {
      const result = computeAllocation(pool, orgs);
      expect(result.checkSumMinor).toBe(pool);
      // The number of "+1" adjustments can never exceed the number of rows.
      const adjusted = result.perContributor.filter((r) => r.allocationMinor > r.flooredShareMinor).length;
      expect(adjusted).toBeLessThanOrEqual(result.perContributor.length);
    }
  });
});
