/**
 * Evidence-linked report assembly.
 *
 * The report is a pure function of the project record, so the same figures
 * appear in the UI, in printed output and in the JSON export. Every row names
 * its provenance and every limitation is stated rather than implied.
 */
import type { CurrencyCode, Project, Provenance } from '../types';
import { computeAllocation, ALLOCATION_DISCLAIMER, ALLOCATION_FORMULA_LINES, formatScore } from './allocation';
import { computeDependencyMetrics, computeRisk, simulateMaintenanceRisk } from './dependencies';
import { formatMinor, formatMinorCompact } from './money';
import { PROVENANCE_LABEL } from './provenance';
import { payoutStateFor } from '../pages/Contributors';

export interface FundingRow {
  label: string;
  display: string;
  minor?: string;
  provenance?: Provenance;
  note: string;
}

export interface OrganizationRow {
  organizationId: string;
  name: string;
  contributorCount: number;
  score: string;
  allocation: string;
  allocationMinor: string;
  paymentSummary: string;
}

export interface DependencyRow {
  name: string;
  dependents: number;
  depth: number;
  reach: string;
  coverage: string;
  status: string;
  rationale: string;
  funding?: string;
  need?: string;
}

export interface EvidenceRow {
  id: string;
  label: string;
  provenance: Provenance;
  simulated: boolean;
  date?: string;
  sourceUrl?: string;
  reference?: string;
  note?: string;
  kind: string;
}

export interface ReportModel {
  projectId: string;
  projectName: string;
  description: string;
  repoUrl: string;
  chain?: string;
  currency: CurrencyCode;
  generatedAt: string;
  isSample: boolean;
  poolMinor: string;
  poolSource: string;
  fundingRows: FundingRow[];
  traceSummary: string[];
  formula: string;
  organizationRows: OrganizationRow[];
  dependencyRows: DependencyRow[];
  simulation?: {
    packageName: string;
    capacityReduction: number;
    riskBefore: number;
    riskAfter: number;
    dependents: number;
    coverage?: number;
    assumptions: string[];
  };
  evidenceRows: EvidenceRow[];
  limitations: string[];
}

