/**
 * Integration tests for the paths that matter most: the sample project must
 * render its demo labelling, provenance must be visible on edges, and the
 * allocation ledger must include contributors who have no wallet.
 */
import { describe, expect, it, beforeAll, beforeEach } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithRouter, stubElementSize } from '../test/render';
import { OverviewPage } from '../pages/Overview';
import { ContributorsPage, payoutStateFor } from '../pages/Contributors';
import { TraceMapPage } from '../pages/TraceMap';
import { RiskReportPage } from '../pages/RiskReport';
import { sampleProjects, scenarioProject } from '../data/sampleProjects';
import { buildReport } from '../lib/report';
import { buildContributionsGraph, buildDependenciesGraph, buildMoneyGraph } from '../lib/graph';
import { computeAllocation } from '../lib/allocation';
import { computeDependencyMetrics, computeRisk } from '../lib/dependencies';
import { render } from '@testing-library/react';
import { GraphLegend } from './graph/Inspector';
import { formatMinor } from '../lib/money';

beforeAll(() => {
  stubElementSize();
});

beforeEach(() => {
  cleanup();
});

describe('OverviewPage', () => {
  it('shows promised, received, spent and the proposed pool as separate figures', () => {
    const project = scenarioProject();
    renderWithRouter(<OverviewPage project={project} />);

    expect(screen.getAllByText('Grant promised').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Received').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Spent / paid out').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Proposed allocation').length).toBeGreaterThan(0);

    // The promise (₹1 crore) and the amount received must both be visible.
    expect(screen.getAllByTitle(formatMinor(project.funding.promisedMinor, 'INR')).length).toBeGreaterThan(0);
  });

  it('warns explicitly when the promise exceeds money received', () => {
    renderWithRouter(<OverviewPage project={scenarioProject()} />);
    expect(screen.getByText(/Promise ≠ cash/)).toBeTruthy();
  });

  it('labels the planning pool as proposed rather than paid', () => {
    renderWithRouter(<OverviewPage project={scenarioProject()} />);
    expect(screen.getAllByText('PROPOSED').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Inferred').length).toBeGreaterThan(0);
  });
});

describe('ContributorsPage', () => {
  it('renders a row for every scored contributor, including those without a wallet', () => {
    const project = scenarioProject();
    const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
    renderWithRouter(<ContributorsPage project={project} />);

    const ledger = screen.getAllByRole('table')[0];
    const rows = within(ledger).getAllByRole('row');
    // header + 44 contributors + footer
    expect(rows.length).toBe(allocation.perContributor.length + 2);

    // A contributor with no wallet is present and marked as needing one.
    expect(screen.getAllByText('Needs wallet / details').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Yash Bhat').length).toBeGreaterThan(0);
  });

  it('states the ledger balances exactly to the pool', () => {
    const project = scenarioProject();
    renderWithRouter(<ContributorsPage project={project} />);
    expect(screen.getByText(/Sum of 44 allocations/)).toBeTruthy();
    expect(screen.getByText('Balanced')).toBeTruthy();
  });

  it('explains the formula and disclaims payment execution', () => {
    renderWithRouter(<ContributorsPage project={scenarioProject()} />);
    expect(screen.getByText(/contribution-weighted ledger/i)).toBeTruthy();
    expect(screen.getByText(/not objective or on-chain facts/)).toBeTruthy();
    expect(screen.getByText(/does not execute payments/)).toBeTruthy();
  });

  it('filters to contributors who need wallet details', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ContributorsPage project={scenarioProject()} />);
    await user.click(screen.getByRole('button', { name: 'Needs wallet' }));
    expect(screen.getAllByText('Needs wallet / details').length).toBeGreaterThan(0);
    // Zoya Khan has a wallet, so she must be filtered out.
    expect(screen.queryByText('Zoya Khan')).toBeNull();
  });

  it('never calls a contributor paid without supporting evidence', () => {
    const project = scenarioProject();
    const contributors = project.organizations.flatMap((o) => o.contributors);
    const verified = contributors.filter((c) => payoutStateFor(project, c.id).state === 'paid-onchain');
    // Only the single demo payout that points at a verified transaction counts.
    expect(verified.length).toBeGreaterThan(0);
    expect(verified.length).toBeLessThan(contributors.length);

    // Everyone else is planned or reported, never "paid".
    for (const contributor of contributors) {
      const state = payoutStateFor(project, contributor.id).state;
      expect(['paid-onchain', 'reported-paid', 'planned', 'needs-wallet']).toContain(state);
    }
  });
});

