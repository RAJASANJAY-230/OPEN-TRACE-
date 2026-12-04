import { describe, expect, it } from 'vitest';
import {
  DependencyParseError,
  computeDependencyMetrics,
  computeRisk,
  fundingCoverage,
  parseDependencyFile,
  parseJsonGraph,
  parsePackageJson,
  parsePackageLock,
  reachScore,
  reverseDependents,
  simulateMaintenanceRisk,
} from './dependencies';
import type { PackageFunding } from '../types';

const PACKAGE_JSON = JSON.stringify({
  name: 'aurora-ledger',
  dependencies: { 'aurora-core': '^1.0.0', 'left-pad': '1.3.0' },
  devDependencies: { vitest: '^2.0.0' },
});

const LOCK_V3 = JSON.stringify({
  name: 'aurora-ledger',
  lockfileVersion: 3,
  packages: {
    '': { name: 'aurora-ledger', dependencies: { 'aurora-core': '^1.0.0', 'left-pad': '1.3.0' } },
    'node_modules/aurora-core': {
      version: '1.2.0',
      dependencies: { endian: '^2.0.0' },
    },
    'node_modules/endian': { version: '2.1.0' },
    'node_modules/left-pad': { version: '1.3.0' },
  },
});

const LOCK_V1 = JSON.stringify({
  name: 'old-project',
  lockfileVersion: 1,
  dependencies: {
    a: { version: '1.0.0', requires: { b: '^1.0.0' } },
    b: { version: '1.0.0' },
  },
});

describe('parsePackageJson', () => {
  it('reads direct dependencies and keeps devDependencies', () => {
    const graph = parsePackageJson(PACKAGE_JSON);
    expect(graph.rootName).toBe('aurora-ledger');
    expect(graph.format).toBe('package.json');
    expect(graph.packages.map((p) => p.name).sort()).toEqual(['aurora-core', 'left-pad', 'vitest']);
    expect(graph.edges).toHaveLength(3);
    // package.json carries no transitive information — say so honestly.
    expect(graph.edges.every((e) => e.from === 'aurora-ledger')).toBe(true);
  });

  it('keeps version ranges so the UI can show the declared constraint', () => {
    const graph = parsePackageJson(PACKAGE_JSON);
    expect(graph.edges.find((e) => e.to === 'aurora-core')?.range).toBe('^1.0.0');
  });

  it('rejects invalid JSON with an actionable message', () => {
    expect(() => parsePackageJson('{ nope }')).toThrow(DependencyParseError);
    expect(() => parsePackageJson('{ nope }')).toThrow(/not valid JSON/);
  });

  it('rejects a non-object root', () => {
    expect(() => parsePackageJson('[]')).toThrow(/expected a json object/i);
    expect(() => parsePackageJson('42')).toThrow(/expected a json object/i);
  });

  it('tolerates a manifest with no name or dependencies', () => {
    const graph = parsePackageJson('{}');
    expect(graph.rootName).toBe('project-root');
    expect(graph.packages).toHaveLength(0);
  });
});

describe('parsePackageLock', () => {
  it('builds transitive edges from the v2/v3 packages table', () => {
    const graph = parsePackageLock(LOCK_V3);
    expect(graph.packages).toHaveLength(3);
    const hasEdge = (from: string, to: string) => graph.edges.some((e) => e.from === from && e.to === to);
    expect(hasEdge('aurora-ledger', 'aurora-core')).toBe(true);
    expect(hasEdge('aurora-core', 'endian')).toBe(true);
    expect(hasEdge('aurora-ledger', 'endian')).toBe(false);
  });

  it('resolves nested duplicates nearest-first', () => {
    const lock = JSON.stringify({
      name: 'root',
      lockfileVersion: 3,
      packages: {
        '': { dependencies: { a: '1' } },
        'node_modules/a': { version: '1.0.0', dependencies: { c: '2' } },
        'node_modules/a/node_modules/c': { version: '2.0.0' },
        'node_modules/c': { version: '1.0.0' },
      },
    });
    const graph = parsePackageLock(lock);
    const edge = graph.edges.find((e) => e.from === 'a' && e.to === 'c');
    expect(edge?.range).toBe('2.0.0');
  });

  it('falls back to a legacy v1 dependencies tree', () => {
    const graph = parsePackageLock(LOCK_V1);
    expect(graph.rootName).toBe('old-project');
    expect(graph.packages.map((p) => p.name).sort()).toEqual(['a', 'b']);
    expect(graph.edges.some((e) => e.from === 'a' && e.to === 'b')).toBe(true);
  });

  it('rejects a lockfile with no dependency data', () => {
    expect(() => parsePackageLock('{"name":"x"}')).toThrow(/no dependencies found/i);
  });
});

