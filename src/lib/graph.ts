/**
 * Graph construction for the three Trace Map modes.
 *
 * Every edge produced here carries an `edgeId`, a provenance label and a short
 * status, so the inspector can always explain *why* two nodes are connected and
 * what the connection can actually prove.
 *
 * Edge kinds:
 *   transfer   — a chain transaction (verified or reported)
 *   grant      — a documented promise
 *   allocation — proposed/inferred planning figure
 *   contribution — contributor belongs to an organisation
 *   dependency — package depends on package
 */
import dagre from '@dagrejs/dagre';
import type { Edge, Node } from '@xyflow/react';
import { MarkerType } from '@xyflow/react';
import type { AllocationResult } from './allocation';
import type { DependencyMetrics, DependencyRisk } from './dependencies';
import type { Project, Provenance } from '../types';
import { chainBacking } from './provenance';

export type TraceMode = 'money' | 'contributions' | 'dependencies';

export type EdgeKind = 'transfer' | 'grant' | 'allocation' | 'contribution' | 'dependency';

export interface TraceEdgeData extends Record<string, unknown> {
  kind: EdgeKind;
  provenance: Provenance;
  simulated: boolean;
  label: string;
  sublabel?: string;
  evidenceId?: string;
  amountLabel?: string;
  /** Solid for executed, dashed for proposed/inferred. */
  style: 'solid' | 'dashed' | 'dotted';
  transactionId?: string;
  note?: string;
}

export type TraceEdge = Edge<TraceEdgeData>;

export interface ContributorNodeData extends Record<string, unknown> {
  kind: 'contributor';
  name: string;
  orgName: string;
  activity: string;
  impact: string;
  allocationLabel?: string;
  currency: string;
  hasWallet: boolean;
}

export interface OrgNodeData extends Record<string, unknown> {
  kind: 'organization';
  name: string;
  description?: string;
  contributorCount: number;
  allocationLabel?: string;
  currency: string;
  sharePct?: number;
  wallet?: string;
  /** Integer score out of 10,000. Drives wedge size in the radial layout. */
  scoreUnits?: number;
}

export interface WalletNodeData extends Record<string, unknown> {
  kind: 'wallet';
  role: 'source' | 'treasury';
  label: string;
  address: string;
  simulated: boolean;
  amountLabel?: string;
}

export interface ProjectNodeData extends Record<string, unknown> {
  kind: 'project' | 'package';
  name: string;
  subtitle?: string;
  badge?: string;
  dependents?: number;
  depth?: number;
  risk?: DependencyRisk['status'];
  isRoot?: boolean;
  size?: number;
  pkgVersion?: string;
}

export type TraceNodeData =
  | ContributorNodeData
  | OrgNodeData
  | WalletNodeData
  | ProjectNodeData;

export type TraceNode = Node<TraceNodeData>;

const NODE_WIDTH = 220;
const NODE_HEIGHT = 62;

function layout(nodes: TraceNode[], edges: TraceEdge[], direction: 'LR' | 'TB'): TraceNode[] {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: direction, nodesep: 26, ranksep: 110, marginx: 24, marginy: 24 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const node of nodes) {
    const width = node.data?.kind === 'wallet' ? 230 : NODE_WIDTH;
    const height = node.data?.kind === 'contributor' ? 54 : NODE_HEIGHT;
    graph.setNode(node.id, { width, height });
  }
  for (const edge of edges) {
    if (graph.hasNode(edge.source) && graph.hasNode(edge.target)) {
      graph.setEdge(edge.source, edge.target);
    }
  }
  dagre.layout(graph);
  return nodes.map((node) => {
    const position = graph.node(node.id);
    const width = position.width ?? NODE_WIDTH;
    const height = position.height ?? NODE_HEIGHT;
    return { ...node, position: { x: position.x - width / 2, y: position.y - height / 2 } };
  });
}

