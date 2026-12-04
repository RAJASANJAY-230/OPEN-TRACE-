/**
 * OPEN TRACE domain model.
 *
 * Money is always stored as an integer number of minor units (paise / cents)
 * in a decimal string so it can be serialised to JSON without float drift.
 * On-chain native values are stored in wei (also a decimal string).
 *
 * Provenance is explicit on every evidence record:
 *   onchain  — verified against a configured EVM RPC (transaction + receipt)
 *   source   — a cited public source the user has reviewed
 *   inferred — human-entered or calculated without verified support
 *
 * Demo records additionally carry `simulated: true`, and must never be
 * presented as live chain evidence.
 */

export type Provenance = 'onchain' | 'source' | 'inferred';

export type CurrencyCode = 'INR' | 'USD' | 'EUR';

export const CURRENCIES: Record<
  CurrencyCode,
  { label: string; symbol: string; locale: string; decimals: number }
> = {
  INR: { label: 'Indian rupee', symbol: '₹', locale: 'en-IN', decimals: 2 },
  USD: { label: 'US dollar', symbol: '$', locale: 'en-US', decimals: 2 },
  EUR: { label: 'Euro', symbol: '€', locale: 'de-DE', decimals: 2 },
};

export type ActivityLevel = 'active' | 'moderate' | 'limited';
export type ImpactLevel = 'high' | 'standard' | 'low';

export type EvidenceKind =
  | 'grant-agreement'
  | 'treasury-report'
  | 'payout-record'
  | 'package-metadata'
  | 'contributor-profile'
  | 'maintenance-estimate'
  | 'dependency-manifest'
  | 'chain-transaction'
  | 'other';

export interface Evidence {
  id: string;
  label: string;
  kind: EvidenceKind;
  provenance: Provenance;
  /** Public URL for source-verified material. Required for `source`. */
  sourceUrl?: string;
  /** A document reference, transaction hash, or repository path. */
  reference?: string;
  note?: string;
  /** ISO date (YYYY-MM-DD) the evidence was observed. */
  date?: string;
  /** Demo data only. */
  simulated?: boolean;
}

export interface WalletRef {
  address: string;
  label?: string;
  chainId?: number;
  /** Public documentation that ties the wallet to the project or org. */
  docUrl?: string;
  evidenceId?: string;
  /** Demo wallet — never a real chain address. */
  simulated?: boolean;
}

export interface Contributor {
  id: string;
  name: string;
  profileUrl?: string;
  wallet?: string;
  activity: ActivityLevel;
  impact: ImpactLevel;
  notes?: string;
  evidenceIds?: string[];
}

export interface Organization {
  id: string;
  name: string;
  description?: string;
  wallet?: WalletRef;
  evidenceIds?: string[];
  contributors: Contributor[];
}

export type DependencyImportFormat = 'package.json' | 'package-lock.json' | 'json';

export interface DependencyPackage {
  name: string;
  version?: string;
}

export interface DependencyEdge {
  from: string;
  to: string;
  /** Version range or resolved version when known. */
  range?: string;
}

export interface DependencyGraph {
  format: DependencyImportFormat;
  rootName: string;
  packages: DependencyPackage[];
  edges: DependencyEdge[];
  importedAt: string;
  /** File name or URL the graph came from. */
  sourceLabel?: string;
  /** True when the user explicitly reviewed the imported graph. */
  reviewed?: boolean;
}

export interface PackageFunding {
  packageName: string;
  /** Annual observed funding, minor units. Empty means not documented. */
  fundingMinor?: string;
  /** Estimated annual maintenance need, minor units. */
  maintenanceNeedMinor?: string;
  currency: CurrencyCode;
  evidenceId?: string;
  provenance: Provenance;
  note?: string;
}

export interface FundingSummary {
  promisedMinor: string;
  receivedMinor: string;
  spentMinor: string;
  reserveMinor: string;
  currency: CurrencyCode;
  evidenceId?: string;
}

export interface PlanningPool {
  /** The amount being modelled, minor units. Not money received. */
  poolMinor: string;
  sourceLabel: string;
  provenance: Provenance;
  note?: string;
}

export type TransactionStatus = 'verified' | 'reported';

export interface ChainTransaction {
  id: string;
  hash: string;
  chainId?: number;
  from?: string;
  to?: string;
  /** Native value in wei. */
  valueWei?: string;
  /** `native` or an ERC-20 token address. */
  asset: string;
  tokenSymbol?: string;
  blockNumber?: string;
  /** Receipt status when verified. */
  receiptStatus?: 'success' | 'reverted';
  status: TransactionStatus;
  date?: string;
  explorerUrl?: string;
  evidenceId?: string;
  note?: string;
  simulated?: boolean;
}

export type PayoutStatus = 'reported' | 'onchain';

export interface PayoutRecord {
  id: string;
  contributorId: string;
  amountMinor: string;
  currency: CurrencyCode;
  status: PayoutStatus;
  transactionId?: string;
  evidenceId?: string;
  date?: string;
  note?: string;
  simulated?: boolean;
}

export interface SimulationSetting {
  packageName: string;
  /** 0 – 0.9: fraction of maintenance capacity removed in the counterfactual. */
  capacityReduction: number;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  repoUrl: string;
  chain?: string;
  /** Sample projects must always display the demo banner. */
  isSample: boolean;
  currency: CurrencyCode;
  funding: FundingSummary;
  planning: PlanningPool;
  sourceWallet?: WalletRef;
  treasuryWallet?: WalletRef;
  organizations: Organization[];
  dependencyGraph?: DependencyGraph;
  packageFunding: PackageFunding[];
  transactions: ChainTransaction[];
  payouts: PayoutRecord[];
  evidence: Evidence[];
  tags?: string[];
  simulation?: SimulationSetting;
  createdAt: string;
  updatedAt: string;
}

export interface AppState {
  version: 1;
  projects: Project[];
  lastProjectId?: string;
}

export interface EvmConfig {
  rpcUrl: string;
  explorerUrl: string;
  chainLabel: string;
  chainId?: number;
}

export interface EvmVerification {
  hash: string;
  chainId: number;
  status: 'success' | 'reverted';
  from: string;
  to: string | null;
  valueWei: string;
  blockNumber: string;
  gasUsed: string;
  timestamp?: number;
  explorerUrl?: string;
  tokenTransfers: TokenTransfer[];
  verifiedAt: string;
}

export interface TokenTransfer {
  token: string;
  from: string;
  to: string;
  /** Raw token units (decimals unknown without extra metadata). */
  rawValue: string;
}