describe('parseJsonGraph', () => {
  const DOC = JSON.stringify({
    format: 'open-trace-graph@1',
    root: 'demo-root',
    packages: [
      { name: 'demo-root' },
      { name: 'mid', version: '1.0.0' },
      { name: 'deep', version: '2.0.0' },
    ],
    edges: [
      { from: 'demo-root', to: 'mid' },
      { from: 'mid', to: 'deep', range: '^2.0.0' },
    ],
  });

  it('parses the documented format', () => {
    const graph = parseJsonGraph(DOC);
    expect(graph.rootName).toBe('demo-root');
    expect(graph.packages).toHaveLength(3);
    expect(graph.edges).toHaveLength(2);
    expect(graph.reviewed).toBe(false);
  });

  it('accepts nodes/links aliases', () => {
    const graph = parseJsonGraph(
      JSON.stringify({
        root: 'r',
        nodes: [{ name: 'r' }, { name: 'x' }],
        links: [{ source: 'r', target: 'x' }],
      }),
    );
    expect(graph.packages).toHaveLength(2);
    expect(graph.edges[0]).toMatchObject({ from: 'r', to: 'x' });
  });

  it('explains what is missing', () => {
    expect(() => parseJsonGraph('{"packages":[]}')).toThrow(/missing `packages`|missing .*edges/i);
    expect(() => parseJsonGraph('{"edges":[]}')).toThrow(/missing/i);
    expect(() => parseJsonGraph('{"packages":[],"edges":[]}')).toThrow(/no usable edges/i);
  });
});

describe('parseDependencyFile', () => {
  it('detects the format from the file name', () => {
    expect(parseDependencyFile(PACKAGE_JSON, 'package.json').format).toBe('package.json');
    expect(parseDependencyFile(LOCK_V3, 'package-lock.json').format).toBe('package-lock.json');
  });

  it('sniffs pasted JSON when there is no file name', () => {
    expect(parseDependencyFile(LOCK_V3, 'pasted.json').format).toBe('package-lock.json');
    expect(parseDependencyFile(PACKAGE_JSON, 'pasted.json').format).toBe('package-lock.json');
  });

  it('never throws a raw JSON error at the user', () => {
    expect(() => parseDependencyFile('not json at all', 'x.json')).toThrow(DependencyParseError);
  });
});