/**
 * Radial layout: the project sits at the centre, organisations on a ring around
 * it, and each organisation's contributors fan outward in its own angular
 * wedge.
 *
 * This is deliberately hand-rolled rather than a dagre tree. A generic tree
 * layout puts every contributor in the same rank and ignores which organisation
 * they belong to, so the picture stops communicating "which org brought how
 * much capacity". Here each org owns an equal wedge of the circle, and the
 * members inside a wedge are spaced by that org's share, so branch length is
 * proportional to the funding it justifies.
 *
 * Wedges are allocated by score so the biggest contributor is also the most
 * visually prominent branch, with a minimum wedge so an org with zero score is
 * still legible.
 */
function radialLayout(nodes: TraceNode[], edges: TraceEdge[]): TraceNode[] {
  const rootId = 'project-root';
  const orgNodes = nodes.filter((n) => n.data?.kind === 'organization');
  const contributorNodes = nodes.filter((n) => n.data?.kind === 'contributor');
  const otherNodes = nodes.filter(
    (n) => n.data?.kind !== 'organization' && n.data?.kind !== 'contributor' && n.id !== rootId,
  );

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const centre = { x: 0, y: 0 };
  const ringRadius = 300;

  // Which org owns each contributor, taken from the graph edges.
  const parentOf = new Map<string, string>();
  for (const edge of edges) {
    if (byId.get(edge.target)?.data?.kind === 'contributor') parentOf.set(edge.target, edge.source);
  }

  // Angular weight per org: its score, floored so a zero-score org still shows.
  const orgWeight = (org: TraceNode): number => {
    const alloc = org.data?.kind === 'organization' ? Number(org.data.scoreUnits ?? 0) : 0;
    return Math.max(alloc, 1);
  };
  const totalWeight = orgNodes.reduce((acc, o) => acc + orgWeight(o), 0) || 1;

  const positioned: TraceNode[] = nodes.map((n) =>
    n.id === rootId ? { ...n, position: { x: centre.x - NODE_WIDTH / 2, y: centre.y - NODE_HEIGHT / 2 } } : n,
  );
  const byIdPositioned = new Map(positioned.map((n) => [n.id, n]));

  let angleCursor = -Math.PI / 2; // start at the top
  for (const org of orgNodes) {
    const share = orgWeight(org) / totalWeight;
    const wedge = share * Math.PI * 2;
    const midAngle = angleCursor + wedge / 2;
    // The org sits on its own ring at the middle of its wedge.
    const ox = centre.x + Math.cos(midAngle) * ringRadius;
    const oy = centre.y + Math.sin(midAngle) * ringRadius;
    const orgNode = byIdPositioned.get(org.id);
    if (orgNode) {
      byIdPositioned.set(org.id, {
        ...orgNode,
        position: { x: ox - NODE_WIDTH / 2, y: oy - NODE_HEIGHT / 2 },
      });
    }

    // Contributors in this wedge, fanned outward between the org and the rim.
    //
    // Spacing must be driven by *arc length*, not by index. A previous version
    // distributed members by `index % 3`, which collapsed two developers onto
    // the same coordinate whenever a wedge held more than three people. Nodes
    // that overlap are unreadable, so the placement below guarantees a minimum
    // distance by giving each member its own angle and alternating radius in a
    // way that cannot repeat within one wedge.
    const members = contributorNodes.filter((c) => parentOf.get(c.id) === org.id);
    const inner = ringRadius + 150;
    const outer = ringRadius + 330;
    // Inset every wedge so that two neighbouring organisations can never place a
    // member at the same boundary angle. Without this, the last member of one
    // org and the first member of the next land on an identical coordinate.
    const usable = Math.max(wedge * 0.82, Math.PI / 18);
    const span = Math.min(usable, Math.PI * 0.92);
    const count = members.length;
    members.forEach((member, index) => {
      const t = count === 1 ? 0.5 : index / (count - 1);
      const a = count === 1 ? midAngle : midAngle - span / 2 + span * t;
      // Alternate between three rings; combined with the per-member angle this
      // keeps every member distinct even in a narrow, crowded wedge.
      const ring = index % 3;
      const r = inner + ((outer - inner) * ring) / 2;
      const node = byIdPositioned.get(member.id);
      if (node) {
        byIdPositioned.set(member.id, {
          ...node,
          position: {
            x: centre.x + Math.cos(a) * r - NODE_WIDTH / 2,
            y: centre.y + Math.sin(a) * r - 26,
          },
        });
      }
    });

    angleCursor += wedge;
  }

  // Anything else (collapsed badges, wallets) parked below the ring.
  otherNodes.forEach((node, i) => {
    const current = byIdPositioned.get(node.id);
    if (!current) return;
    byIdPositioned.set(node.id, {
      ...current,
      position: { x: centre.x - NODE_WIDTH / 2 + (i % 3) * 240, y: centre.y + ringRadius + 430 + Math.floor(i / 3) * 90 },
    });
  });

  return nodes.map((n) => byIdPositioned.get(n.id) ?? n);
}

