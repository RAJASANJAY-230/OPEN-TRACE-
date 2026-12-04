/**
 * Package dependency graph parsing, metrics and funding-gap analysis.
 *
 * Supported inputs:
 *   - package.json           (direct dependencies only)
 *   - package-lock.json      (direct + transitive via `packages` or legacy `dependencies`)
 *   - JSON graph format      ({ "format": "open-trace-graph@1", "packages": [...], "edges": [...] }
 *                             or { "nodes": [...], "links": [...] })
 *
 * Every metric is computed from the imported graph alone. Nothing here claims
 * a package is underfunded unless a documented funding figure exists — with no
 * figure the status is "Funding unknown".
 */
import type {
  DependencyEdge,
  DependencyGraph,
  DependencyPackage,
  PackageFunding,
} from '../types';
import { toBigIntSafe } from './money';

export class DependencyParseError extends Error {}

const MAX_PACKAGES = 5000;

function normalisePackageName(name: string): string {
  return name.trim().toLowerCase();
}

interface RawManifest {
  name?: unknown;
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, unknown>;
  peerDependencies?: Record<string, unknown>;
  optionalDependencies?: Record<string, unknown>;
}

/** Parse a `package.json`. Only direct dependencies are present in that file. */
export function parsePackageJson(text: string, sourceLabel = 'package.json'): DependencyGraph {
  let manifest: RawManifest;
  try {
    manifest = JSON.parse(text) as RawManifest;
  } catch {
    throw new DependencyParseError('This file is not valid JSON. Check for trailing commas or truncation.');
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new DependencyParseError('Expected a JSON object at the top level of package.json.');
  }
  const rootName = typeof manifest.name === 'string' && manifest.name.trim() ? manifest.name.trim() : 'project-root';
  const packages = new Map<string, DependencyPackage>();
  const edges: DependencyEdge[] = [];
  const groups: [string, Record<string, unknown> | undefined][] = [
    ['dependencies', manifest.dependencies],
    ['devDependencies', manifest.devDependencies],
    ['peerDependencies', manifest.peerDependencies],
    ['optionalDependencies', manifest.optionalDependencies],
  ];
  for (const [, group] of groups) {
    if (!group || typeof group !== 'object') continue;
    for (const [name, range] of Object.entries(group)) {
      if (typeof range !== 'string') continue;
      const key = normalisePackageName(name);
      if (!packages.has(key)) packages.set(key, { name });
      edges.push({ from: rootName, to: name, range });
    }
  }
  if (packages.size > MAX_PACKAGES) {
    throw new DependencyParseError(`Graph has ${packages.size} packages; the limit is ${MAX_PACKAGES}.`);
  }
  return {
    format: 'package.json',
    rootName,
    packages: [...packages.values()],
    edges,
    importedAt: new Date().toISOString(),
    sourceLabel,
    reviewed: false,
  };
}

interface LockPackageEntry {
  version?: unknown;
  dependencies?: Record<string, unknown>;
  dev?: unknown;
}

interface LockManifest {
  name?: unknown;
  lockfileVersion?: unknown;
  packages?: Record<string, LockPackageEntry>;
  dependencies?: Record<string, LockPackageEntry & { requires?: Record<string, unknown> }>;
}

/**
 * Path used inside a package-lock key, e.g.
 * "node_modules/a/node_modules/b" → ["a","b"].
 */
function nameFromLockPath(path: string): string | null {
  const marker = 'node_modules/';
  const idx = path.lastIndexOf(marker);
  if (idx === -1) return null;
  return path.slice(idx + marker.length) || null;
}