describe('computeDependencyMetrics', () => {
  const graph = parseJsonGraph(
    JSON.stringify({
      root: 'root',
      packages: ['root', 'a', 'b', 'shared', 'leaf'].map((name) => ({ name })),
      edges: [
        { from: 'root', to: 'a' },
        { from: 'root', to: 'b' },
        { from: 'a', to: 'shared' },
        { from: 'b', to: 'shared' },
        { from: 'shared', to: 'leaf' },
      ],
    }),
  );

  it('counts distinct transitive dependents, not edges', () => {
    const metrics = computeDependencyMetrics(graph);
    expect(metrics.dependentCounts.get('shared')).toBe(2); // a and b
    expect(metrics.dependentCounts.get('leaf')).toBe(3); // shared, a, b
    expect(metrics.dependentCounts.get('a')).toBe(0);
  });

  it('computes shortest-path depth and dependency paths', () => {
    const metrics = computeDependencyMetrics(graph);
    expect(metrics.depth.get('root')).toBe(0);
    expect(metrics.depth.get('a')).toBe(1);
    expect(metrics.depth.get('shared')).toBe(2);
    expect(metrics.depth.get('leaf')).toBe(3);
    const leafPath = metrics.paths.get('leaf')!;
    expect(leafPath[0]).toBe('root');
    expect(leafPath[leafPath.length - 1]).toBe('leaf');
    // depth counts edges, so a depth-3 package has a four-node path.
    expect(leafPath).toHaveLength(4);
    expect(leafPath).toContain('shared');
    expect(metrics.maxDepth).toBe(3);
  });

  it('separates direct from transitive packages', () => {
    const metrics = computeDependencyMetrics(graph);
    expect(metrics.direct.sort()).toEqual(['a', 'b']);
    expect(metrics.transitiveCount).toBe(2);
    expect(metrics.totalPackages).toBe(4);
  });

  it('terminates on a dependency cycle', () => {
    const cyclic = parseJsonGraph(
      JSON.stringify({
        root: 'root',
        packages: [{ name: 'root' }, { name: 'a' }, { name: 'b' }],
        edges: [
          { from: 'root', to: 'a' },
          { from: 'a', to: 'b' },
          { from: 'b', to: 'a' },
        ],
      }),
    );
    const metrics = computeDependencyMetrics(cyclic);
    expect(metrics.dependentCounts.get('a')).toBe(1); // b, root excluded
    expect(metrics.totalPackages).toBe(2);
  });

  it('returns empty metrics when no graph exists', () => {
    const metrics = computeDependencyMetrics(undefined);
    expect(metrics.totalPackages).toBe(0);
    expect(metrics.direct).toEqual([]);
  });

  it('lists reverse dependents for the simulator', () => {
    expect(reverseDependents(graph, 'shared').sort()).toEqual(['a', 'b']);
  });
});

describe('funding helpers', () => {
  it('only computes coverage when both figures exist', () => {
    expect(fundingCoverage(50n, 100n)).toBeCloseTo(0.5);
    expect(fundingCoverage(0n, 100n)).toBe(0);
    expect(fundingCoverage(100n, 100n)).toBe(1);
    expect(fundingCoverage(200n, 100n)).toBe(1); // capped
    expect(fundingCoverage(undefined, 100n)).toBeUndefined();
    expect(fundingCoverage(50n, undefined)).toBeUndefined();
    expect(fundingCoverage(50n, 0n)).toBeUndefined();
  });

  it('reach rises with dependent count and directness', () => {
    const low = reachScore(0, 100, false);
    const mid = reachScore(5, 100, false);
    const high = reachScore(90, 100, false);
    const direct = reachScore(5, 100, true);
    expect(low).toBe(0);
    expect(mid).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(mid);
    expect(high).toBeLessThanOrEqual(1);
    expect(direct).toBeGreaterThan(mid);
  });
});