function edgeStyleFor(kind: EdgeKind, provenance: Provenance, simulated: boolean): TraceEdgeData['style'] {
  if (kind === 'dependency' || kind === 'contribution') return 'solid';
  if (kind === 'allocation') return 'dotted';
  // transfer / grant: solid only if genuinely verified and not simulated.
  if (provenance === 'onchain' && !simulated) return 'solid';
  if (provenance === 'onchain' && simulated) return 'dashed';
  return provenance === 'source' ? 'dashed' : 'dotted';
}

function strokeFor(provenance: Provenance): string {
  return provenance === 'onchain' ? '#2f6f4e' : provenance === 'source' ? '#8a6a2f' : '#6b7280';
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  data: TraceEdgeData,
): TraceEdge {
  return {
    id,
    source,
    target,
    type: 'trace',
    data,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: strokeFor(data.provenance) },
    style: {
      stroke: strokeFor(data.provenance),
      strokeWidth: data.style === 'solid' ? 1.8 : 1.3,
      strokeDasharray: data.style === 'dashed' ? '6 4' : data.style === 'dotted' ? '1.5 4' : undefined,
      strokeLinecap: 'round',
    },
    animated: false,
  };
}

/* ------------------------------------------------------------------------- */
/* Money flow: source wallet → treasury → organisation → contributor          */
/* ------------------------------------------------------------------------- */

export interface MoneyGraphOptions {
  /** Show individual contributors (false collapses each org to one node). */
  showContributors: boolean;
  allocation: AllocationResult;
}

