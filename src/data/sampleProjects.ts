/**
 * SAMPLE DATA — every project, wallet, transaction, evidence record and
 * dependency figure below is FICTIONAL and simulated for demonstration.
 *
 * Rules enforced here:
 *  - No demo wallet is a plausible live EVM address. They use the reserved
 *    documentation prefix `0xDEMO…`, which is not a valid 20-byte hex address.
 *  - No demo transaction hash claims to be real; they are labelled
 *    "demo-simulated" in the reference field.
 *  - Every demo evidence record carries `simulated: true`, so the UI renders
 *    it with the "Demo ·" provenance prefix.
 *  - Sample projects are `isSample: true`; the app shows a persistent banner.
 */
import type {
  ActivityLevel,
  Contributor,
  CurrencyCode,
  DependencyGraph,
  Evidence,
  ImpactLevel,
  Organization,
  PackageFunding,
  Project,
} from '../types';
import { computeAllocation } from '../lib/allocation';

const NOW = '2026-11-18T09:00:00.000Z';

let seq = 0;
function uid(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq.toString().padStart(4, '0')}`;
}

interface ContributorSeed {
  name: string;
  activity: ActivityLevel;
  impact: ImpactLevel;
  noWallet?: boolean;
  noProfile?: boolean;
  note?: string;
}

function makeContributor(seed: ContributorSeed, orgIndex: number): Contributor {
  const id = uid('c');
  const slug = seed.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    id,
    name: seed.name,
    profileUrl: seed.noProfile ? undefined : `https://github.com/example-open/${slug}`,
    wallet: seed.noWallet ? undefined : `0xDEMO${String(orgIndex).padStart(2, '0')}${slug.slice(0, 6).toUpperCase().padEnd(6, 'X')}C${id.slice(-2).toUpperCase()}0000000000000000`,
    activity: seed.activity,
    impact: seed.impact,
    notes: seed.note,
  };
}

function org(
  id: string,
  name: string,
  description: string,
  walletLabel: string,
  seeds: ContributorSeed[],
  orgIndex: number,
  evidenceIds: string[],
): Organization {
  return {
    id,
    name,
    description,
    wallet: {
      address: `0xDEMOORG${id.toUpperCase()}000000000000000000000000`,
      label: walletLabel,
      docUrl: `https://example.org/open-trace-demo/docs/${id}-treasury`,
      evidenceId: evidenceIds[0],
      simulated: true,
    },
    evidenceIds,
    contributors: seeds.map((seed) => makeContributor(seed, orgIndex)),
  };
}

/* ------------------------------------------------------------------------- */
/* Shared fictional package universe                                          */
/* ------------------------------------------------------------------------- */

export const DEMO_DEPENDENCY_GRAPH: DependencyGraph = {
  format: 'json',
  rootName: 'aurora-ledger',
  sourceLabel: 'demo-dependency-graph.json (simulated)',
  importedAt: '2026-11-02T10:15:00.000Z',
  reviewed: true,
  packages: [
    { name: 'aurora-ledger', version: '4.2.0' },
    { name: 'aurora-crypto-core', version: '1.8.3' },
    { name: 'aurora-serializer', version: '2.4.0' },
    { name: 'aurora-indexer', version: '0.9.1' },
    { name: 'bytecode-trie', version: '3.1.0' },
    { name: 'compact-wire', version: '0.6.2' },
    { name: 'endian-safe', version: '1.0.7' },
    { name: 'hash-rings', version: '2.2.1' },
    { name: 'mini-base58', version: '0.4.0' },
    { name: 'stream-buffers-lite', version: '1.2.9' },
    { name: 'borsh-lite', version: '0.2.5' },
    { name: 'secp-lite', version: '4.0.1' },
  ],
  // The graph is shaped so the demo can tell both funding stories honestly:
  //   bytecode-trie  — widely depended on AND documented as only 25% covered,
  //                    so it is genuinely "underfunded critical".
  //   endian-safe    — equally critical but with no funding record at all, so it
  //                    must stay "Funding unknown" rather than be called underfunded.
  edges: [
    { from: 'aurora-ledger', to: 'aurora-crypto-core', range: '^1.8.0' },
    { from: 'aurora-ledger', to: 'aurora-serializer', range: '^2.4.0' },
    { from: 'aurora-ledger', to: 'aurora-indexer', range: '^0.9.0' },
    { from: 'aurora-ledger', to: 'bytecode-trie', range: '^3.1.0' },
    { from: 'aurora-crypto-core', to: 'borsh-lite', range: '^0.2.5' },
    { from: 'aurora-crypto-core', to: 'secp-lite', range: '^4.0.0' },
    { from: 'aurora-crypto-core', to: 'bytecode-trie', range: '^3.0.0' },
    { from: 'aurora-crypto-core', to: 'endian-safe', range: '^1.0.0' },
    { from: 'aurora-serializer', to: 'bytecode-trie', range: '^3.1.0' },
    { from: 'aurora-serializer', to: 'compact-wire', range: '^0.6.0' },
    { from: 'aurora-indexer', to: 'bytecode-trie', range: '^3.1.0' },
    { from: 'aurora-indexer', to: 'compact-wire', range: '^0.6.2' },
    { from: 'aurora-indexer', to: 'stream-buffers-lite', range: '^1.2.0' },
    { from: 'bytecode-trie', to: 'endian-safe', range: '^1.0.0' },
    { from: 'bytecode-trie', to: 'hash-rings', range: '^2.2.0' },
    { from: 'compact-wire', to: 'bytecode-trie', range: '^3.0.0' },
    { from: 'compact-wire', to: 'endian-safe', range: '^1.0.7' },
    { from: 'borsh-lite', to: 'endian-safe', range: '^1.0.0' },
    { from: 'hash-rings', to: 'bytecode-trie', range: '^3.0.0' },
    { from: 'hash-rings', to: 'mini-base58', range: '^0.4.0' },
    { from: 'stream-buffers-lite', to: 'endian-safe', range: '^1.0.2' },
  ],
};

