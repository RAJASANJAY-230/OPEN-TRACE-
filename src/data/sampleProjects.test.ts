import { describe, expect, it } from 'vitest';
import { sampleProjects, scenarioProject, DEMO_DEPENDENCY_GRAPH } from './sampleProjects';
import { computeAllocation } from '../lib/allocation';
import { computeDependencyMetrics, computeRisk, simulateMaintenanceRisk } from '../lib/dependencies';

describe('sample data integrity', () => {
  const projects = sampleProjects();

  it('ships at least three searchable, fictional sample projects', () => {
    expect(projects.length).toBeGreaterThanOrEqual(3);
    for (const project of projects) {
      expect(project.isSample).toBe(true);
      expect(project.name.length).toBeGreaterThan(0);
    }
    // IDs must be unique.
    expect(new Set(projects.map((p) => p.id)).size).toBe(projects.length);
  });

  it('never ships a demo wallet that could be mistaken for a live address', () => {
    const hexAddress = /^0x[0-9a-fA-F]{40}$/;
    for (const project of projects) {
      const wallets = [
        project.sourceWallet?.address,
        project.treasuryWallet?.address,
        ...project.organizations.map((o) => o.wallet?.address),
        ...project.organizations.flatMap((o) => o.contributors.map((c) => c.wallet)),
      ].filter(Boolean) as string[];
      for (const wallet of wallets) {
        expect(hexAddress.test(wallet), `${wallet} looks like a real 20-byte address`).toBe(false);
      }
    }
  });

  it('marks every simulated evidence record and never fabricates a live tx hash', () => {
    for (const project of projects) {
      for (const evidence of project.evidence) {
        expect(evidence.simulated).toBe(true);
      }
      for (const tx of project.transactions) {
        expect(tx.simulated).toBe(true);
        expect(tx.hash.startsWith('demo-simulated:')).toBe(true);
      }
    }
  });

  it('satisfies the scenario shape: ₹1,00,00,000 pool, 5 orgs, 5/15/10/4/10 contributors', () => {
    const project = scenarioProject();
    expect(project.planning.poolMinor).toBe('1000000000');
    expect(project.organizations.map((o) => o.contributors.length)).toEqual([5, 15, 10, 4, 10]);
  });

  it('ranks Org A highest, B second, C and E equal, and D lowest', () => {
    const project = scenarioProject();
    const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
    const byName = new Map(allocation.perOrganization.map((o) => [o.organizationName.slice(0, 5), o]));

    const a = byName.get('Org A')!;
    const b = byName.get('Org B')!;
    const c = byName.get('Org C')!;
    const d = byName.get('Org D')!;
    const e = byName.get('Org E')!;

    expect(a.allocationMinor).toBeGreaterThan(b.allocationMinor);
    expect(b.allocationMinor).toBeGreaterThan(c.allocationMinor);
    expect(c.allocationMinor).toBe(e.allocationMinor);
    expect(e.allocationMinor).toBeGreaterThan(d.allocationMinor);
  });

  it('allocates the pool to the paisa with no unexplained remainder', () => {
    for (const project of sampleProjects()) {
      const result = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
      expect(result.checkSumMinor).toBe(BigInt(project.planning.poolMinor));
      expect(result.unallocatedMinor).toBe(0n);
    }
  });

  it('includes contributors without a wallet in the ledger', () => {
    const project = scenarioProject();
    const result = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
    expect(result.needsWalletCount).toBeGreaterThan(0);
    expect(result.perContributor).toHaveLength(44);
  });

  it('gives the scenario project a dependency that is both critical and underfunded', () => {
    const project = scenarioProject();
    const metrics = computeDependencyMetrics(DEMO_DEPENDENCY_GRAPH);
    const risk = computeRisk(metrics, project.packageFunding);

    // The headline story: many packages depend on bytecode-trie, and the
    // documented funding covers only a quarter of its estimated need.
    const trie = risk.critical.find((r) => r.name === 'bytecode-trie');
    expect(trie).toBeDefined();
    expect(trie!.status).toBe('underfunded');
    expect(trie!.dependents).toBeGreaterThanOrEqual(3);
    expect(trie!.coverage).toBeCloseTo(0.25);

    // The counter-story: an equally critical package with no funding record
    // must stay "unknown", not be guessed at.
    const endian = risk.critical.find((r) => r.name === 'endian-safe');
    expect(endian).toBeDefined();
    expect(endian!.status).toBe('funding-unknown');
    expect(endian!.coverage).toBeUndefined();

    expect(risk.underfundedCount).toBeGreaterThan(0);
    expect(risk.fundingUnknownCount).toBeGreaterThan(0);
  });

  it('never reports a whole-graph risk figure from a thin evidence base', () => {
    const project = scenarioProject();
    const metrics = computeDependencyMetrics(DEMO_DEPENDENCY_GRAPH);
    const risk = computeRisk(metrics, project.packageFunding);
    // Only a minority of packages have a funding/need pair, so the UI must be
    // able to say so. These counts feed that disclosure.
    expect(risk.assessedCount).toBeLessThan(risk.all.length);
    expect(risk.assessedCount).toBeGreaterThan(0);
    expect(risk.evidenceSources).toBeGreaterThan(0);
  });

  it('produces a counterfactual that increases risk for a funded dependency', () => {
    const project = scenarioProject();
    const metrics = computeDependencyMetrics(DEMO_DEPENDENCY_GRAPH);
    const risk = computeRisk(metrics, project.packageFunding);
    const sim = simulateMaintenanceRisk(risk, metrics, 'bytecode-trie', 0.6);
    expect(sim).toBeDefined();
    expect(sim!.riskAfter).toBeGreaterThan(sim!.riskBefore);
    expect(sim!.delta).toBeGreaterThan(0);
    // The affected set must be real downstream packages, not a placeholder.
    // The project root itself is excluded on purpose: it is the subject of the
    // trace, not one of the "affected packages".
    const affected = sim!.affected.map((a) => a.name);
    expect(affected.length).toBeGreaterThan(0);
    expect(affected).toContain('aurora-crypto-core');
    expect(affected).not.toContain('aurora-ledger');
  });
});