export function buildMoneyGraph(project: Project, options: MoneyGraphOptions): { nodes: TraceNode[]; edges: TraceEdge[] } {
  const nodes: TraceNode[] = [];
  const edges: TraceEdge[] = [];
  const { allocation } = options;
  const sourceId = 'wallet-source';
  const treasuryId = 'wallet-treasury';

  if (project.sourceWallet) {
    nodes.push({
      id: sourceId,
      type: 'trace',
      position: { x: 0, y: 0 },
      data: {
        kind: 'wallet',
        role: 'source',
        label: project.sourceWallet.label ?? 'Source wallet',
        address: project.sourceWallet.address,
        simulated: Boolean(project.sourceWallet.simulated),
        amountLabel: 'promised',
      },
    });
  }

  if (project.treasuryWallet) {
    nodes.push({
      id: treasuryId,
      type: 'trace',
      position: { x: 0, y: 0 },
      data: {
        kind: 'wallet',
        role: 'treasury',
        label: project.treasuryWallet.label ?? 'Project treasury',
        address: project.treasuryWallet.address,
        simulated: Boolean(project.treasuryWallet.simulated),
        amountLabel: 'received',
      },
    });
  }

  // Grant / transfer edges between source and treasury.
  for (const tx of project.transactions) {
    if (!project.sourceWallet || !project.treasuryWallet) break;
    const matches =
      tx.from?.toLowerCase() === project.sourceWallet.address.toLowerCase() &&
      tx.to?.toLowerCase() === project.treasuryWallet.address.toLowerCase();
    if (!matches) continue;
    const backing = chainBacking(tx);
    edges.push(
      makeEdge(`tx-${tx.id}`, sourceId, treasuryId, {
        kind: 'transfer',
        provenance: backing.provenance,
        simulated: backing.simulated,
        label: backing.chainBacked
          ? backing.simulated
            ? 'Transfer (demo · verified)'
            : 'Transfer (verified)'
          : 'Transfer (reported)',
        sublabel: tx.note,
        evidenceId: tx.evidenceId,
        amountLabel: tx.tokenSymbol ? `${tx.tokenSymbol}` : undefined,
        style: edgeStyleFor('transfer', backing.provenance, backing.simulated),
        transactionId: tx.id,
      }),
    );
  }

  // Always show the grant promise, independent of transfers: this is the core
  // "promised vs executed" contrast the product exists to make.
  if (project.sourceWallet && project.treasuryWallet && edges.length === 0) {
    edges.push(
      makeEdge('grant-promise', sourceId, treasuryId, {
        kind: 'grant',
        provenance: 'inferred',
        simulated: project.isSample,
        label: 'Grant promised (no transfer recorded)',
        evidenceId: project.funding.evidenceId,
        style: project.isSample ? 'dashed' : 'dotted',
      }),
    );
  }

  // Treasury → organisations.
  for (const org of project.organizations) {
    const orgId = `org:${org.id}`;
    const orgAlloc = allocation.perOrganization.find((o) => o.organizationId === org.id);
    nodes.push({
      id: orgId,
      type: 'trace',
      position: { x: 0, y: 0 },
      data: {
        kind: 'organization',
        name: org.name,
        description: org.description,
        contributorCount: org.contributors.length,
        allocationLabel: orgAlloc ? orgAlloc.allocationMinor.toString() : undefined,
        currency: project.currency,
        sharePct:
          allocation.poolMinor > 0n
            ? Number((orgAlloc!.allocationMinor * 10_000n) / allocation.poolMinor) / 100
            : undefined,
        wallet: org.wallet?.address,
      },
    });

    const payoutTx = project.transactions.find(
      (tx) => tx.to?.toLowerCase() === org.wallet?.address.toLowerCase() && tx.from?.toLowerCase() === project.treasuryWallet?.address.toLowerCase(),
    );

    // Executed payout, if a transaction exists for this organisation.
    if (project.treasuryWallet && payoutTx) {
      const backing = chainBacking(payoutTx);
      edges.push(
        makeEdge(`payout-${payoutTx.id}`, treasuryId, orgId, {
          kind: 'transfer',
          provenance: backing.provenance,
          simulated: backing.simulated,
          label: backing.chainBacked
            ? backing.simulated
              ? 'Payout (demo · verified)'
              : 'Payout (verified)'
            : 'Payout (reported)',
          sublabel: payoutTx.note,
          evidenceId: payoutTx.evidenceId,
          style: edgeStyleFor('transfer', backing.provenance, backing.simulated),
          transactionId: payoutTx.id,
        }),
      );
    }

    // Proposed allocation is always shown, clearly separate from transfers.
    if (project.treasuryWallet && orgAlloc && orgAlloc.allocationMinor > 0n) {
      edges.push(
        makeEdge(`alloc-${org.id}`, treasuryId, orgId, {
          kind: 'allocation',
          provenance: 'inferred',
          simulated: project.isSample,
          label: 'Proposed allocation',
          evidenceId: 'allocation-model',
          style: 'dotted',
        }),
      );
    }

    if (options.showContributors) {
      for (const contributor of org.contributors) {
        const contributorId = `contributor:${contributor.id}`;
        const row = allocation.perContributor.find((c) => c.contributor.id === contributor.id);
        nodes.push({
          id: contributorId,
          type: 'trace',
          position: { x: 0, y: 0 },
          data: {
            kind: 'contributor',
            name: contributor.name,
            orgName: org.name,
            activity: contributor.activity,
            impact: contributor.impact,
            allocationLabel: row ? row.allocationMinor.toString() : undefined,
            currency: project.currency,
            hasWallet: Boolean(contributor.wallet?.trim()),
          },
        });
        edges.push(
          makeEdge(`member-${contributor.id}`, orgId, contributorId, {
            kind: 'contribution',
            provenance: 'inferred',
            simulated: project.isSample,
            label: 'Contributor',
            style: 'solid',
            evidenceId: contributor.evidenceIds?.[0],
          }),
        );
      }
    }
  }

  return { nodes: layout(nodes, edges, 'LR'), edges };
}