export const DEMO_PACKAGE_FUNDING: PackageFunding[] = [
  {
    packageName: 'bytecode-trie',
    fundingMinor: '12000000',
    maintenanceNeedMinor: '48000000',
    currency: 'INR',
    provenance: 'source',
    evidenceId: 'ev-pkg-bytecode',
    note: 'Annual support in the demo foundation report; need estimated by the demo maintainer survey.',
  },
  {
    packageName: 'compact-wire',
    fundingMinor: '4500000',
    maintenanceNeedMinor: '15000000',
    currency: 'INR',
    provenance: 'source',
    evidenceId: 'ev-pkg-compact',
    note: 'One corporate sponsorship line, no foundation grant.',
  },
  {
    packageName: 'endian-safe',
    currency: 'INR',
    provenance: 'inferred',
    note: 'Demo: no funding record found. Status must read "Funding unknown".',
  },
  {
    packageName: 'hash-rings',
    fundingMinor: '7500000',
    maintenanceNeedMinor: '9000000',
    currency: 'INR',
    provenance: 'source',
    evidenceId: 'ev-pkg-hashrings',
    note: 'Small recurring grant; need estimate from the maintainer.',
  },
  {
    packageName: 'mini-base58',
    currency: 'INR',
    provenance: 'inferred',
    note: 'Demo: unreviewed maintainer note from 2023. Insufficient evidence.',
  },
  {
    packageName: 'secp-lite',
    fundingMinor: '3000000',
    maintenanceNeedMinor: '12000000',
    currency: 'INR',
    provenance: 'source',
    evidenceId: 'ev-pkg-secp',
    note: 'Audit was one-off funding; recurring maintenance is not covered.',
  },
];