export function buildReport(project: Project): ReportModel {
  const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
  const metrics = computeDependencyMetrics(project.dependencyGraph);
  const risk = computeRisk(metrics, project.packageFunding);
  const currency = project.currency;

  const fundingRows: FundingRow[] = [
    {
      label: 'Grant promised',
      display: formatMinor(project.funding.promisedMinor, project.funding.currency),
      minor: project.funding.promisedMinor,
      provenance: project.isSample ? 'source' : 'inferred',
      note: 'A stated commitment. Not evidence of money in hand.',
    },
    {
      label: 'Received / reported',
      display: formatMinor(project.funding.receivedMinor, project.funding.currency),
      minor: project.funding.receivedMinor,
      provenance: project.isSample ? 'source' : 'inferred',
      note: 'Documented as received. On-chain verified only where a matching transaction is verified.',
    },
    {
      label: 'Spent / paid out',
      display: formatMinor(project.funding.spentMinor, project.funding.currency),
      minor: project.funding.spentMinor,
      provenance: project.isSample ? 'source' : 'inferred',
      note: 'Reported disbursements, not all individually traced.',
    },
    {
      label: 'Reserve',
      display: formatMinor(project.funding.reserveMinor, project.funding.currency),
      minor: project.funding.reserveMinor,
      provenance: 'inferred',
      note: 'Recorded or derived reserve.',
    },
    {
      label: 'Planning pool (proposed)',
      display: formatMinor(project.planning.poolMinor, currency),
      minor: project.planning.poolMinor,
      provenance: 'inferred',
      note: project.planning.sourceLabel,
    },
  ];

  const traceSummary: string[] = [];
  if (project.sourceWallet) {
    traceSummary.push(
      `Source wallet ${project.sourceWallet.label ?? ''} (${project.sourceWallet.address}) — ${
        project.sourceWallet.docUrl ? 'documented publicly' : 'no public documentation linked'
      }.`,
    );
  } else {
    traceSummary.push('No source wallet recorded.');
  }
  if (project.treasuryWallet) {
    traceSummary.push(
      `Treasury ${project.treasuryWallet.label ?? ''} (${project.treasuryWallet.address}) — ${
        project.treasuryWallet.docUrl ? 'documented publicly' : 'no public documentation linked'
      }.`,
    );
  } else {
    traceSummary.push('No treasury wallet recorded.');
  }
  const verifiedTransfers = project.transactions.filter(
    (tx) => tx.status === 'verified' && tx.receiptStatus === 'success' && !tx.simulated,
  );
  const reportedTransfers = project.transactions.filter((tx) => tx.status === 'reported');
  traceSummary.push(
    `${project.transactions.length} transfer record(s): ${verifiedTransfers.length} receipt-verified, ${reportedTransfers.length} reported without verification.`,
  );
  if (project.isSample) {
    traceSummary.push(
      'Every transfer in this project is SIMULATED demo data. No hash was fetched from a chain and no wallet is a real address.',
    );
  }
  traceSummary.push(
    `${project.organizations.length} organisations with ${allocation.perContributor.length} scored contributors; ${project.payouts.length} payout record(s).`,
  );

  const organizationRows: OrganizationRow[] = allocation.perOrganization
    .slice()
    .sort((a, b) => (b.allocationMinor > a.allocationMinor ? 1 : a.allocationMinor < b.allocationMinor ? -1 : 0))
    .map((org) => {
      const members = project.organizations.find((o) => o.id === org.organizationId)?.contributors ?? [];
      const states = members.map((c) => payoutStateFor(project, c.id).state);
      const paid = states.filter((s) => s === 'paid-onchain').length;
      const reported = states.filter((s) => s === 'reported-paid').length;
      const needsWallet = states.filter((s) => s === 'needs-wallet').length;
      const planned = states.filter((s) => s === 'planned').length;
      return {
        organizationId: org.organizationId,
        name: org.organizationName,
        contributorCount: org.contributorCount,
        score: formatScore(org.scoreUnits),
        allocation: formatMinor(org.allocationMinor.toString(), currency),
        allocationMinor: org.allocationMinor.toString(),
        paymentSummary: `${planned} planned · ${reported} reported · ${paid} verified · ${needsWallet} need wallet`,
      };
    });

  const dependencyRows: DependencyRow[] = risk.all.slice(0, 12).map((r) => ({
    name: r.name,
    dependents: r.dependents,
    depth: r.depth,
    reach: formatScore(Math.round(r.reach * 10_000)),
    coverage: r.coverage === undefined ? 'unknown' : `${Math.round(r.coverage * 100)}%`,
    status: r.status,
    rationale: r.rationale,
    funding: r.fundingMinor === undefined ? undefined : formatMinorCompact(r.fundingMinor.toString(), currency),
    need: r.needMinor === undefined ? undefined : formatMinorCompact(r.needMinor.toString(), currency),
  }));

  let simulation: ReportModel['simulation'];
  if (project.simulation && project.dependencyGraph) {
    const sim = simulateMaintenanceRisk(
      risk,
      metrics,
      project.simulation.packageName,
      project.simulation.capacityReduction,
    );
    if (sim) {
      simulation = {
        packageName: sim.packageName,
        capacityReduction: sim.capacityReduction,
        riskBefore: sim.riskBefore,
        riskAfter: sim.riskAfter,
        dependents: sim.dependents,
        coverage: sim.coverage,
        assumptions: sim.assumptions,
      };
    }
  }

  const evidenceRows: EvidenceRow[] = project.evidence.map((e) => ({
    id: e.id,
    label: e.label,
    provenance: e.provenance,
    simulated: Boolean(e.simulated),
    date: e.date,
    sourceUrl: e.sourceUrl,
    reference: e.reference,
    note: e.note,
    kind: e.kind,
  }));

  const limitations = [
    'Promised amounts are commitments, not cash. Received and spent figures are only as good as their documentation.',
    'Contributor activity and impact ratings are human judgements entered by the project owner; they are not on-chain facts and do not measure work quality.',
    `${risk.fundingUnknownCount} of ${risk.all.length} packages have no documented funding figure and are marked "Funding unknown" rather than estimated.`,
    project.isSample
      ? 'This project is fictional demo data. No wallet, transaction hash or source URL in it refers to a real chain record.'
      : 'On-chain verification requires a configured read-only RPC; records without a verified receipt are labelled Inferred.',
    'Dependency reach is computed only from the imported graph, so third-party dependents outside it are not counted.',
    'Risk figures are heuristic ordering signals, not probabilities of failure or security assessments.',
    ALLOCATION_DISCLAIMER,
  ];

  return {
    projectId: project.id,
    projectName: project.name,
    description: project.description,
    repoUrl: project.repoUrl,
    chain: project.chain,
    currency,
    generatedAt: new Date().toISOString(),
    isSample: project.isSample,
    poolMinor: project.planning.poolMinor,
    poolSource: project.planning.sourceLabel,
    fundingRows,
    traceSummary,
    formula: ALLOCATION_FORMULA_LINES.join(' · '),
    organizationRows,
    dependencyRows,
    simulation,
    evidenceRows,
    limitations,
  };
}

export function reportToJson(report: ReportModel): string {
  return JSON.stringify(
    {
      schema: 'open-trace-report@1',
      generatedAt: report.generatedAt,
      project: {
        id: report.projectId,
        name: report.projectName,
        description: report.description,
        repoUrl: report.repoUrl,
        chain: report.chain,
        currency: report.currency,
        isSample: report.isSample,
      },
      planningPool: { minor: report.poolMinor, source: report.poolSource, provenance: PROVENANCE_LABEL.inferred },
      funding: report.fundingRows,
      traceSummary: report.traceSummary,
      allocation: { formula: report.formula, organizations: report.organizationRows },
      dependencies: report.dependencyRows,
      simulation: report.simulation ?? null,
      evidence: report.evidenceRows,
      limitations: report.limitations,
    },
    null,
    2,
  );
}
