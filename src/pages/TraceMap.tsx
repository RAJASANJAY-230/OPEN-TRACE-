/**
 * Trace Map — the primary visual surface.
 *
 * Three modes, each answering a different question:
 *   money          how did value move, and what was merely promised?
 *   contributions  who contributes, weighted by score?
 *   dependencies   what does the project depend on, and where is funding missing?
 *
 * Selection state is shared by the canvas and the inspector so clicking a node
 * or an edge always reveals its provenance.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Coins, GitFork, Package, Users } from 'lucide-react';
import type { Project } from '../types';
import { computeAllocation } from '../lib/allocation';
import { computeDependencyMetrics, computeRisk } from '../lib/dependencies';
import {
  buildContributionsGraph,
  buildDependenciesGraph,
  buildMoneyGraph,
  type TraceEdge,
  type TraceMode,
  type TraceNode,
} from '../lib/graph';
import { GraphCanvas } from '../components/graph/GraphCanvas';
import { EdgeInspector, GraphLegend, NodeInspector } from '../components/graph/Inspector';
import { Callout } from '../components/primitives';

const MODE_META: Record<TraceMode, { label: string; icon: typeof Coins; blurb: string }> = {
  money: {
    label: 'Money flow',
    icon: Coins,
    blurb:
      'Grant source → treasury → organisation → contributor. Solid lines are executed transfers, dashed lines are documented claims, dotted lines are proposed allocations.',
  },
  contributions: {
    label: 'Contributions',
    icon: Users,
    blurb:
      'The project sits at the centre, organisations branch from it, and contributor branches are sized by contribution score. Node figures are proposed allocations.',
  },
  dependencies: {
    label: 'Dependencies',
    icon: Package,
    blurb:
      'Direct and transitive packages. Red-edged nodes are heuristically underfunded; grey ones have no funding evidence at all.',
  },
};

export function TraceMapPage({ project }: { project: Project }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // The contributions view is the default: the project at the centre, its
  // organisations around it, and developer branches sized by contribution.
  const mode = (params.get('mode') as TraceMode) ?? 'contributions';
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | undefined>();
  const [showContributors, setShowContributors] = useState(false);
  const [expandedOrgIds, setExpandedOrgIds] = useState<Set<string>>(new Set());
  const [focusPackage, setFocusPackage] = useState<string>('');
  const [selected, setSelected] = useState<
    { type: 'node'; node: TraceNode } | { type: 'edge'; edge: TraceEdge } | undefined
  >();
  const containerRef = useRef<HTMLDivElement>(null);

  const allocation = useMemo(
    () => computeAllocation(BigInt(project.planning.poolMinor), project.organizations),
    [project],
  );
  const metrics = useMemo(() => computeDependencyMetrics(project.dependencyGraph), [project.dependencyGraph]);
  const risk = useMemo(() => computeRisk(metrics, project.packageFunding), [metrics, project.packageFunding]);

  // Reset selection when the project or mode changes so a stale inspector never
  // describes a node from another graph.
  useEffect(() => {
    setSelected(undefined);
    setSelectedNodeId(undefined);
    setSelectedEdgeId(undefined);
  }, [project.id, mode]);

  const graph = useMemo(() => {
    if (mode === 'money') {
      return buildMoneyGraph(project, { showContributors, allocation });
    }
    if (mode === 'contributions') {
      return buildContributionsGraph(project, allocation, { expandedOrgIds, maxPerOrg: 5 });
    }
    return buildDependenciesGraph(project, metrics, { focusPackage: focusPackage || undefined, risks: risk.all });
  }, [mode, project, allocation, showContributors, expandedOrgIds, metrics, risk.all, focusPackage]);

  const modeMeta = MODE_META[mode];

  function setMode(next: TraceMode) {
    const newParams = new URLSearchParams(params);
    newParams.set('mode', next);
    setParams(newParams, { replace: true });
  }

  return (
    <div className="container page">
      <div className="page-head" style={{ marginBottom: 14 }}>
        <div>
          <div className="eyebrow" style={{ marginBottom: 5 }}>
            Trace map · {modeMeta.label}
          </div>
          <h1 className="page-title" style={{ fontSize: 23 }}>How value and work connect</h1>
          <p className="page-sub" style={{ maxWidth: "74ch" }}>{modeMeta.blurb}</p>
        </div>
        <div className="page-actions">
          <div className="segmented" role="group" aria-label="Trace map mode">
            {(Object.keys(MODE_META) as TraceMode[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                onClick={() => setMode(key)}
              >
                {MODE_META[key].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="toolbar" style={{ marginBottom: 12 }}>
        {mode === 'money' ? (
          <label className="check">
            <input
              type="checkbox"
              checked={showContributors}
              onChange={(event) => setShowContributors(event.target.checked)}
            />
            Show individual contributors
          </label>
        ) : null}
        {mode === 'contributions' ? (
          <>
            <span className="inline-note">
              Showing up to 5 contributors per organisation · click a “+N more” node to expand.
            </span>
            {expandedOrgIds.size > 0 ? (
              <button type="button" className="btn btn--sm" onClick={() => setExpandedOrgIds(new Set())}>
                Collapse all branches
              </button>
            ) : null}
          </>
        ) : null}
        {mode === 'dependencies' && project.dependencyGraph ? (
          <label className="check" style={{ gap: 8 }}>
            Focus package
            <select
              className="select"
              style={{ width: 240, height: 28 }}
              value={focusPackage}
              onChange={(event) => setFocusPackage(event.target.value)}
            >
              <option value="">Whole graph</option>
              {metrics.direct.map((name) => (
                <option key={name} value={name}>
                  {name} (direct)
                </option>
              ))}
              {risk.critical.map((r) =>
                metrics.direct.includes(r.name) ? null : (
                  <option key={r.name} value={r.name}>
                    {r.name} (critical)
                  </option>
                ),
              )}
            </select>
          </label>
        ) : null}
        <span style={{ flex: 1 }} />
        <span className="inline-note">
          {graph.edges.length} edges · {graph.nodes.length} nodes
        </span>
      </div>

      <div className="trace-layout">
        <div ref={containerRef}>
          <GraphCanvas
            nodes={graph.nodes}
            edges={graph.edges}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            onSelectNode={(node) => {
              setSelected({ type: 'node', node });
              setSelectedNodeId(node.id);
              setSelectedEdgeId(undefined);
              // Clicking a "+N more" node expands that organisation in place.
              // It must not open an inspector: the node stands for the hidden
              // people, not an entity of its own.
              if (node.id.startsWith('collapsed:')) {
                const orgId = node.id.slice('collapsed:'.length);
                setExpandedOrgIds((prev) => new Set(prev).add(orgId));
                setSelected(undefined);
                setSelectedNodeId(undefined);
              }
            }}
            onSelectEdge={(edge) => {
              setSelected({ type: 'edge', edge });
              setSelectedEdgeId(edge.id);
              setSelectedNodeId(undefined);
            }}
            onClearSelection={() => {
              setSelected(undefined);
              setSelectedNodeId(undefined);
              setSelectedEdgeId(undefined);
            }}
            ariaLabel={`${modeMeta.label} graph for ${project.name}`}
            legend={<GraphLegend mode={mode} />}
            emptyTitle={
              mode === 'dependencies' ? 'No dependency graph yet' : 'No relationships to draw yet'
            }
            emptyBody={
              mode === 'dependencies'
                ? 'Import a package.json, package-lock.json, or a JSON dependency graph to see packages, dependents and funding gaps.'
                : 'Add a source wallet, treasury, organisations and contributors in Project Data to build this map.'
            }
            emptyAction={
              mode === 'dependencies' ? (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => navigate(`/project/${project.id}/data#import-deps`)}
                >
                  <GitFork size={11} /> Import dependencies
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => navigate(`/project/${project.id}/data`)}
                >
                  Edit project data
                </button>
              )
            }
          />
          <div className="toolbar" style={{ marginTop: 10 }}>
            <Callout tone="info">
              Edge labels show the provenance level as text. Click any edge to see its evidence, source
              URL, transaction and calculation. Demo edges are marked{' '}
              <strong>Demo · … (simulated)</strong> and are not chain proof.
            </Callout>
          </div>
        </div>

        {selected?.type === 'edge' ? (
          <EdgeInspector
            edge={selected.edge}
            project={project}
            onClose={() => {
              setSelected(undefined);
              setSelectedEdgeId(undefined);
            }}
          />
        ) : selected?.type === 'node' ? (
          <NodeInspector
            node={selected.node}
            project={project}
            onClose={() => {
              setSelected(undefined);
              setSelectedNodeId(undefined);
            }}
            onJumpToContributors={() => navigate(`/project/${project.id}/contributors`)}
          />
        ) : (
          <aside className="inspector" aria-label="Inspector">
            <div className="inspector-head">
              <div className="inspector-head-text">
                <div className="inspector-kicker">Inspector</div>
                <div className="inspector-title">Nothing selected</div>
              </div>
            </div>
            <div className="inspector-empty">
              <div style={{ marginBottom: 8 }}>
                <ModeGlyph mode={mode} />
              </div>
              Click a node to see the entity, or an edge to see its provenance,
              evidence, transaction details and calculation.
              <div style={{ marginTop: 14, textAlign: 'left' }}>
                <div className="kv-block-title">What the labels mean</div>
                <ProvenanceKey />
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function ModeGlyph({ mode }: { mode: TraceMode }) {
  const Icon = MODE_META[mode].icon;
  return <Icon size={22} color="var(--ink-300)" aria-hidden="true" />;
}

function ProvenanceKey() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {[
        ['onchain', 'Transaction and receipt fetched from a configured RPC.'],
        ['source', 'A cited public document, reviewed by a person.'],
        ['inferred', 'Human-entered or computed. A hypothesis, not a fact.'],
      ].map(([p, text]) => (
        <div key={p} style={{ fontSize: 10.5, color: 'var(--ink-500)', lineHeight: 1.5 }}>
          <span className={`prov prov--${p}`} style={{ marginRight: 6 }}>
            <span className="prov-mark" />
            {p === 'onchain' ? 'On-chain verified' : p === 'source' ? 'Source verified' : 'Inferred'}
          </span>
          {text}
        </div>
      ))}
    </div>
  );
}