function demoEvidence(): Evidence[] {
  const base: Evidence[] = [
    {
      id: 'ev-grant-a',
      label: 'Demo grant agreement — source wallet to treasury',
      kind: 'grant-agreement',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/grant-agreement',
      date: '2026-02-14',
      simulated: true,
      note: 'Simulated agreement. States ₹1,00,00,000 promised across two tranches.',
    },
    {
      id: 'ev-treasury-a',
      label: 'Demo treasury report Q3',
      kind: 'treasury-report',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/treasury-q3',
      date: '2026-10-01',
      simulated: true,
      note: 'Simulated report showing ₹62,00,000 received and ₹41,50,000 disbursed.',
    },
    {
      id: 'ev-chain-a',
      label: 'Demo transaction — treasury receipt (simulated)',
      kind: 'chain-transaction',
      provenance: 'onchain',
      reference: 'demo-simulated:0xdemo-treasury-inflow-01',
      date: '2026-03-02',
      simulated: true,
      note: 'Simulated chain record. NOT fetched from an RPC; shown as Demo · On-chain verified (simulated).',
    },
    {
      id: 'ev-chain-b',
      label: 'Demo transaction — organisation payout (simulated)',
      kind: 'chain-transaction',
      provenance: 'onchain',
      reference: 'demo-simulated:0xdemo-org-payout-02',
      date: '2026-07-19',
      simulated: true,
      note: 'Simulated payout record used to demonstrate the "Paid — on-chain verified" state.',
    },
    {
      id: 'ev-org-a',
      label: 'Demo org charter — Org A',
      kind: 'treasury-report',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/org-a-charter',
      date: '2026-01-20',
      simulated: true,
    },
    {
      id: 'ev-org-b',
      label: 'Demo org charter — Org B',
      kind: 'treasury-report',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/org-b-charter',
      date: '2026-01-22',
      simulated: true,
    },
    {
      id: 'ev-org-c',
      label: 'Demo org charter — Org C',
      kind: 'treasury-report',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/org-c-charter',
      date: '2026-01-24',
      simulated: true,
    },
    {
      id: 'ev-org-d',
      label: 'Demo org charter — Org D',
      kind: 'treasury-report',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/org-d-charter',
      date: '2026-01-26',
      simulated: true,
    },
    {
      id: 'ev-org-e',
      label: 'Demo org charter — Org E',
      kind: 'treasury-report',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/org-e-charter',
      date: '2026-01-28',
      simulated: true,
    },
    {
      id: 'ev-activity-log',
      label: 'Demo activity survey (manual ratings)',
      kind: 'contributor-profile',
      provenance: 'inferred',
      date: '2026-09-30',
      simulated: true,
      note: 'Activity and impact ratings were entered manually for the demo. They are judgements, not measured facts.',
    },
    {
      id: 'ev-pkg-bytecode',
      label: 'Demo foundation support report — bytecode-trie',
      kind: 'maintenance-estimate',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/bytecode-trie-support',
      date: '2026-08-12',
      simulated: true,
      note: 'Simulated annual support line and maintenance-need estimate.',
    },
    {
      id: 'ev-pkg-compact',
      label: 'Demo sponsorship disclosure — compact-wire',
      kind: 'maintenance-estimate',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/compact-wire-sponsor',
      date: '2026-06-04',
      simulated: true,
    },
    {
      id: 'ev-pkg-hashrings',
      label: 'Demo recurring grant — hash-rings',
      kind: 'maintenance-estimate',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/hash-rings-grant',
      date: '2026-05-21',
      simulated: true,
    },
    {
      id: 'ev-pkg-secp',
      label: 'Demo audit funding — secp-lite',
      kind: 'maintenance-estimate',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/secp-lite-audit',
      date: '2026-04-08',
      simulated: true,
    },
    {
      id: 'ev-pkg-unknown',
      label: 'Demo maintainer note (unreviewed) — endian-safe',
      kind: 'other',
      provenance: 'inferred',
      date: '2023-11-02',
      simulated: true,
      note: 'An old unreviewed note. Deliberately insufficient: the package must read "Funding unknown".',
    },
  ];
  return base;
}

/* ------------------------------------------------------------------------- */
/* Sample 1 — the scenario project                                            */
/* ------------------------------------------------------------------------- */