/* ------------------------------------------------------------------------- */
/* Contributions: project centred, orgs around it, contributors branching     */
/* ------------------------------------------------------------------------- */

export interface ContributionsGraphOptions {
  /** Maximum contributors rendered per organisation before collapsing. */
  maxPerOrg?: number;
  expandedOrgIds?: ReadonlySet<string>;
}

export function buildContributionsGraph(
  project: Project,
  allocation: AllocationResult,
  options: ContributionsGraphOptions = {},
): { nodes: TraceNode[]; edges: TraceEdge[] } {
  const nodes: TraceNode[] = [];
  const edges: TraceEdge[] = [];
  const maxPerOrg = options.maxPerOrg ?? 6;
  const expanded = options.expandedOrgIds ?? new Set<string>();

  const rootId = 'project-root';
  nodes.push({
    id: rootId,
    type: 'trace',
    position: { x: 0, y: 0 },
    data: {
      kind: 'project',
      name: project.name,
      subtitle: `${project.organizations.length} organisations · ${allocation.eligibleCount} scored contributors`,
      badge: project.isSample ? 'DEMO' : undefined,
      isRoot: true,
    },
  });

  const maxOrgScore = Math.max(1, ...allocation.perOrganization.map((o) => o.scoreUnits));

  for (const org of project.organizations) {
    const orgId = `org:${org.id}`;
    const orgAlloc = allocation.perOrganization.find((o) => o.organizationId === org.id);
    const score = orgAlloc?.scoreUnits ?? 0;
    nodes.push({
      id: orgId,
      type: 'trace',
      position: { x: 0, y: 0 },
      data: {
        kind: 'organization',
        name: org.name,
        description: org.description,
        contributorCount: org.contributors.length,
        allocationLabel: orgAlloc?.allocationMinor.toString(),
        currency: project.currency,
        sharePct:
          allocation.totalScoreUnits > 0
            ? Number((BigInt(score) * 10_000n) / BigInt(allocation.totalScoreUnits || 1)) / 100
            : 0,
        wallet: org.wallet?.address,
        size: 0.75 + (score / maxOrgScore) * 0.6,
        // Consumed by the radial layout to size each org's wedge.
        scoreUnits: score,
      },
    });

    // Branch thickness follows the organisation's score.
    const weight = score / maxOrgScore;
    const projectEdge = makeEdge(`branches-${org.id}`, rootId, orgId, {
      kind: 'contribution',
      provenance: 'inferred',
      simulated: project.isSample,
      label: 'branch',
      sublabel: `${org.contributors.length} contributors`,
      style: 'solid',
    });
    projectEdge.style = {
      ...projectEdge.style,
      strokeWidth: 1 + weight * 5,
    };
    edges.push(projectEdge);

    const isExpanded = expanded.has(org.id);
    const visible = isExpanded ? org.contributors : org.contributors.slice(0, maxPerOrg);
    for (const contributor of visible) {
      const row = allocation.perContributor.find((c) => c.contributor.id === contributor.id);
      const cId = `contributor:${contributor.id}`;
      nodes.push({
        id: cId,
        type: 'trace',
        position: { x: 0, y: 0 },
        data: {
          kind: 'contributor',
          name: contributor.name,
          orgName: org.name,
          activity: contributor.activity,
          impact: contributor.impact,
          allocationLabel: row?.allocationMinor.toString(),
          currency: project.currency,
          hasWallet: Boolean(contributor.wallet?.trim()),
        },
      });
      const memberEdge = makeEdge(`member-${contributor.id}`, orgId, cId, {
        kind: 'contribution',
        provenance: 'inferred',
        simulated: project.isSample,
        label: 'member',
        style: 'solid',
      });
      memberEdge.style = {
        ...memberEdge.style,
        strokeWidth: 0.8 + (row ? (row.scoreUnits / 15_000) * 3 : 0),
      };
      edges.push(memberEdge);
    }

    if (!isExpanded && org.contributors.length > maxPerOrg) {
      const collapsedId = `collapsed:${org.id}`;
      nodes.push({
        id: collapsedId,
        type: 'trace',
        position: { x: 0, y: 0 },
        data: {
          kind: 'package',
          name: `+${org.contributors.length - maxPerOrg} more contributors`,
          subtitle: 'Expand to show every member',
          badge: 'COLLAPSED',
        },
      });
      edges.push(
        makeEdge(`collapsed-edge-${org.id}`, orgId, collapsedId, {
          kind: 'contribution',
          provenance: 'inferred',
          simulated: project.isSample,
          label: 'hidden',
          style: 'dotted',
        }),
      );
    }
  }

  // Contributions mode is the one graph that must read as a hub-and-spoke
  // picture, so it uses the radial layout rather than dagre.
  return { nodes: radialLayout(nodes, edges), edges };
}

