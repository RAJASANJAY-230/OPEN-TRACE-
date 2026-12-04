/**
 * Contribution-weighted proposed allocation.
 *
 * This is a planning model. Nothing here executes a payment.
 *
 * Weights (transparent, human-entered judgements):
 *   activity: active 1.00 · moderate 0.65 · limited 0.30
 *   impact:   high 1.50 · standard 1.00 · low 0.60
 *   contributor score = activity weight × impact multiplier
 *   organization score = Σ eligible contributor scores
 *   proposed allocation = pool × contributor score ÷ Σ eligible scores
 *
 * Both weights are held as integers out of 100, so a contributor score is an
 * exact integer out of 10,000 (active × high = 15,000, moderate × high = 9,750).
 * Keeping the score in integer "score units" avoids binary floating point
 * entirely; the display value is score / 10,000.
 *
 * Rounding uses the largest-remainder method: floor every exact share, then
 * hand out the leftover minor units one at a time to the largest remainders.
 * The sum of the ledger therefore always equals the pool exactly, and ties
 * break deterministically (organization name, contributor name, id).
 */
import type { ActivityLevel, Contributor, ImpactLevel, Organization } from '../types';

/** Activity weights, ×100 (1.00 → 100). */
export const ACTIVITY_WEIGHT: Record<ActivityLevel, number> = {
  active: 100,
  moderate: 65,
  limited: 30,
};

/** Impact multipliers, ×100 (1.50 → 150). */
export const IMPACT_MULTIPLIER: Record<ImpactLevel, number> = {
  high: 150,
  standard: 100,
  low: 60,
};

export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  active: 'Active',
  moderate: 'Moderate',
  limited: 'Limited / occasional',
};

export const IMPACT_LABEL: Record<ImpactLevel, string> = {
  high: 'High',
  standard: 'Standard',
  low: 'Low',
};

/** Score units per whole point: weights are percent-scaled, so 100 × 100 = 10,000. */
export const SCORE_SCALE = 10_000;

export const ACTIVITY_OPTIONS: ActivityLevel[] = ['active', 'moderate', 'limited'];
export const IMPACT_OPTIONS: ImpactLevel[] = ['high', 'standard', 'low'];

/** Contributor is scored; `no-wallet` is still scored and still gets a row. */
export type Eligibility = 'eligible' | 'no-wallet' | 'excluded';

export interface ContributorScore {
  contributor: Contributor;
  organizationId: string;
  organizationName: string;
  activityWeight: number;
  impactMultiplier: number;
  /** activityWeight × impactMultiplier, an exact integer out of 10,000. */
  scoreUnits: number;
  /** scoreUnits ÷ 10,000, for display (e.g. 1.5). */
  scoreDecimal: number;
  eligibility: Eligibility;
}

export interface OrganizationScore {
  organization: Organization;
  /** Σ eligible contributor scoreUnits. */
  scoreUnits: number;
  scoreDecimal: number;
  contributorCount: number;
  scoredContributorCount: number;
}

export interface ContributorAllocation {
  contributor: Contributor;
  organizationId: string;
  organizationName: string;
  activityWeight: number;
  impactMultiplier: number;
  scoreUnits: number;
  scoreDecimal: number;
  /** Largest-remainder allocation in minor units. */
  allocationMinor: bigint;
  /** Exact unrounded share, i.e. floor entries only, for the audit trail. */
  flooredShareMinor: bigint;
  /** Remainder used by largest-remainder rounding. */
  remainder: bigint;
  needsWallet: boolean;
}

export interface OrganizationAllocation {
  organizationId: string;
  organizationName: string;
  scoreUnits: number;
  contributorCount: number;
  allocationMinor: bigint;
}

export interface AllocationResult {
  /** Sanitised pool (never negative). */
  poolMinor: bigint;
  totalScoreUnits: number;
  contributors: ContributorScore[];
  organizations: OrganizationScore[];
  perContributor: ContributorAllocation[];
  perOrganization: OrganizationAllocation[];
  /** Σ of every allocation — must equal poolMinor. */
  checkSumMinor: bigint;
  /** poolMinor − checkSumMinor. Always 0 when anyone is eligible. */
  unallocatedMinor: bigint;
  eligibleCount: number;
  /** Eligible contributors with no wallet address — still in the ledger. */
  needsWalletCount: number;
  excludedCount: number;
  hasPoolButNoEligible: boolean;
}

type Lineage = { organizationName: string; contributor: Contributor };

function compareLineage(a: Lineage, b: Lineage): number {
  const org = a.organizationName.localeCompare(b.organizationName);
  if (org !== 0) return org;
  const name = a.contributor.name.localeCompare(b.contributor.name);
  return name !== 0 ? name : a.contributor.id.localeCompare(b.contributor.id);
}

/** activity × impact, an integer out of 10,000 (active+high = 15000). */
export function scoreContributor(activity: ActivityLevel, impact: ImpactLevel): number {
  return ACTIVITY_WEIGHT[activity] * IMPACT_MULTIPLIER[impact];
}

/** Score as a human-readable decimal string, e.g. "1.0000" or "0.9750". */
export function formatScore(scoreUnits: number): string {
  return (scoreUnits / SCORE_SCALE).toFixed(4);
}

/**
 * @param poolMinor Planning pool in minor units.
 * @param organizations Organizations and their contributors.
 * @param eligibleContributorIds Optional allow-list. When omitted every
 *   contributor is eligible. Exclusions are explicit and shown in the audit.
 */