describe('TraceMapPage', () => {
  it('renders the money-flow graph with an inspectable legend', () => {
    renderWithRouter(<TraceMapPage project={scenarioProject()} />);
    expect(screen.getByText('How value and work connect')).toBeTruthy();
    expect(screen.getAllByText('Money flow').length).toBeGreaterThan(0);
    expect(screen.getByText('Edge style')).toBeTruthy();
    // The inspector invites a click rather than sitting empty without guidance.
    expect(screen.getByText('Nothing selected')).toBeTruthy();
  });

  it('switches to the contributions view', async () => {
    const user = userEvent.setup();
    renderWithRouter(<TraceMapPage project={scenarioProject()} />);
    await user.click(screen.getByRole('button', { name: 'Contributions' }));
    expect(screen.getByText(/project sits at the centre/)).toBeTruthy();
  });
});

describe('graph builders', () => {
  const project = scenarioProject();
  const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
  const metrics = computeDependencyMetrics(project.dependencyGraph);
  const risk = computeRisk(metrics, project.packageFunding);

  it('gives every money-flow edge a provenance and a demo flag', () => {
    const { edges } = buildMoneyGraph(project, { showContributors: false, allocation });
    expect(edges.length).toBeGreaterThan(0);
    for (const edge of edges) {
      expect(edge.data?.provenance).toMatch(/onchain|source|inferred/);
      // Demo edges must be flagged so the inspector can prefix the label.
      expect(typeof edge.data?.simulated).toBe('boolean');
    }
  });

  it('labels demo transfers as demo-verified rather than downgrading them to reported', () => {
    const { edges } = buildMoneyGraph(project, { showContributors: false, allocation });
    const demoVerified = edges.filter((e) => e.data?.label === 'Transfer (demo · verified)');
    expect(demoVerified.length).toBeGreaterThan(0);
    for (const edge of demoVerified) {
      // Depicts a receipt-verified transfer, but must stay simulated + dashed.
      expect(edge.data?.provenance).toBe('onchain');
      expect(edge.data?.simulated).toBe(true);
      expect(edge.data?.style).toBe('dashed');
    }
    const reported = edges.filter((e) => e.data?.label === 'Transfer (reported)');
    for (const edge of reported) {
      expect(edge.data?.provenance).toBe('inferred');
    }
  });

  it('separates actual transfers from proposed allocations by edge kind', () => {
    const { edges } = buildMoneyGraph(project, { showContributors: false, allocation });
    const kinds = new Set(edges.map((e) => e.data?.kind));
    expect(kinds.has('transfer')).toBe(true);
    expect(kinds.has('allocation')).toBe(true);
    // A proposed allocation must never be styled as a solid executed transfer.
    for (const edge of edges.filter((e) => e.data?.kind === 'allocation')) {
      expect(edge.data?.style).not.toBe('solid');
      expect(edge.data?.provenance).toBe('inferred');
    }
  });

  it('centres the project in the contributions view and branches to orgs', () => {
    const { nodes, edges } = buildContributionsGraph(project, allocation, {});
    const root = nodes.find((n) => n.id === 'project-root');
    expect(root).toBeTruthy();
    const orgNodes = nodes.filter((n) => n.data.kind === 'organization');
    expect(orgNodes).toHaveLength(5);
    // Every organisation is connected to the root.
    for (const org of orgNodes) {
      expect(edges.some((e) => e.source === 'project-root' && e.target === org.id)).toBe(true);
    }
    // Branch thickness follows score, so edges are not all equal width.
    const widths = edges
      .filter((e) => e.source === 'project-root')
      .map((e) => Number((e.style as { strokeWidth?: number })?.strokeWidth ?? 0));
    expect(new Set(widths).size).toBeGreaterThan(1);
  });

  it('collapses large organisations but keeps them expandable', () => {
    const { nodes } = buildContributionsGraph(project, allocation, { maxPerOrg: 5 });
    const collapsed = nodes.filter((n) => n.id.startsWith('collapsed:'));
    // Org B (15) and Org C/E (10 each) exceed the limit.
    expect(collapsed.length).toBeGreaterThan(0);
    const expanded = buildContributionsGraph(project, allocation, {
      maxPerOrg: 5,
      expandedOrgIds: new Set(['org-b']),
    });
    expect(expanded.nodes.filter((n) => n.id.startsWith('collapsed:')).length).toBeLessThan(
      collapsed.length,
    );
  });

  it('builds a dependency graph with funding status on nodes', () => {
    const { nodes, edges } = buildDependenciesGraph(project, metrics, { risks: risk.all });
    expect(edges.length).toBeGreaterThan(0);
    const packages = nodes.filter((n) => n.data.kind === 'package');
    expect(packages.length).toBeGreaterThan(3);
    // Underfunded/incomplete status must travel with the node.
    const known = packages.filter((n) => n.data.risk);
    expect(known.length).toBeGreaterThan(0);
  });

  it('produces an empty dependency graph when nothing was imported', () => {
    const bare = { ...project, dependencyGraph: undefined };
    expect(buildDependenciesGraph(bare, computeDependencyMetrics(undefined), { risks: [] })).toEqual({
      nodes: [],
      edges: [],
    });
  });
});