describe('computeRisk', () => {
  const graph = parseJsonGraph(
    JSON.stringify({
      root: 'root',
      packages: ['root', 'wide', 'x', 'y', 'z'].map((name) => ({ name })),
      edges: [
        { from: 'root', to: 'wide' },
        { from: 'root', to: 'x' },
        { from: 'root', to: 'y' },
        { from: 'root', to: 'z' },
        { from: 'x', to: 'wide' },
        { from: 'y', to: 'wide' },
        { from: 'z', to: 'wide' },
      ],
    }),
  );
  const metrics = computeDependencyMetrics(graph);

  it('never calls a package underfunded without documented funding', () => {
    const risk = computeRisk(metrics, []);
    for (const row of risk.all) {
      expect(row.status).toBe('funding-unknown');
      expect(row.coverage).toBeUndefined();
      expect(row.riskBefore).toBe(row.reach); // exposed, not invented coverage
    }
    expect(risk.underfundedCount).toBe(0);
    expect(risk.hasFundingEvidence).toBe(false);
    expect(risk.aggregateRisk).toBeUndefined();
  });

  it('separates insufficient evidence from underfunded', () => {
    const funding: PackageFunding[] = [
      { packageName: 'wide', fundingMinor: '100', currency: 'USD', provenance: 'source' },
    ];
    const risk = computeRisk(metrics, funding);
    const wide = risk.all.find((r) => r.name === 'wide')!;
    expect(wide.status).toBe('insufficient-evidence');
    expect(wide.coverage).toBeUndefined();
  });

  it('marks a package underfunded only when coverage is documented and below need', () => {
    const funding: PackageFunding[] = [
      {
        packageName: 'wide',
        fundingMinor: '100',
        maintenanceNeedMinor: '1000',
        currency: 'USD',
        provenance: 'source',
      },
    ];
    const risk = computeRisk(metrics, funding);
    const wide = risk.all.find((r) => r.name === 'wide')!;
    expect(wide.status).toBe('underfunded');
    expect(wide.coverage).toBeCloseTo(0.1);
    expect(wide.riskBefore).toBeCloseTo(wide.reach * 0.9);
    expect(risk.underfundedCount).toBe(1);
    expect(risk.hasFundingEvidence).toBe(true);
  });

  it('labels adequate funding as funded rather than a gap', () => {
    const funding: PackageFunding[] = [
      {
        packageName: 'wide',
        fundingMinor: '1000',
        maintenanceNeedMinor: '1000',
        currency: 'USD',
        provenance: 'source',
      },
    ];
    const risk = computeRisk(metrics, funding);
    expect(risk.all.find((r) => r.name === 'wide')!.status).toBe('adequately-funded');
  });

  it('only calls reachable, well-connected packages critical', () => {
    const risk = computeRisk(metrics, []);
    const names = risk.critical.map((r) => r.name);
    expect(names).toContain('wide');
    // A leaf with one dependent must never be "critical".
    expect(names).not.toContain('x');
  });
});

describe('simulateMaintenanceRisk', () => {
  const graph = parseJsonGraph(
    JSON.stringify({
      root: 'root',
      packages: ['root', 'a', 'b', 'core'].map((name) => ({ name })),
      edges: [
        { from: 'root', to: 'a' },
        { from: 'root', to: 'b' },
        { from: 'root', to: 'core' },
        { from: 'a', to: 'core' },
        { from: 'b', to: 'core' },
      ],
    }),
  );
  const metrics = computeDependencyMetrics(graph);

  it('raises risk as capacity falls, when coverage is known', () => {
    const funding: PackageFunding[] = [
      { packageName: 'core', fundingMinor: '40', maintenanceNeedMinor: '100', currency: 'USD', provenance: 'source' },
    ];
    const risk = computeRisk(metrics, funding);
    const none = simulateMaintenanceRisk(risk, metrics, 'core', 0)!;
    const all = simulateMaintenanceRisk(risk, metrics, 'core', 0.9)!;
    expect(none.riskAfter).toBeCloseTo(none.riskBefore);
    expect(all.riskAfter).toBeGreaterThan(none.riskAfter);
    expect(all.delta).toBeGreaterThan(0);
    expect(all.affected.length).toBeGreaterThan(0);
    expect(all.heuristic).toBe(true);
  });

  it('holds the estimate steady and explains why when coverage is unknown', () => {
    const risk = computeRisk(metrics, []);
    const sim = simulateMaintenanceRisk(risk, metrics, 'core', 0.8)!;
    // With unknown coverage the risk stays exactly at the target's reach.
    const target = risk.all.find((r) => r.name === 'core')!;
    expect(sim.riskAfter).toBeCloseTo(target.reach);
    expect(sim.coverage).toBeUndefined();
    expect(sim.assumptions.join(' ')).toMatch(/unknown coverage/i);
  });

  it('clamps the control to 0–90%', () => {
    const risk = computeRisk(metrics, []);
    expect(simulateMaintenanceRisk(risk, metrics, 'core', 5)!.capacityReduction).toBe(0.9);
    expect(simulateMaintenanceRisk(risk, metrics, 'core', -2)!.capacityReduction).toBe(0);
  });

  it('returns undefined for a package outside the graph', () => {
    const risk = computeRisk(metrics, []);
    expect(simulateMaintenanceRisk(risk, metrics, 'not-in-graph', 0.5)).toBeUndefined();
  });
});