function parseLockPackagesTable(packages: Record<string, LockPackageEntry>, rootName: string): DependencyGraph {
  const nodes = new Map<string, DependencyPackage>();
  const edges: DependencyEdge[] = [];
  const seenEdge = new Set<string>();

  // Identify the root entry ("").
  const rootEntry = packages[''];

  for (const [path, entry] of Object.entries(packages)) {
    if (path === '') continue;
    const name = nameFromLockPath(path);
    if (!name || !entry || typeof entry !== 'object') continue;
    const version = typeof entry.version === 'string' ? entry.version : undefined;
    const existing = nodes.get(normalisePackageName(name));
    if (!existing) {
      nodes.set(normalisePackageName(name), { name, version });
    } else if (!existing.version && version) {
      existing.version = version;
    }
  }

  // Direct children of the root.
  if (rootEntry && typeof rootEntry === 'object') {
    const groups = [rootEntry.dependencies].filter(Boolean) as Record<string, unknown>[];
    for (const group of groups) {
      for (const depName of Object.keys(group)) {
        const key = `${rootName}->${normalisePackageName(depName)}`;
        if (seenEdge.has(key)) continue;
        seenEdge.add(key);
        edges.push({ from: rootName, to: depName });
      }
    }
  }

  // Transitive edges: for a package at path P depending on D, resolve D in
  // P/node_modules/D first, then up the node_modules chain.
  for (const [path, entry] of Object.entries(packages)) {
    if (path === '' || !entry || typeof entry !== 'object') continue;
    const fromName = nameFromLockPath(path);
    if (!fromName) continue;
    const deps = entry.dependencies;
    if (!deps || typeof deps !== 'object') continue;
    for (const depName of Object.keys(deps)) {
      let resolvedPath: string | null = null;
      let cursor = path;
      for (;;) {
        const candidate = `${cursor}/node_modules/${depName}`;
        if (packages[candidate]) {
          resolvedPath = candidate;
          break;
        }
        const parentMarker = cursor.lastIndexOf('/node_modules/');
        if (parentMarker === -1) break;
        cursor = cursor.slice(0, parentMarker);
      }
      const key = `${normalisePackageName(fromName)}->${normalisePackageName(depName)}`;
      if (seenEdge.has(key)) continue;
      seenEdge.add(key);
      const resolvedVersion = resolvedPath ? (packages[resolvedPath]?.version as string | undefined) : undefined;
      edges.push({ from: fromName, to: depName, range: resolvedVersion });
    }
  }

  return {
    format: 'package-lock.json',
    rootName,
    packages: [...nodes.values()],
    edges,
    importedAt: new Date().toISOString(),
    sourceLabel: 'package-lock.json',
    reviewed: false,
  };
}

function parseLegacyLock(deps: Record<string, LockPackageEntry & { requires?: Record<string, unknown> }>, rootName: string): DependencyGraph {
  const nodes = new Map<string, DependencyPackage>();
  const edges: DependencyEdge[] = [];
  const seen = new Set<string>();

  function walk(name: string, entry: LockPackageEntry & { requires?: Record<string, unknown> }, parent: string) {
    const key = normalisePackageName(name);
    if (!nodes.has(key)) {
      nodes.set(key, { name, version: typeof entry.version === 'string' ? entry.version : undefined });
    }
    const edgeKey = `${normalisePackageName(parent)}->${key}`;
    if (!seen.has(edgeKey)) {
      seen.add(edgeKey);
      edges.push({ from: parent, to: name, range: typeof entry.version === 'string' ? entry.version : undefined });
    }
    if (nodes.size > MAX_PACKAGES) {
      throw new DependencyParseError(`Graph has more than ${MAX_PACKAGES} packages; import a narrower manifest.`);
    }
    const requires = entry.requires && typeof entry.requires === 'object' ? Object.keys(entry.requires) : [];
    for (const required of requires) {
      const child = deps[required];
      if (child && typeof child === 'object') walk(required, child, name);
    }
  }

  for (const [name, entry] of Object.entries(deps)) {
    if (entry && typeof entry === 'object') walk(name, entry, rootName);
  }

  return {
    format: 'package-lock.json',
    rootName,
    packages: [...nodes.values()],
    edges,
    importedAt: new Date().toISOString(),
    sourceLabel: 'package-lock.json',
    reviewed: false,
  };
}