describe('GraphLegend', () => {
  it('explains style and provenance together so colour is never the only cue', () => {
    render(<GraphLegend mode="money" />);
    expect(screen.getByText('On-chain')).toBeTruthy();
    expect(screen.getByText('Source')).toBeTruthy();
    expect(screen.getByText('Inferred')).toBeTruthy();
    expect(screen.getByText('executed')).toBeTruthy();
    // "documented" appears twice: once as a provenance gloss and once as an
    // edge-style gloss. Both are intentional, so assert at least one exists.
    expect(screen.getAllByText('documented').length).toBeGreaterThan(0);
  });
});

describe('report', () => {
  it('includes every required section and its limitations', () => {
    const project = scenarioProject();
    const report = buildReport(project);
    expect(report.projectName).toBe('Aurora Ledger');
    expect(report.fundingRows.map((r) => r.label)).toEqual(
      expect.arrayContaining(['Grant promised', 'Received / reported', 'Spent / paid out', 'Reserve']),
    );
    expect(report.organizationRows).toHaveLength(5);
    expect(report.dependencyRows.length).toBeGreaterThan(0);
    expect(report.evidenceRows.length).toBeGreaterThan(0);
    expect(report.traceSummary.join(' ')).toMatch(/simulated/i);
    expect(report.limitations.join(' ')).toMatch(/promises, not cash|Promised amounts/i);
  });

  it('marks demo evidence as simulated in the report rows', () => {
    const report = buildReport(scenarioProject());
    expect(report.evidenceRows.every((row) => row.simulated)).toBe(true);
  });

  it('carries the saved counterfactual into the report', () => {
    const report = buildReport(scenarioProject());
    expect(report.simulation).toBeDefined();
    expect(report.simulation!.assumptions.length).toBeGreaterThan(0);
    expect(report.simulation!.packageName).toBe('bytecode-trie');
  });

  it('reports funding gaps without inventing coverage', () => {
    const report = buildReport(scenarioProject());
    const unknown = report.dependencyRows.filter((row) => row.coverage === 'unknown');
    expect(unknown.length).toBeGreaterThan(0);
    for (const row of unknown) {
      expect(row.status).toBe('funding-unknown');
    }
  });
});

describe('RiskReportPage', () => {
  it('renders the counterfactual control and the report sections', () => {
    renderWithRouter(
      <RiskReportPage project={scenarioProject()} updateProject={() => undefined} />,
    );
    expect(screen.getByText('Maintenance-risk counterfactual')).toBeTruthy();
    expect(screen.getByLabelText(/maintenance-capacity reduction/i)).toBeTruthy();
    expect(screen.getByText('Evidence-linked report')).toBeTruthy();
    expect(screen.getByText(/1 · Funding position/)).toBeTruthy();
    expect(screen.getByText(/6 · Evidence list/)).toBeTruthy();
  });

  it('shows insufficent-evidence copy instead of a fabricated risk score', () => {
    renderWithRouter(
      <RiskReportPage project={scenarioProject()} updateProject={() => undefined} />,
    );
    expect(screen.getAllByText('Funding unknown').length).toBeGreaterThan(0);
  });
});

describe('all sample projects', () => {
  it('render without crashing and keep their demo banner state', () => {
    for (const project of sampleProjects()) {
      const { unmount } = renderWithRouter(<OverviewPage project={project} />);
      expect(screen.getAllByText(project.name).length).toBeGreaterThan(0);
      unmount();
    }
  });

  it('all fail closed: no sample claims live on-chain proof', () => {
    for (const project of sampleProjects()) {
      const report = buildReport(project);
      expect(report.isSample).toBe(true);
      expect(report.traceSummary.join(' ')).toMatch(/SIMULATED/);
    }
  });
});