function makeScenarioProject(): Project {
  const evidence = demoEvidence();

  const orgA = org(
    'org-a',
    'Org A — Aurora Core Collective',
    'Protocol core and cryptography. Small, senior group.',
    'Aurora Core treasury',
    [
      { name: 'Aarav Menon', activity: 'active', impact: 'high', note: 'Lead maintainer of the crypto core.' },
      { name: 'Priya Raghavan', activity: 'active', impact: 'high' },
      { name: 'Noor Fatima', activity: 'active', impact: 'standard' },
      { name: 'Dev Sharma', activity: 'active', impact: 'standard' },
      { name: 'Kavya Iyer', activity: 'moderate', impact: 'high' },
    ],
    1,
    ['ev-org-a'],
  );

  const orgB = org(
    'org-b',
    'Org B — Beacon Tooling Guild',
    'Largest group; client tooling, SDKs and integrations. Many occasional contributors.',
    'Beacon Guild treasury',
    [
      { name: 'Rohit Chandra', activity: 'active', impact: 'standard' },
      { name: 'Meera Pillai', activity: 'moderate', impact: 'standard' },
      { name: 'Sanjay Kulkarni', activity: 'moderate', impact: 'standard' },
      { name: 'Ananya Bose', activity: 'limited', impact: 'standard' },
      { name: 'Vikram Nair', activity: 'limited', impact: 'standard' },
      { name: 'Ishita Verma', activity: 'limited', impact: 'standard' },
      { name: 'Farhan Qureshi', activity: 'limited', impact: 'standard' },
      { name: 'Leela Krishnan', activity: 'limited', impact: 'standard' },
      { name: 'Aditya Rao', activity: 'limited', impact: 'standard' },
      { name: 'Sara Thomas', activity: 'limited', impact: 'standard' },
      { name: 'Nikhil Joshi', activity: 'limited', impact: 'low' },
      { name: 'Rhea Kapoor', activity: 'limited', impact: 'low' },
      { name: 'Omar Sheikh', activity: 'limited', impact: 'low' },
      { name: 'Tara Subramanian', activity: 'limited', impact: 'low' },
      { name: 'Yash Bhat', activity: 'limited', impact: 'low', noWallet: true, note: 'No wallet on file — appears in the ledger as "Needs wallet".' },
    ],
    2,
    ['ev-org-b'],
  );

  const orgC = org(
    'org-c',
    'Org C — Cipher Research Unit',
    'Cryptography research and reviews.',
    'Cipher Research treasury',
    [
      { name: 'Dr. Neha Bansal', activity: 'moderate', impact: 'standard' },
      { name: 'Ravi Deshpande', activity: 'moderate', impact: 'standard' },
      { name: 'Sofia Mathew', activity: 'limited', impact: 'high' },
      { name: 'Arjun Sethi', activity: 'limited', impact: 'high' },
      { name: 'Divya Mohan', activity: 'limited', impact: 'standard' },
      { name: 'Kiran Pillai', activity: 'limited', impact: 'standard' },
      { name: 'Bilal Ahmed', activity: 'limited', impact: 'standard' },
      { name: 'Anjali Nair', activity: 'limited', impact: 'standard' },
      { name: 'Manav Gupta', activity: 'limited', impact: 'low' },
      { name: 'Zoya Khan', activity: 'limited', impact: 'low', noProfile: true },
    ],
    3,
    ['ev-org-c'],
  );

  const orgD = org(
    'org-d',
    'Org D — Delta Documentation Studio',
    'Documentation and localisation. Four contributors, limited hours.',
    'Delta Studio treasury',
    [
      { name: 'Sneha Patil', activity: 'moderate', impact: 'standard' },
      { name: 'Harish Kumar', activity: 'limited', impact: 'high' },
      { name: 'Maya Fernandes', activity: 'limited', impact: 'low' },
      { name: 'Zaid Ali', activity: 'limited', impact: 'low' },
    ],
    4,
    ['ev-org-d'],
  );

  const orgE = org(
    'org-e',
    'Org E — Echo Integrations Co-op',
    'Integration testing and release engineering.',
    'Echo Co-op treasury',
    [
      { name: 'Pallavi Menon', activity: 'moderate', impact: 'standard' },
      { name: 'Akhil Varma', activity: 'moderate', impact: 'standard' },
      { name: 'Tanvi Shah', activity: 'limited', impact: 'high' },
      { name: 'Rahul Menon', activity: 'limited', impact: 'high' },
      { name: 'Shreya Dutta', activity: 'limited', impact: 'standard' },
      { name: 'Imran Baig', activity: 'limited', impact: 'standard' },
      { name: 'Pooja Rane', activity: 'limited', impact: 'standard' },
      { name: 'Gaurav Singh', activity: 'limited', impact: 'standard' },
      { name: 'Nandini Rao', activity: 'limited', impact: 'low' },
      { name: 'Faisal Khan', activity: 'limited', impact: 'low', noWallet: true, note: 'No wallet on file.' },
    ],
    5,
    ['ev-org-e'],
  );

  const project: Project = {
    id: 'sample-aurora-ledger',
    name: 'Aurora Ledger',
    description:
      'A fictional open-source EVM-compatible ledger library. The demo traces a promised foundation grant into the treasury, out to five contributing organisations, and down into an underfunded critical dependency.',
    repoUrl: 'https://github.com/example-open/aurora-ledger',
    chain: 'EVM (demo chain, no live RPC)',
    isSample: true,
    currency: 'INR',
    funding: {
      promisedMinor: '1000000000', // ₹1,00,00,000
      receivedMinor: '620000000', // ₹62,00,000
      spentMinor: '415000000', // ₹41,50,000
      reserveMinor: '205000000', // ₹20,50,000
      currency: 'INR',
      evidenceId: 'ev-grant-a',
    },
    planning: {
      poolMinor: '1000000000',
      sourceLabel: 'Promised grant — illustrative planning pool (not money received)',
      provenance: 'inferred',
      note:
        'The demo models the full ₹1,00,00,000 promise as the planning pool so the scenario is legible. Only ₹62,00,000 is reported received; the difference is a promise, not cash.',
    },
    sourceWallet: {
      address: '0xDEMOSOURCEFOUNDATION0000000000000000000',
      label: 'Demo foundation source wallet',
      chainId: 1337,
      docUrl: 'https://example.org/open-trace-demo/docs/source-wallet',
      evidenceId: 'ev-grant-a',
      simulated: true,
    },
    treasuryWallet: {
      address: '0xDEMOTREASURYAURORALEDGER00000000000000',
      label: 'Aurora Ledger treasury',
      chainId: 1337,
      docUrl: 'https://example.org/open-trace-demo/docs/treasury-wallet',
      evidenceId: 'ev-treasury-a',
      simulated: true,
    },
    organizations: [orgA, orgB, orgC, orgD, orgE],
    dependencyGraph: DEMO_DEPENDENCY_GRAPH,
    packageFunding: DEMO_PACKAGE_FUNDING,
    transactions: [
      {
        id: 'tx-demo-1',
        hash: 'demo-simulated:0xdemo-treasury-inflow-01',
        chainId: 1337,
        from: '0xDEMOSOURCEFOUNDATION0000000000000000000',
        to: '0xDEMOTREASURYAURORALEDGER00000000000000',
        valueWei: '372000000000000000000',
        asset: 'native',
        tokenSymbol: 'DEMOETH',
        blockNumber: 'demo-block-8842011',
        receiptStatus: 'success',
        status: 'verified',
        date: '2026-03-02',
        evidenceId: 'ev-chain-a',
        note: 'Simulated transfer representing tranche 2. Not a real chain record.',
        simulated: true,
      },
      {
        id: 'tx-demo-2',
        hash: 'demo-simulated:0xdemo-org-payout-02',
        chainId: 1337,
        from: '0xDEMOTREASURYAURORALEDGER00000000000000',
        to: orgA.wallet!.address,
        valueWei: '128000000000000000000',
        asset: 'native',
        tokenSymbol: 'DEMOETH',
        blockNumber: 'demo-block-9021550',
        receiptStatus: 'success',
        status: 'verified',
        date: '2026-07-19',
        evidenceId: 'ev-chain-b',
        note: 'Simulated first payout to Org A. Not a real chain record.',
        simulated: true,
      },
      {
        id: 'tx-demo-3',
        hash: 'demo-simulated:0xdemo-org-payout-03',
        chainId: 1337,
        from: '0xDEMOTREASURYAURORALEDGER00000000000000',
        to: orgB.wallet!.address,
        valueWei: '96000000000000000000',
        asset: 'native',
        tokenSymbol: 'DEMOETH',
        blockNumber: 'demo-block-9031220',
        receiptStatus: 'success',
        status: 'reported',
        date: '2026-08-04',
        evidenceId: 'ev-treasury-a',
        note: 'Reported in the demo treasury report; no chain receipt was checked.',
        simulated: true,
      },
    ],
    payouts: [
      {
        id: 'pay-demo-1',
        contributorId: orgA.contributors[0].id,
        amountMinor: '4200000',
        currency: 'INR',
        status: 'onchain',
        transactionId: 'tx-demo-1',
        evidenceId: 'ev-chain-a',
        date: '2026-03-11',
        note: 'Simulated on-chain contributor payment.',
        simulated: true,
      },
      {
        id: 'pay-demo-2',
        contributorId: orgA.contributors[1].id,
        amountMinor: '3800000',
        currency: 'INR',
        status: 'reported',
        evidenceId: 'ev-treasury-a',
        date: '2026-07-30',
        note: 'Reported by the organisation; not verified on-chain.',
        simulated: true,
      },
      {
        id: 'pay-demo-3',
        contributorId: orgD.contributors[0].id,
        amountMinor: '900000',
        currency: 'INR',
        status: 'reported',
        evidenceId: 'ev-treasury-a',
        date: '2026-08-02',
        note: 'Reported documentation stipend.',
        simulated: true,
      },
    ],
    evidence,
    tags: ['scenario', 'EVM-compatible', '5 organisations'],
    // Default the counterfactual to the package the demo is about: the one that
    // is both critical and documented as underfunded. Pointing it at a package
    // with unknown coverage would produce a flat, less instructive curve.
    simulation: {
      packageName: 'bytecode-trie',
      capacityReduction: 0.6,
      updatedAt: '2026-11-18T09:00:00.000Z',
    },
    createdAt: '2026-01-10T08:00:00.000Z',
    updatedAt: NOW,
  };
  return project;
}