/** Parse a `package-lock.json` (lockfile v2/v3 `packages`, or v1 `dependencies`). */
export function parsePackageLock(text: string, sourceLabel = 'package-lock.json'): DependencyGraph {
  let lock: LockManifest;
  try {
    lock = JSON.parse(text) as LockManifest;
  } catch {
    throw new DependencyParseError('This file is not valid JSON. Check for trailing commas or truncation.');
  }
  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) {
    throw new DependencyParseError('Expected a JSON object at the top level of package-lock.json.');
  }
  const rootName = typeof lock.name === 'string' && lock.name.trim() ? lock.name.trim() : 'project-root';
  if (lock.packages && typeof lock.packages === 'object' && Object.keys(lock.packages).length > 0) {
    return { ...parseLockPackagesTable(lock.packages, rootName), sourceLabel };
  }
  if (lock.dependencies && typeof lock.dependencies === 'object') {
    return { ...parseLegacyLock(lock.dependencies, rootName), sourceLabel };
  }
  throw new DependencyParseError(
    'No dependencies found. Expected a `packages` table (lockfile v2/v3) or a `dependencies` block (v1).',
  );
}

interface GraphJson {
  format?: unknown;
  root?: unknown;
  packages?: unknown;
  nodes?: unknown;
  edges?: unknown;
  links?: unknown;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/**
 * Documented JSON graph format:
 * ```json
 * {
 *   "format": "open-trace-graph@1",
 *   "root": "my-project",
 *   "packages": [{ "name": "left-pad", "version": "1.3.0" }],
 *   "edges": [{ "from": "my-project", "to": "left-pad", "range": "^1.3.0" }]
 * }
 * ```
 * `nodes`/`links` are accepted as aliases for `packages`/`edges`.
 */
export function parseJsonGraph(text: string, sourceLabel = 'dependency-graph.json'): DependencyGraph {
  let doc: GraphJson;
  try {
    doc = JSON.parse(text) as GraphJson;
  } catch {
    throw new DependencyParseError('This file is not valid JSON.');
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new DependencyParseError('Expected a JSON object describing the graph.');
  }
  const packagesRaw = Array.isArray(doc.packages) ? doc.packages : Array.isArray(doc.nodes) ? doc.nodes : null;
  const edgesRaw = Array.isArray(doc.edges) ? doc.edges : Array.isArray(doc.links) ? doc.links : null;
  if (!packagesRaw) {
    throw new DependencyParseError('Missing `packages` (or `nodes`) array. See the documented JSON format in the README.');
  }
  if (!edgesRaw) {
    throw new DependencyParseError('Missing `edges` (or `links`) array. Every dependency relationship needs an edge.');
  }
  if (packagesRaw.length > MAX_PACKAGES) {
    throw new DependencyParseError(`Graph has ${packagesRaw.length} packages; the limit is ${MAX_PACKAGES}.`);
  }
  const packages: DependencyPackage[] = [];
  const seen = new Set<string>();
  for (const raw of packagesRaw) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const name = asString(record.name) ?? asString(record.id);
    if (!name) continue;
    const key = normalisePackageName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    packages.push({ name, version: asString(record.version) });
  }
  const rootName = asString(doc.root) ?? asString((doc as Record<string, unknown>).name) ?? 'project-root';
  const edges: DependencyEdge[] = [];
  for (const raw of edgesRaw) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const from = asString(record.from) ?? asString(record.source);
    const to = asString(record.to) ?? asString(record.target);
    if (!from || !to) continue;
    edges.push({ from, to, range: asString(record.range) ?? asString(record.version) });
  }
  if (edges.length === 0) throw new DependencyParseError('The graph has packages but no usable edges.');
  return {
    format: 'json',
    rootName,
    packages,
    edges,
    importedAt: new Date().toISOString(),
    sourceLabel,
    reviewed: false,
  };
}