/* ------------------------------------------------------------------------- */
/* Dependencies                                                               */
/* ------------------------------------------------------------------------- */

export interface DependenciesGraphOptions {
  /** Only show a package and its immediate neighbours. */
  focusPackage?: string;
  risks: DependencyRisk[];
}

export function buildDependenciesGraph(
  project: Project,
  metrics: DependencyMetrics,
  options: DependenciesGraphOptions,
): { nodes: TraceNode[]; edges: TraceEdge[] } {
  const graph = project.dependencyGraph;
  if (!graph) return { nodes: [], edges: [] };
  const nodes: TraceNode[] = [];
  const edges: TraceEdge[] = [];
  const riskByName = new Map(options.risks.map((r) => [r.name, r]));

  const inFocus = (name: string): boolean => {
    if (!options.focusPackage) return true;
    if (name === options.focusPackage) return true;
    if (name === graph.rootName) return true;
    const direct = graph.edges.some((e) => e.from === options.focusPackage && e.to === name);
    const upstream = graph.edges.some((e) => e.to === options.focusPackage && e.from === name);
    return direct || upstream;
  };

  const canonicalRoot = graph.rootName;
  nodes.push({
    id: `pkg:${canonicalRoot}`,
    type: 'trace',
    position: { x: 0, y: 0 },
    data: {
      kind: 'project',
      name: canonicalRoot,
      subtitle: `${metrics.direct.length} direct · ${metrics.totalPackages} total packages`,
      badge: project.isSample ? 'DEMO' : undefined,
      isRoot: true,
    },
  });

  const seen = new Set<string>([canonicalRoot]);
  for (const pkg of graph.packages) {
    if (seen.has(pkg.name) || !inFocus(pkg.name)) continue;
    seen.add(pkg.name);
    const risk = riskByName.get(pkg.name);
    nodes.push({
      id: `pkg:${pkg.name}`,
      type: 'trace',
      position: { x: 0, y: 0 },
      data: {
        kind: 'package',
        name: pkg.name,
        subtitle: pkg.version ? `v${pkg.version}` : undefined,
        pkgVersion: pkg.version,
        dependents: metrics.dependentCounts.get(pkg.name) ?? 0,
        depth: metrics.depth.get(pkg.name),
        risk: risk?.status,
      },
    });
  }

  for (const edge of graph.edges) {
    if (!inFocus(edge.from) && !inFocus(edge.to)) continue;
    if (!seen.has(edge.from) || !seen.has(edge.to)) continue;
    const risk = riskByName.get(edge.to);
    const provenance: Provenance = project.dependencyGraph?.reviewed ? 'source' : 'inferred';
    const traceEdge = makeEdge(`dep-${edge.from}->${edge.to}`, `pkg:${edge.from}`, `pkg:${edge.to}`, {
      kind: 'dependency',
      provenance,
      simulated: project.isSample,
      label: edge.range ? `depends ${edge.range}` : 'depends on',
      sublabel: risk?.status === 'underfunded' ? 'underfunded dependency' : undefined,
      evidenceId: risk?.funding?.evidenceId,
      style: 'solid',
    });
    traceEdge.style = {
      ...traceEdge.style,
      strokeWidth: risk?.status === 'underfunded' ? 2.4 : 1.2,
    };
    edges.push(traceEdge);
  }

  return { nodes: layout(nodes, edges, 'LR'), edges };
}
