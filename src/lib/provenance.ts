/**
 * Provenance rules.
 *
 * These helpers are the single source of truth for how an evidence record or
 * edge is labelled. The UI must never allow an edge to claim "On-chain
 * verified" without a verified transaction, and never claim "Source verified"
 * without a cited URL. Unknown or absent evidence degrades to "Inferred".
 */
import type { Evidence, Project, Provenance, ChainTransaction } from '../types';

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  onchain: 'On-chain verified',
  source: 'Source verified',
  inferred: 'Inferred',
};

export const PROVENANCE_DESCRIPTION: Record<Provenance, string> = {
  onchain:
    'A transaction and its receipt were fetched from a configured EVM RPC. This proves a transfer occurred, not why it happened or what work it funded.',
  source:
    'A public document or page was cited and reviewed by a person. It shows a claim was documented, not that funds moved on-chain.',
  inferred:
    'Human-entered or calculated information without verified supporting evidence. Treat as a hypothesis, not a fact.',
};

/** Demo provenance prefix. Simulated records must always read as demo. */
export function provenanceLabel(provenance: Provenance, simulated = false): string {
  return simulated ? `Demo · ${PROVENANCE_LABEL[provenance]} (simulated)` : PROVENANCE_LABEL[provenance];
}

/** Short label for cramped UI such as legends and chips. */
export function provenanceShort(provenance: Provenance): string {
  return provenance === 'onchain' ? 'On-chain' : provenance === 'source' ? 'Source' : 'Inferred';
}

export function isHttpUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Downgrade a claimed provenance to what the record can actually support.
 * `verifiedTxIds` holds chain transactions whose receipt was fetched live in
 * this session; anything else cannot be "on-chain verified".
 */
export function effectiveProvenance(
  evidence: Evidence,
  verifiedTxIds: ReadonlySet<string> = new Set(),
): Provenance {
  if (evidence.simulated) {
    // Simulated evidence is never live chain proof.
    return evidence.provenance === 'onchain' ? 'onchain' : evidence.provenance;
  }
  if (evidence.provenance === 'onchain') {
    const reference = evidence.reference?.toLowerCase() ?? '';
    const hasLiveProof = [...verifiedTxIds].some((id) => id.toLowerCase() === reference);
    return hasLiveProof ? 'onchain' : 'inferred';
  }
  if (evidence.provenance === 'source' && !isHttpUrl(evidence.sourceUrl)) {
    return 'inferred';
  }
  return evidence.provenance;
}

/** True when the transaction is a real, receipt-verified chain record. */
export function isVerifiedTransfer(tx: ChainTransaction): boolean {
  return tx.status === 'verified' && !tx.simulated && Boolean(tx.hash) && tx.receiptStatus === 'success';
}

/**
 * A demo record that *simulates* a receipt-verified transfer.
 *
 * This exists so the demo can show the "Demo · On-chain verified (simulated)"
 * state without ever being confused with `isVerifiedTransfer`. Anything derived
 * from this MUST keep `simulated: true`, which the UI renders as a Demo-prefixed
 * label and a dashed edge.
 */
export function isSimulatedVerifiedTransfer(tx: ChainTransaction): boolean {
  return Boolean(tx.simulated) && tx.status === 'verified' && Boolean(tx.hash) && tx.receiptStatus === 'success';
}

export interface ChainBacking {
  /** Either genuinely receipt-verified, or a demo record simulating that. */
  chainBacked: boolean;
  simulated: boolean;
  provenance: Provenance;
}

/**
 * Classify how much chain support a transfer record has.
 *
 *   genuinely verified  → onchain, not simulated (solid edge)
 *   demo "verified"     → onchain, simulated     (dashed edge, Demo label)
 *   reported only       → inferred               (dotted edge)
 */
export function chainBacking(tx: ChainTransaction): ChainBacking {
  if (isVerifiedTransfer(tx)) return { chainBacked: true, simulated: false, provenance: 'onchain' };
  if (isSimulatedVerifiedTransfer(tx)) return { chainBacked: true, simulated: true, provenance: 'onchain' };
  return { chainBacked: false, simulated: Boolean(tx.simulated), provenance: 'inferred' };
}

/** Find a project's evidence by id, returning undefined when missing. */
export function findEvidence(project: Project, id: string | undefined): Evidence | undefined {
  if (!id) return undefined;
  return project.evidence.find((e) => e.id === id);
}

/**
 * Resolve the evidence that supports a relationship, then downgrade the
 * provenance to whatever the evidence can actually prove.
 */
export function resolveProvenance(
  project: Project,
  evidenceId: string | undefined,
  verifiedTxIds: ReadonlySet<string>,
  fallback: Provenance = 'inferred',
): { provenance: Provenance; evidence?: Evidence; simulated: boolean } {
  const evidence = findEvidence(project, evidenceId);
  if (!evidence) return { provenance: fallback, simulated: project.isSample };
  return {
    provenance: effectiveProvenance(evidence, verifiedTxIds),
    evidence,
    simulated: Boolean(evidence.simulated),
  };
}