/** Auto-detect the format from file name, then from content shape. */
export function parseDependencyFile(text: string, fileName: string): DependencyGraph {
  const lower = fileName.toLowerCase();
  const label = fileName;
  if (lower.endsWith('package-lock.json') || lower.endsWith('npm-shrinkwrap.json')) {
    return parsePackageLock(text, label);
  }
  if (lower.endsWith('package.json')) return parsePackageJson(text, label);
  // Content sniffing for pasted JSON.
  try {
    const doc = JSON.parse(text) as Record<string, unknown>;
    if (doc.packages && !Array.isArray(doc.packages)) return parsePackageLock(text, label);
    if (doc.lockfileVersion !== undefined) return parsePackageLock(text, label);
    if (Array.isArray(doc.dependencies) || doc.dependencies) return parsePackageLock(text, label);
    return parseJsonGraph(text, label);
  } catch (error) {
    if (error instanceof DependencyParseError) throw error;
    throw new DependencyParseError('Could not read this file as JSON.');
  }
}

export interface DependencyMetrics {
  /** Direct dependency names of the project root (original casing). */
  direct: string[];
  /** Downstream dependents per package (excluding the project root), original casing keys. */
  dependentCounts: Map<string, number>;
  /** Dependency depth from the root (1 = direct); unreachable packages are omitted. */
  depth: Map<string, number>;
  /** Whether a path from the root exists. */
  reachable: Set<string>;
  /** For every package, the shortest dependency path from the root (names). */
  paths: Map<string, string[]>;
  transitiveCount: number;
  totalPackages: number;
  maxDepth: number;
  /** Direct dependents that no other package depends on (leaves in the reverse graph). */
  directWithNoDownstream: number;
  /** Version declared in the graph, when available. */
  versions: Map<string, string>;
  /** All packages that transitively depend on a package (excluding the root). */
  dependentSets: Map<string, string[]>;
}

/**
 * Transitive-dependent counts via reachability on the reverse graph.
 *
 * For each package we walk `dependents` upward and count every distinct node
 * reached (excluding the root project). Cycles are handled by the visited set.
 * The graph size is capped at import time, so this is bounded in practice.
 */
