import { describe, expect, it } from 'vitest';
import {
  chainBacking,
  effectiveProvenance,
  isSimulatedVerifiedTransfer,
  isVerifiedTransfer,
  provenanceLabel,
  resolveProvenance,
} from './provenance';
import type { ChainTransaction, Evidence, Project } from '../types';

function evidence(patch: Partial<Evidence>): Evidence {
  return {
    id: 'ev',
    label: 'Evidence',
    kind: 'other',
    provenance: 'inferred',
    ...patch,
  };
}

describe('provenanceLabel', () => {
  it('prefixes demo records so they can never read as live proof', () => {
    expect(provenanceLabel('onchain', true)).toBe('Demo · On-chain verified (simulated)');
    expect(provenanceLabel('source', true)).toBe('Demo · Source verified (simulated)');
    expect(provenanceLabel('inferred', true)).toBe('Demo · Inferred (simulated)');
  });

  it('uses the plain label outside demo mode', () => {
    expect(provenanceLabel('onchain')).toBe('On-chain verified');
    expect(provenanceLabel('source')).toBe('Source verified');
    expect(provenanceLabel('inferred')).toBe('Inferred');
  });
});

describe('effectiveProvenance', () => {
  it('downgrades an on-chain claim without a live verified transaction', () => {
    const claim = evidence({ provenance: 'onchain', reference: '0xabc' });
    // No verification happened in this session, so the claim is only inferred.
    expect(effectiveProvenance(claim, new Set())).toBe('inferred');
  });

  it('accepts an on-chain claim only for a hash verified in this session', () => {
    const claim = evidence({ provenance: 'onchain', reference: '0xABC' });
    expect(effectiveProvenance(claim, new Set(['0xabc']))).toBe('onchain');
  });

  it('downgrades a source claim with no usable URL', () => {
    expect(effectiveProvenance(evidence({ provenance: 'source' }))).toBe('inferred');
    expect(effectiveProvenance(evidence({ provenance: 'source', sourceUrl: 'not a url' }))).toBe('inferred');
    expect(
      effectiveProvenance(evidence({ provenance: 'source', sourceUrl: 'javascript:alert(1)' })),
    ).toBe('inferred');
    expect(
      effectiveProvenance(evidence({ provenance: 'source', sourceUrl: 'https://example.org/doc' })),
    ).toBe('source');
  });

  it('never upgrades an inferred record', () => {
    expect(effectiveProvenance(evidence({ provenance: 'inferred', sourceUrl: 'https://example.org' }))).toBe(
      'inferred',
    );
  });
});

describe('isVerifiedTransfer', () => {
  const base: ChainTransaction = {
    id: 't',
    hash: '0x' + 'a'.repeat(64),
    asset: 'native',
    status: 'verified',
    receiptStatus: 'success',
  };

  it('requires a receipt, a real hash and no simulation flag', () => {
    expect(isVerifiedTransfer(base)).toBe(true);
    expect(isVerifiedTransfer({ ...base, status: 'reported' })).toBe(false);
    expect(isVerifiedTransfer({ ...base, receiptStatus: 'reverted' })).toBe(false);
    expect(isVerifiedTransfer({ ...base, simulated: true })).toBe(false);
    expect(isVerifiedTransfer({ ...base, hash: '' })).toBe(false);
  });
});

describe('chainBacking', () => {
  const verified: ChainTransaction = {
    id: 'v',
    hash: '0x' + 'b'.repeat(64),
    asset: 'native',
    status: 'verified',
    receiptStatus: 'success',
  };

  it('reports a real verified transfer as on-chain and not simulated', () => {
    expect(chainBacking(verified)).toEqual({
      chainBacked: true,
      simulated: false,
      provenance: 'onchain',
    });
  });

  it('keeps a demo "verified" record separate from a real one', () => {
    const demo = { ...verified, simulated: true };
    // isVerifiedTransfer must stay strict: demo data is never real chain proof.
    expect(isVerifiedTransfer(demo)).toBe(false);
    expect(isSimulatedVerifiedTransfer(demo)).toBe(true);
    // But the graph must not understate what the record depicts.
    expect(chainBacking(demo)).toEqual({ chainBacked: true, simulated: true, provenance: 'onchain' });
  });

  it('treats a reported transfer as inferred', () => {
    const reported = { ...verified, status: 'reported' as const };
    expect(chainBacking(reported).provenance).toBe('inferred');
    expect(chainBacking(reported).chainBacked).toBe(false);
  });

  it('treats a reverted transaction as unsupported', () => {
    const reverted = { ...verified, receiptStatus: 'reverted' as const };
    expect(chainBacking(reverted).chainBacked).toBe(false);
  });
});

describe('resolveProvenance', () => {
  const project = {
    evidence: [
      evidence({ id: 'src', provenance: 'source', sourceUrl: 'https://example.org' }),
      evidence({ id: 'bare', provenance: 'source' }),
      evidence({ id: 'demo', provenance: 'onchain', reference: '0xdemo', simulated: true }),
    ],
    isSample: false,
  } as unknown as Project;

  it('resolves a cited source to Source verified', () => {
    const result = resolveProvenance(project, 'src', new Set());
    expect(result.provenance).toBe('source');
    expect(result.evidence?.id).toBe('src');
  });

  it('downgrades an uncited source to Inferred', () => {
    expect(resolveProvenance(project, 'bare', new Set()).provenance).toBe('inferred');
  });

  it('marks a simulated record as simulated', () => {
    const result = resolveProvenance(project, 'demo', new Set());
    expect(result.simulated).toBe(true);
  });

  it('falls back to Inferred when no evidence is attached', () => {
    const result = resolveProvenance(project, 'nope', new Set());
    expect(result.provenance).toBe('inferred');
    expect(result.evidence).toBeUndefined();
  });
});