export function computeAllocation(
  poolMinor: bigint,
  organizations: Organization[],
  eligibleContributorIds?: ReadonlySet<string>,
): AllocationResult {
  const pool = poolMinor < 0n ? 0n : poolMinor;
  const contributors: ContributorScore[] = [];

  for (const org of organizations) {
    for (const contributor of org.contributors) {
      const excluded = eligibleContributorIds ? !eligibleContributorIds.has(contributor.id) : false;
      const hasWallet = Boolean(contributor.wallet?.trim());
      const activityWeight = ACTIVITY_WEIGHT[contributor.activity] ?? 0;
      const impactMultiplier = IMPACT_MULTIPLIER[contributor.impact] ?? 0;
      const scoreUnits = activityWeight * impactMultiplier;
      contributors.push({
        contributor,
        organizationId: org.id,
        organizationName: org.name,
        activityWeight,
        impactMultiplier,
        scoreUnits,
        scoreDecimal: scoreUnits / SCORE_SCALE,
        eligibility: excluded ? 'excluded' : hasWallet ? 'eligible' : 'no-wallet',
      });
    }
  }

  const eligible = contributors.filter((c) => c.eligibility !== 'excluded');
  const totalScoreUnits = eligible.reduce((acc, c) => acc + c.scoreUnits, 0);
  const denominator = BigInt(totalScoreUnits);

  // 1. Floor every exact share; keep the remainder.
  const working = eligible.map((c) => {
    if (totalScoreUnits === 0) {
      return { score: c, allocationMinor: 0n, flooredShareMinor: 0n, remainder: 0n };
    }
    const numerator = pool * BigInt(c.scoreUnits);
    const floored = numerator / denominator;
    return { score: c, allocationMinor: floored, flooredShareMinor: floored, remainder: numerator % denominator };
  });

  // 2. Largest remainder: distribute pool − Σfloor exactly.
  const distributed = working.reduce((acc, row) => acc + row.allocationMinor, 0n);
  let leftover = pool - distributed;
  if (leftover > 0n && working.length > 0) {
    const ranked = [...working].sort((a, b) => {
      if (a.remainder === b.remainder) return compareLineage(a.score, b.score);
      return a.remainder > b.remainder ? -1 : 1;
    });
    for (let i = 0; leftover > 0n; i += 1) {
      ranked[i % ranked.length].allocationMinor += 1n;
      leftover -= 1n;
    }
  }

  const perContributor: ContributorAllocation[] = working
    .map((row) => ({
      contributor: row.score.contributor,
      organizationId: row.score.organizationId,
      organizationName: row.score.organizationName,
      activityWeight: row.score.activityWeight,
      impactMultiplier: row.score.impactMultiplier,
      scoreUnits: row.score.scoreUnits,
      scoreDecimal: row.score.scoreDecimal,
      allocationMinor: row.allocationMinor,
      flooredShareMinor: row.flooredShareMinor,
      remainder: row.remainder,
      needsWallet: row.score.eligibility === 'no-wallet',
    }))
    .sort(compareLineage);

  const organizationsScored: OrganizationScore[] = organizations.map((org) => {
    const own = eligible.filter((c) => c.organizationId === org.id);
    return {
      organization: org,
      scoreUnits: own.reduce((acc, c) => acc + c.scoreUnits, 0),
      scoreDecimal: own.reduce((acc, c) => acc + c.scoreUnits, 0) / SCORE_SCALE,
      contributorCount: org.contributors.length,
      scoredContributorCount: own.length,
    };
  });

  const perOrganization: OrganizationAllocation[] = organizationsScored.map((org) => ({
    organizationId: org.organization.id,
    organizationName: org.organization.name,
    scoreUnits: org.scoreUnits,
    contributorCount: org.contributorCount,
    allocationMinor: perContributor
      .filter((c) => c.organizationId === org.organization.id)
      .reduce((acc, c) => acc + c.allocationMinor, 0n),
  }));

  const checkSumMinor = perContributor.reduce((acc, c) => acc + c.allocationMinor, 0n);

  return {
    poolMinor: pool,
    totalScoreUnits,
    contributors,
    organizations: organizationsScored,
    perContributor,
    perOrganization,
    checkSumMinor,
    unallocatedMinor: pool - checkSumMinor,
    eligibleCount: eligible.length,
    needsWalletCount: eligible.filter((c) => c.eligibility === 'no-wallet').length,
    excludedCount: contributors.length - eligible.length,
    hasPoolButNoEligible: pool > 0n && totalScoreUnits === 0,
  };
}

/** The exact formula, shown verbatim in the UI, CSV and report. */
export const ALLOCATION_FORMULA_LINES = [
  'activity weight: Active = 1.00 · Moderate = 0.65 · Limited = 0.30',
  'impact multiplier: High = 1.50 · Standard = 1.00 · Low = 0.60',
  'contributor score = activity weight × impact multiplier',
  'organization score = Σ eligible contributor scores',
  'proposed allocation = planning pool × contributor score ÷ total eligible score',
  'organization allocation = Σ its contributors’ proposed allocations',
  'rounding: integer minor units, largest-remainder method, ties broken by name',
];

export const ALLOCATION_DISCLAIMER =
  'Scores are human-entered judgements, not objective or on-chain facts. Allocations are Inferred / proposed — they are not payments.';