export function computeDependencyMetrics(graph: DependencyGraph | undefined): DependencyMetrics {
  const empty: DependencyMetrics = {
    direct: [],
    dependentCounts: new Map(),
    depth: new Map(),
    reachable: new Set(),
    paths: new Map(),
    transitiveCount: 0,
    totalPackages: 0,
    maxDepth: 0,
    directWithNoDownstream: 0,
    versions: new Map(),
    dependentSets: new Map(),
  };
  if (!graph) return empty;

  // Canonicalise names to the casing declared in `packages`.
  const canonical = new Map<string, string>();
  for (const pkg of graph.packages) canonical.set(normalisePackageName(pkg.name), pkg.name);
  const resolve = (name: string): string => {
    const key = normalisePackageName(name);
    return canonical.get(key) ?? name;
  };

  const forward = new Map<string, Set<string>>();
  const reverse = new Map<string, Set<string>>();
  const rootName = graph.rootName;
  const nonRoot = (n: string) => n !== rootName;

  const addNode = (name: string) => {
    if (!forward.has(name)) forward.set(name, new Set());
    if (!reverse.has(name)) reverse.set(name, new Set());
  };

  addNode(rootName);
  for (const edge of graph.edges) {
    const from = resolve(edge.from);
    const to = resolve(edge.to);
    addNode(from);
    addNode(to);
    if (from === to) continue; // self-dependency, ignore
    forward.get(from)!.add(to);
    reverse.get(to)!.add(from);
  }

  // Iterative BFS for depth and shortest paths from the root.
  const depth = new Map<string, number>();
  const paths = new Map<string, string[]>();
  const queue: string[] = [rootName];
  depth.set(rootName, 0);
  paths.set(rootName, [rootName]);
  const reachable = new Set<string>([rootName]);
  let maxDepth = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head];
    const nodeDepth = depth.get(node)!;
    for (const next of forward.get(node) ?? []) {
      if (depth.has(next)) continue;
      depth.set(next, nodeDepth + 1);
      paths.set(next, [...(paths.get(node) ?? [node]), next]);
      reachable.add(next);
      maxDepth = Math.max(maxDepth, nodeDepth + 1);
      queue.push(next);
    }
  }

  // Transitive dependent count per node.
  const dependentCounts = new Map<string, number>();
  const dependentSets = new Map<string, string[]>();
  for (const node of forward.keys()) {
    if (node === rootName) continue;
    const seen = new Set<string>();
    const stack = [...(reverse.get(node) ?? [])];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const up of reverse.get(current) ?? []) {
        if (!seen.has(up)) stack.push(up);
      }
    }
    // A package in a cycle would otherwise reach itself and count as its own
    // dependent, which would inflate its reach and risk score.
    seen.delete(node);
    seen.delete(rootName);
    dependentCounts.set(node, seen.size);
    dependentSets.set(node, [...seen].sort((a, b) => a.localeCompare(b)));
  }

  const direct = [...(forward.get(rootName) ?? [])];
  const transitive = [...forward.keys()].filter((n) => nonRoot(n) && !direct.includes(n));
  const directWithNoDownstream = direct.filter((d) => (dependentCounts.get(d) ?? 0) === 0).length;

  return {
    direct,
    dependentCounts,
    depth,
    reachable,
    paths,
    transitiveCount: transitive.length,
    totalPackages: [...forward.keys()].filter(nonRoot).length,
    maxDepth,
    directWithNoDownstream,
    versions: new Map(graph.packages.map((p) => [resolve(p.name), p.version ?? ''])),
    dependentSets,
  };
}

export type FundingStatus =
  | 'funding-unknown'
  | 'insufficient-evidence'
  | 'adequately-funded'
  | 'underfunded';

export interface DependencyRisk {
  name: string;
  version?: string;
  depth: number;
  path: string[];
  /** Distinct downstream packages that depend on this one (transitively). */
  dependents: number;
  funding?: PackageFunding;
  fundingMinor?: bigint;
  needMinor?: bigint;
  /** 0–1 documented coverage; undefined when unknown. */
  coverage?: number;
  /** 0–1 criticality from reach within this graph. */
  reach: number;
  /** 0–1 heuristic maintenance risk before the counterfactual. */
  riskBefore: number;
  status: FundingStatus;
  /** Plain-language reason for the status, shown in the UI and report. */
  rationale: string;
}

export interface RiskAnalysis {
  critical: DependencyRisk[];
  all: DependencyRisk[];
  /** Packages with no funding record. */
  fundingUnknownCount: number;
  underfundedCount: number;
  /** Coverage-weighted signal used in the header metric; undefined if no evidence. */
  aggregateRisk?: number;
  hasFundingEvidence: boolean;
  /** Packages whose coverage could actually be computed. */
  assessedCount: number;
  /** Distinct documented funding records that supplied evidence. */
  evidenceSources: number;
}

/**
 * Reach in 0–1: log-scaled share of downstream dependents plus a direct
 * dependency bump. A package at the root, depended on by everything, trends
 * to 1. This is a graph-reach heuristic only — not a vulnerability score.
 */
export function reachScore(dependents: number, totalPackages: number, isDirect: boolean): number {
  const universe = Math.max(totalPackages, 1);
  const ratio = Math.min(dependents / universe, 1);
  const scaled = ratio > 0 ? Math.log10(1 + 9 * ratio) : 0;
  return Math.min(1, scaled * 0.8 + (isDirect ? 0.2 : 0));
}