/* ------------------------------------------------------------------------- */
/* Sample 2 — small grant, underfunded dependency                             */
/* ------------------------------------------------------------------------- */

function makeCommonsMapsProject(): Project {
  const evidence: Evidence[] = [
    {
      id: 'cm-grant',
      label: 'Demo grant letter — Open Maps Commons',
      kind: 'grant-agreement',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/commons-grant',
      date: '2026-03-15',
      simulated: true,
      note: 'Simulated $45,000 promise, paid in two milestones.',
    },
    {
      id: 'cm-ledger',
      label: 'Demo public ledger export',
      kind: 'treasury-report',
      provenance: 'inferred',
      date: '2026-09-18',
      simulated: true,
      note: 'Export was truncated; treated as unverified.',
    },
    {
      id: 'cm-org',
      label: 'Demo cooperative minutes',
      kind: 'payout-record',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/maps-minutes',
      date: '2026-08-01',
      simulated: true,
    },
    {
      id: 'cm-pkg',
      label: 'Demo maintainer survey — tile-encode',
      kind: 'maintenance-estimate',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/tile-encode-survey',
      date: '2026-07-11',
      simulated: true,
    },
  ];

  const org1 = org(
    'cm-org-1',
    'Org M1 — Cartography Working Group',
    'Rendering and tile encoding contributors.',
    'Maps WG treasury',
    [
      { name: 'Lena Ortiz', activity: 'active', impact: 'high' },
      { name: 'Mateo Ruiz', activity: 'active', impact: 'standard' },
      { name: 'Ada Nwosu', activity: 'moderate', impact: 'standard' },
      { name: 'Jin Park', activity: 'limited', impact: 'standard' },
    ],
    1,
    ['cm-org'],
  );
  const org2 = org(
    'cm-org-2',
    'Org M2 — Geodata Collective',
    'Data pipelines and projection utilities.',
    'Geodata treasury',
    [
      { name: 'Ivy Chan', activity: 'active', impact: 'standard' },
      { name: 'Tomas Berg', activity: 'moderate', impact: 'high' },
      { name: 'Rina Haddad', activity: 'moderate', impact: 'low', noWallet: true },
    ],
    2,
    ['cm-org'],
  );

  return {
    id: 'sample-open-maps-commons',
    name: 'Open Maps Commons',
    description:
      'A fictional geospatial rendering library. Demonstrates a smaller grant where the received amount is well below the promise and a low-level encoding dependency has no documented funding at all.',
    repoUrl: 'https://github.com/example-open/open-maps-commons',
    chain: 'EVM (demo chain, no live RPC)',
    isSample: true,
    currency: 'USD',
    funding: {
      promisedMinor: '4500000',
      receivedMinor: '1800000',
      spentMinor: '1520000',
      reserveMinor: '280000',
      currency: 'USD',
      evidenceId: 'cm-grant',
    },
    planning: {
      poolMinor: '1800000',
      sourceLabel: 'Received to date — planning pool for allocation modelling',
      provenance: 'inferred',
      note: 'Only money reported as received is used as the planning pool here, to contrast with the scenario project.',
    },
    sourceWallet: {
      address: '0xDEMOMAPSGRANT00000000000000000000000000',
      label: 'Demo civic tech fund',
      chainId: 1337,
      docUrl: 'https://example.org/open-trace-demo/docs/commons-grant',
      evidenceId: 'cm-grant',
      simulated: true,
    },
    treasuryWallet: {
      address: '0xDEMOMAPSTREASURY0000000000000000000000',
      label: 'Open Maps Commons treasury',
      chainId: 1337,
      docUrl: 'https://example.org/open-trace-demo/docs/maps-treasury',
      evidenceId: 'cm-ledger',
      simulated: true,
    },
    organizations: [org1, org2],
    dependencyGraph: {
      format: 'json',
      rootName: 'open-maps-commons',
      sourceLabel: 'demo-maps-graph.json (simulated)',
      importedAt: '2026-10-14T12:00:00.000Z',
      reviewed: true,
      packages: [
        { name: 'open-maps-commons', version: '2.1.0' },
        { name: 'tile-encode', version: '1.4.2' },
        { name: 'projection-kit', version: '0.8.0' },
        { name: 'float-pad', version: '3.0.0' },
        { name: 'color-space-lite', version: '0.5.1' },
        { name: 'raster-scan', version: '2.0.3' },
      ],
      edges: [
        { from: 'open-maps-commons', to: 'tile-encode', range: '^1.4.0' },
        { from: 'open-maps-commons', to: 'projection-kit', range: '^0.8.0' },
        { from: 'open-maps-commons', to: 'color-space-lite', range: '^0.5.0' },
        { from: 'tile-encode', to: 'float-pad', range: '^3.0.0' },
        { from: 'projection-kit', to: 'float-pad', range: '^3.0.0' },
        { from: 'projection-kit', to: 'raster-scan', range: '^2.0.0' },
        { from: 'color-space-lite', to: 'float-pad', range: '^3.0.0' },
        { from: 'raster-scan', to: 'float-pad', range: '^3.0.0' },
      ],
    },
    packageFunding: [
      {
        packageName: 'float-pad',
        currency: 'USD',
        provenance: 'inferred',
        note: 'No funding record. Deliberately "Funding unknown".',
      },
      {
        packageName: 'tile-encode',
        fundingMinor: '120000',
        maintenanceNeedMinor: '400000',
        currency: 'USD',
        provenance: 'source',
        evidenceId: 'cm-pkg',
        note: 'Documented via the demo maintainer survey.',
      },
      {
        packageName: 'raster-scan',
        fundingMinor: '60000',
        maintenanceNeedMinor: '150000',
        currency: 'USD',
        provenance: 'source',
        evidenceId: 'cm-pkg',
      },
    ],
    transactions: [
      {
        id: 'cm-tx-1',
        hash: 'demo-simulated:0xdemo-maps-inflow-01',
        chainId: 1337,
        from: '0xDEMOMAPSGRANT00000000000000000000000000',
        to: '0xDEMOMAPSTREASURY0000000000000000000000',
        valueWei: '9000000000000000000',
        asset: 'native',
        tokenSymbol: 'DEMOETH',
        blockNumber: 'demo-block-7712002',
        receiptStatus: 'success',
        status: 'reported',
        date: '2026-05-06',
        evidenceId: 'cm-ledger',
        note: 'Reported inflow; no receipt verification. Simulated.',
        simulated: true,
      },
    ],
    payouts: [
      {
        id: 'cm-pay-1',
        contributorId: org1.contributors[0].id,
        amountMinor: '180000',
        currency: 'USD',
        status: 'reported',
        evidenceId: 'cm-org',
        date: '2026-09-01',
        note: 'Reported in the demo cooperative minutes.',
        simulated: true,
      },
    ],
    evidence,
    tags: ['small grant', 'underfunded dependency'],
    simulation: { packageName: 'float-pad', capacityReduction: 0.6, updatedAt: NOW },
    createdAt: '2026-03-15T08:00:00.000Z',
    updatedAt: NOW,
  };
}