/**
 * Coverage = documented funding ÷ estimated annual maintenance need, capped at 1.
 * Returns undefined when either side is missing — the caller must then show
 * "Funding unknown" / "Insufficient evidence" rather than guess.
 */
export function fundingCoverage(fundingMinor?: bigint, needMinor?: bigint): number | undefined {
  if (fundingMinor === undefined || needMinor === undefined) return undefined;
  if (needMinor <= 0n) return undefined;
  const ratio = Number((fundingMinor * 10_000n) / needMinor) / 10_000;
  return Math.max(0, Math.min(1, ratio));
}

/**
 * Risk before mitigation, heuristic:
 *   risk = reach × (1 − coverage) when coverage is known
 *   risk = reach                    when coverage is unknown (exposed)
 * Criticality threshold is reach ≥ 0.45 and dependents ≥ 3, so a leaf that
 * simply cannot exist without the root is never called critical.
 */
export function computeRisk(
  metrics: DependencyMetrics,
  packageFunding: PackageFunding[],
): RiskAnalysis {
  const fundingByName = new Map(packageFunding.map((f) => [normalisePackageName(f.packageName), f]));
  const directSet = new Set(metrics.direct);
  const all: DependencyRisk[] = [];

  for (const [name, dependents] of metrics.dependentCounts) {
    const graphDepth = metrics.depth.get(name) ?? 1;
    const isDirect = directSet.has(name);
    const reach = reachScore(dependents, metrics.totalPackages, isDirect);
    const funding = fundingByName.get(normalisePackageName(name));
    const fundingMinor = funding?.fundingMinor ? toBigIntSafe(funding.fundingMinor) : undefined;
    const needMinor = funding?.maintenanceNeedMinor ? toBigIntSafe(funding.maintenanceNeedMinor) : undefined;
    const coverage = fundingCoverage(fundingMinor, needMinor);

    let status: FundingStatus;
    let rationale: string;
    if (!funding || fundingMinor === undefined) {
      status = 'funding-unknown';
      rationale = 'No documented funding figure for this package. It is not called underfunded on invented data.';
    } else if (needMinor === undefined) {
      status = 'insufficient-evidence';
      rationale = 'Funding is documented but no estimated annual maintenance need was supplied, so coverage cannot be calculated.';
    } else if (coverage !== undefined && coverage < 1) {
      status = 'underfunded';
      rationale = `Documented funding covers ${Math.round((coverage ?? 0) * 100)}% of the estimated annual maintenance need.`;
    } else {
      status = 'adequately-funded';
      rationale = 'Documented funding meets or exceeds the estimated annual maintenance need.';
    }

    const riskBefore = coverage === undefined ? reach : reach * (1 - coverage);
    all.push({
      name,
      version: metrics.versions.get(name) || undefined,
      depth: graphDepth,
      path: metrics.paths.get(name) ?? [name],
      dependents,
      funding,
      fundingMinor,
      needMinor,
      coverage,
      reach,
      riskBefore,
      status,
      rationale,
    });
  }

  all.sort((a, b) => b.riskBefore - a.riskBefore || b.dependents - a.dependents || a.name.localeCompare(b.name));
  const critical = all.filter((r) => r.reach >= 0.45 && (r.dependents >= 3 || r.depth === 1));
  const assessed = all.filter((r) => r.coverage !== undefined);
  const aggregateRisk =
    assessed.length > 0
      ? assessed.reduce((acc, r) => acc + r.riskBefore, 0) / assessed.length
      : undefined;

  const evidenceSources = new Set(
    packageFunding
      .filter((f) => f.fundingMinor !== undefined && f.maintenanceNeedMinor !== undefined)
      .map((f) => f.evidenceId ?? `${f.packageName}:manual`),
  ).size;

  return {
    critical,
    all,
    fundingUnknownCount: all.filter((r) => r.status === 'funding-unknown').length,
    underfundedCount: all.filter((r) => r.status === 'underfunded').length,
    aggregateRisk,
    hasFundingEvidence: assessed.length > 0,
    assessedCount: assessed.length,
    evidenceSources,
  };
}