/* ------------------------------------------------------------------------- */
/* Sample 3 — two-organisation multisig, dependency-rich                     */
/* ------------------------------------------------------------------------- */

function makeQuietStackProject(): Project {
  const evidence: Evidence[] = [
    {
      id: 'qs-grant',
      label: 'Demo foundation resolution',
      kind: 'grant-agreement',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/quiet-stack-resolution',
      date: '2026-04-02',
      simulated: true,
    },
    {
      id: 'qs-chain',
      label: 'Demo multisig transfer (simulated)',
      kind: 'chain-transaction',
      provenance: 'onchain',
      reference: 'demo-simulated:0xdemo-quiet-inflow-01',
      date: '2026-04-19',
      simulated: true,
    },
    {
      id: 'qs-org',
      label: 'Demo contributor agreement',
      kind: 'payout-record',
      provenance: 'source',
      sourceUrl: 'https://example.org/open-trace-demo/docs/quiet-stack-agreement',
      date: '2026-06-01',
      simulated: true,
    },
  ];

  const dev = org(
    'qs-org-dev',
    'Org Q1 — Stack Devices',
    'Hardware and firmware contributors.',
    'Devices treasury',
    [
      { name: 'Ines Almeida', activity: 'active', impact: 'high' },
      { name: 'Marco Bianchi', activity: 'moderate', impact: 'standard' },
      { name: 'Ruth Adeyemi', activity: 'moderate', impact: 'standard' },
    ],
    1,
    ['qs-org'],
  );
  const infra = org(
    'qs-org-infra',
    'Org Q2 — Quiet Infrastructure',
    'Release engineering and CI.',
    'Infra treasury',
    [
      { name: 'Kenji Mori', activity: 'active', impact: 'standard' },
      { name: 'Selin Kaya', activity: 'active', impact: 'standard' },
      { name: 'Owen Blake', activity: 'limited', impact: 'standard' },
      { name: 'Nadia Haddad', activity: 'limited', impact: 'low', noWallet: true },
    ],
    2,
    ['qs-org'],
  );

  return {
    id: 'sample-quiet-stack',
    name: 'Quiet Stack',
    description:
      'A fictional embedded/offline-first storage stack. Shows a multisig treasury held by two organisations and a dependency graph where most packages have no funding evidence at all.',
    repoUrl: 'https://github.com/example-open/quiet-stack',
    chain: 'EVM (demo chain, no live RPC)',
    isSample: true,
    currency: 'EUR',
    funding: {
      promisedMinor: '9000000',
      receivedMinor: '9000000',
      spentMinor: '3100000',
      reserveMinor: '5900000',
      currency: 'EUR',
      evidenceId: 'qs-grant',
    },
    planning: {
      poolMinor: '5000000',
      sourceLabel: 'Treasury reserve earmarked for the next maintenance cycle',
      provenance: 'inferred',
      note: 'Models only €50,000 of the €59,000 reserve — the rest is kept liquid.',
    },
    sourceWallet: {
      address: '0xDEMOQUIETFOUNDATION000000000000000000',
      label: 'Demo foundation wallet',
      chainId: 1337,
      docUrl: 'https://example.org/open-trace-demo/docs/quiet-stack-resolution',
      evidenceId: 'qs-grant',
      simulated: true,
    },
    treasuryWallet: {
      address: '0xDEMOQUIETMULTISIG0000000000000000000',
      label: 'Quiet Stack 2-of-3 multisig',
      chainId: 1337,
      docUrl: 'https://example.org/open-trace-demo/docs/quiet-multisig',
      evidenceId: 'qs-chain',
      simulated: true,
    },
    organizations: [dev, infra],
    dependencyGraph: {
      format: 'json',
      rootName: 'quiet-stack',
      sourceLabel: 'demo-quiet-graph.json (simulated)',
      importedAt: '2026-10-30T09:30:00.000Z',
      reviewed: true,
      packages: [
        { name: 'quiet-stack', version: '0.14.2' },
        { name: 'crc-frame', version: '5.1.0' },
        { name: 'flash-safe', version: '2.2.0' },
        { name: 'bytecursor', version: '1.1.4' },
        { name: 'ringbuf-mini', version: '0.7.0' },
        { name: 'panic-hooks', version: '3.3.1' },
      ],
      edges: [
        { from: 'quiet-stack', to: 'flash-safe', range: '^2.2.0' },
        { from: 'quiet-stack', to: 'crc-frame', range: '^5.1.0' },
        { from: 'quiet-stack', to: 'ringbuf-mini', range: '^0.7.0' },
        { from: 'flash-safe', to: 'crc-frame', range: '^5.0.0' },
        { from: 'flash-safe', to: 'bytecursor', range: '^1.1.0' },
        { from: 'crc-frame', to: 'bytecursor', range: '^1.1.4' },
        { from: 'ringbuf-mini', to: 'bytecursor', range: '^1.0.0' },
        { from: 'ringbuf-mini', to: 'panic-hooks', range: '^3.3.0' },
      ],
    },
    packageFunding: [
      {
        packageName: 'bytecursor',
        fundingMinor: '800000',
        maintenanceNeedMinor: '2400000',
        currency: 'EUR',
        provenance: 'inferred',
        note: 'Estimate entered by the demo maintainer. Not externally documented.',
      },
    ],
    transactions: [
      {
        id: 'qs-tx-1',
        hash: 'demo-simulated:0xdemo-quiet-inflow-01',
        chainId: 1337,
        from: '0xDEMOQUIETFOUNDATION000000000000000000',
        to: '0xDEMOQUIETMULTISIG0000000000000000000',
        valueWei: '45000000000000000000',
        asset: 'native',
        tokenSymbol: 'DEMOETH',
        blockNumber: 'demo-block-6610433',
        receiptStatus: 'success',
        status: 'verified',
        date: '2026-04-19',
        evidenceId: 'qs-chain',
        note: 'Simulated verified inflow. Not a real chain record.',
        simulated: true,
      },
    ],
    payouts: [],
    evidence,
    tags: ['multisig', 'sparse funding evidence'],
    simulation: { packageName: 'bytecursor', capacityReduction: 0.4, updatedAt: NOW },
    createdAt: '2026-04-02T08:00:00.000Z',
    updatedAt: NOW,
  };
}

/** Three fictional, searchable sample projects. */
export function sampleProjects(): Project[] {
  seq = 0;
  return [makeScenarioProject(), makeCommonsMapsProject(), makeQuietStackProject()];
}

/**
 * The default scenario's allocation ranking, asserted in tests:
 * Org A is highest, B second, C and E equal, D lowest.
 */
export function scenarioProject(): Project {
  return makeScenarioProject();
}

/** Currency label used across demo data. */
export const DEMO_CURRENCY: CurrencyCode = 'INR';

/** Smallest-remainder self-check used by the demo banner "data integrity" note. */
export function scenarioAllocationTotal(project: Project): { total: string; assigned: string } {
  const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
  return { total: project.planning.poolMinor, assigned: allocation.checkSumMinor.toString() };
}