/**
 * Counterfactual maintenance-risk simulation.
 *
 * One control: the fraction of maintenance capacity removed (0–90%).
 * If a dependency is maintained by capacity c today, removing r of it leaves
 * (1 − r) of the capacity that covers its documented need. The residual
 * uncovered need rises, so risk becomes:
 *
 *   riskAfter = reach × (1 − coverage × (1 − r))
 *
 * With no coverage evidence, capacity cannot be triangulated at all, so the
 * result stays at the unmitigated reach and is labelled "unknown coverage".
 */
export interface SimulationResult {
  packageName: string;
  capacityReduction: number;
  dependents: number;
  affected: { name: string; depth: number; path: string[] }[];
  riskBefore: number;
  riskAfter: number;
  /** riskAfter − riskBefore. */
  delta: number;
  coverage?: number;
  assumptions: string[];
  evidenceId?: string;
  heuristic: true;
}

export function simulateMaintenanceRisk(
  analysis: RiskAnalysis,
  metrics: DependencyMetrics,
  packageName: string,
  capacityReduction: number,
): SimulationResult | undefined {
  const target = analysis.all.find((r) => normalisePackageName(r.name) === normalisePackageName(packageName));
  if (!target) return undefined;
  const r = Math.max(0, Math.min(0.9, Number.isFinite(capacityReduction) ? capacityReduction : 0));
  const riskBefore = target.riskBefore;
  const riskAfter =
    target.coverage === undefined ? target.reach : target.reach * (1 - target.coverage * (1 - r));

  const affected = (metrics.dependentSets.get(target.name) ?? []).map((name) => ({
    name,
    depth: metrics.depth.get(name) ?? 0,
    path: metrics.paths.get(name) ?? [name],
  }));

  return {
    packageName: target.name,
    capacityReduction: r,
    dependents: target.dependents,
    affected,
    riskBefore,
    riskAfter,
    delta: riskAfter - riskBefore,
    coverage: target.coverage,
    assumptions: [
      'Reach is derived only from the imported graph; packages and projects outside it are not counted.',
      target.coverage === undefined
        ? 'No documented funding/need pair exists for this package, so removing capacity cannot move an evidence-based risk: the value stays at the reach-only estimate and is flagged unknown coverage.'
        : `Documented coverage is ${Math.round((target.coverage ?? 0) * 100)}% of estimated annual need; removing capacity reduces that coverage proportionally, with no offsetting mitigation.`,
      'The reduction is assumed to apply only to the selected package, not to the projects or maintainers that depend on it.',
      'Risk is a heuristic ordering signal for triage, not a probability of failure.',
      target.coverage === undefined
        ? 'No package funding record exists for this dependency, so this simulation is illustrative only.'
        : 'Coverage rests on a single documented funding/need pair per package; it is not independently audited.',
    ],
    evidenceId: target.funding?.evidenceId,
    heuristic: true,
  };
}

/** Downstream packages that (transitively) depend on `packageName`. */
export function reverseDependents(graph: DependencyGraph | undefined, packageName: string): string[] {
  if (!graph) return [];
  const target = normalisePackageName(packageName);
  const reverse = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    const from = normalisePackageName(edge.from);
    const to = normalisePackageName(edge.to);
    if (!reverse.has(to)) reverse.set(to, new Set());
    reverse.get(to)!.add(from);
  }
  const seen = new Set<string>();
  const stack = [...(reverse.get(target) ?? [])];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const up of reverse.get(current) ?? []) if (!seen.has(up)) stack.push(up);
  }
  seen.delete(target);
  seen.delete(normalisePackageName(graph.rootName));
  return [...seen];
}
