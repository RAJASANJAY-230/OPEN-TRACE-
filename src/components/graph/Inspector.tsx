/**
 * Right-side evidence inspector.
 *
 * Every node and every edge can be opened here. For an edge the panel always
 * answers five questions, in this order:
 *   1. What is this relationship? (kind + label)
 *   2. How strong is the evidence? (provenance chip, demo-prefixed when simulated)
 *   3. What exactly supports it? (evidence record, source URL, transaction)
 *   4. What arithmetic produced the number? (calculation/assumption)
 *   5. When was it recorded?
 *
 * If an edge has no supporting evidence it is explicitly labelled "Inferred"
 * and the panel says so rather than leaving the user to guess.
 */
import { X, ExternalLink, Scale, ShieldCheck, Link2, Calculator } from 'lucide-react';
import type { TraceEdge, TraceNode } from '../../lib/graph';
import type { Project } from '../../types';
import { findEvidence } from '../../lib/provenance';
import { ACTIVITY_LABEL, IMPACT_LABEL, formatScore } from '../../lib/allocation';
import { formatWei } from '../../lib/money';
import { ProvenanceChip, Money } from '../primitives';
import type { ActivityLevel, ImpactLevel } from '../../types';

const EDGE_KIND_LABEL: Record<string, string> = {
  transfer: 'Executed transfer',
  grant: 'Grant promise',
  allocation: 'Proposed allocation',
  contribution: 'Membership',
  dependency: 'Package dependency',
};

export function InspectorHeader({ kicker, title, onClose }: { kicker: string; title: string; onClose: () => void }) {
  return (
    <div className="inspector-head">
      <div className="inspector-head-text">
        <div className="inspector-kicker">{kicker}</div>
        <div className="inspector-title">{title}</div>
      </div>
      <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label="Close inspector">
        <X size={13} />
      </button>
    </div>
  );
}

export function EdgeInspector({
  edge,
  project,
  onClose,
}: {
  edge: TraceEdge;
  project: Project;
  onClose: () => void;
}) {
  const data = edge.data!;
  const evidence = findEvidence(project, data.evidenceId);
  const tx = data.transactionId ? project.transactions.find((t) => t.id === data.transactionId) : undefined;

  const calculation =
    data.kind === 'allocation'
      ? 'Proposed allocation = planning pool × contributor score ÷ total eligible score. See the Contributors page for the full arithmetic.'
      : data.kind === 'contribution'
        ? 'Membership is recorded in the project record and scored with the activity × impact formula. It is not a chain relationship.'
        : data.kind === 'dependency'
          ? 'Imported from the package manifest or graph file. Reach and risk are computed from this graph only.'
          : undefined;

  return (
    <aside className="inspector" aria-label="Edge inspector">
      <InspectorHeader
        kicker={`Edge · ${EDGE_KIND_LABEL[data.kind] ?? data.kind}`}
        title={data.label}
        onClose={onClose}
      />
      <div className="inspector-body">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          <ProvenanceChip provenance={data.provenance} simulated={data.simulated} />
          <span className="status-pill">{data.style === 'solid' ? 'Solid · executed' : data.style === 'dashed' ? 'Dashed · documented' : 'Dotted · proposed'}</span>
        </div>

        <dl className="kv">
          <dt>Relationship</dt>
          <dd>{EDGE_KIND_LABEL[data.kind] ?? data.kind}</dd>
          <dt>From</dt>
          <dd className="mono">{edge.source}</dd>
          <dt>To</dt>
          <dd className="mono">{edge.target}</dd>
          {data.amountLabel ? (
            <>
              <dt>Amount</dt>
              <dd>{data.amountLabel}</dd>
            </>
          ) : null}
        </dl>

        <div className="kv-block">
          <div className="kv-block-title">
            <ShieldCheck size={10} style={{ marginRight: 4, verticalAlign: -1 }} />
            Evidence
          </div>
          {evidence ? (
            <>
              <dl className="kv">
                <dt>Record</dt>
                <dd>{evidence.label}</dd>
                <dt>Kind</dt>
                <dd>{evidence.kind}</dd>
                <dt>Date</dt>
                <dd>{evidence.date ?? 'Undated'}</dd>
                {evidence.reference ? (
                  <>
                    <dt>Reference</dt>
                    <dd className="mono">{evidence.reference}</dd>
                  </>
                ) : null}
              </dl>
              {evidence.sourceUrl ? (
                <a
                  href={evidence.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--sm"
                  style={{ marginTop: 8 }}
                >
                  <Link2 size={11} /> Open source <ExternalLink size={10} />
                </a>
              ) : null}
              {evidence.note ? <div className="note-box" style={{ marginTop: 8 }}>{evidence.note}</div> : null}
            </>
          ) : (
            <div className="note-box">
              No evidence is attached to this edge. It is therefore <strong>Inferred</strong> — a
              hypothesis or a calculation, not a documented or verified fact.
            </div>
          )}
        </div>

        {tx ? (
          <div className="kv-block">
            <div className="kv-block-title">Transaction</div>
            <dl className="kv">
              <dt>Hash</dt>
              <dd className="mono" style={{ wordBreak: 'break-all' }}>{tx.hash}</dd>
              <dt>Status</dt>
              <dd>{tx.status === 'verified' ? 'Receipt verified' : 'Reported only'}</dd>
              {tx.from ? (
                <>
                  <dt>From</dt>
                  <dd className="mono">{tx.from}</dd>
                </>
              ) : null}
              {tx.to ? (
                <>
                  <dt>To</dt>
                  <dd className="mono">{tx.to}</dd>
                </>
              ) : null}
              {tx.valueWei ? (
                <>
                  <dt>Value</dt>
                  <dd>{formatWei(tx.valueWei)} {tx.tokenSymbol ?? ''}</dd>
                </>
              ) : null}
              {tx.blockNumber ? (
                <>
                  <dt>Block</dt>
                  <dd className="mono">{tx.blockNumber}</dd>
                </>
              ) : null}
            </dl>
            {tx.simulated ? (
              <div className="note-box note-box--warn" style={{ marginTop: 8 }}>
                Demo transaction. This hash was never fetched from a chain and is not a real transfer.
              </div>
            ) : null}
            {tx.explorerUrl ? (
              <a href={tx.explorerUrl} target="_blank" rel="noopener noreferrer" className="btn btn--sm" style={{ marginTop: 8 }}>
                View on explorer <ExternalLink size={10} />
              </a>
            ) : null}
          </div>
        ) : null}

        {calculation ? (
          <div className="kv-block">
            <div className="kv-block-title">
              <Calculator size={10} style={{ marginRight: 4, verticalAlign: -1 }} />
              Calculation / assumption
            </div>
            <p className="inline-note">{calculation}</p>
          </div>
        ) : null}

        <div className="kv-block">
          <div className="kv-block-title">Provenance rule applied</div>
          <p className="inline-note">
            {data.provenance === 'onchain'
              ? data.simulated
                ? 'Demo · On-chain verified (simulated): presented as a chain-style record for the demo only.'
                : 'A transaction and receipt were fetched from the configured EVM RPC. This proves a transfer occurred — not what work it funded.'
              : data.provenance === 'source'
                ? 'A cited public document supports this relationship. Documentation can state intent or a payment; it is not chain proof.'
                : 'No verified support. Manually entered or computed, so it must be read as a hypothesis.'}
          </p>
          <p className="evidence-link-meta" style={{ marginTop: 6 }}>
            Last updated {new Date(project.updatedAt).toLocaleDateString()}
          </p>
        </div>
      </div>
    </aside>
  );
}

export function NodeInspector({
  node,
  project,
  onClose,
  onJumpToContributors,
}: {
  node: TraceNode;
  project: Project;
  onClose: () => void;
  onJumpToContributors: () => void;
}) {
  const data = node.data;

  const org = data.kind === 'organization'
    ? project.organizations.find((o) => `org:${o.id}` === node.id)
    : project.organizations.find((o) => o.contributors.some((c) => `contributor:${c.id}` === node.id));

  const contributor = data.kind === 'contributor'
    ? project.organizations.flatMap((o) => o.contributors).find((c) => `contributor:${c.id}` === node.id)
    : undefined;

  const wallet = data.kind === 'wallet'
    ? data.role === 'source'
      ? project.sourceWallet
      : project.treasuryWallet
    : undefined;

  const title = data.kind === 'wallet'
    ? (data.label as string)
    : data.kind === 'project' || data.kind === 'package'
      ? (data.name as string)
      : (data.name as string);

  return (
    <aside className="inspector" aria-label="Node inspector">
      <InspectorHeader
        kicker={
          data.kind === 'wallet'
            ? `Wallet · ${data.role}`
            : data.kind === 'organization'
              ? 'Organisation'
              : data.kind === 'contributor'
                ? 'Contributor'
                : data.kind === 'project'
                  ? 'Project'
                  : 'Package'
        }
        title={title}
        onClose={onClose}
      />
      <div className="inspector-body">
        {data.kind === 'wallet' ? (
          <>
            <div style={{ marginBottom: 12 }}>
              <ProvenanceChip
                provenance={wallet?.evidenceId ? 'source' : 'inferred'}
                simulated={Boolean(wallet?.simulated)}
              />
            </div>
            <dl className="kv">
              <dt>Address</dt>
              <dd className="mono" style={{ wordBreak: 'break-all' }}>{wallet?.address ?? (data.address as string)}</dd>
              {wallet?.chainId ? (
                <>
                  <dt>Chain id</dt>
                  <dd>{wallet.chainId}</dd>
                </>
              ) : null}
              <dt>Purpose</dt>
              <dd>{data.role === 'source' ? 'Grant source wallet' : 'Project treasury'}</dd>
            </dl>
            {wallet?.docUrl ? (
              <a href={wallet.docUrl} target="_blank" rel="noopener noreferrer" className="btn btn--sm" style={{ marginTop: 10 }}>
                <Link2 size={11} /> Wallet documentation <ExternalLink size={10} />
              </a>
            ) : (
              <div className="note-box" style={{ marginTop: 10 }}>
                No public documentation links this wallet to the project. Treat the association as Inferred.
              </div>
            )}
            {wallet?.simulated ? (
              <div className="note-box note-box--warn" style={{ marginTop: 8 }}>
                Demo wallet. The address is intentionally not a valid 20-byte EVM address.
              </div>
            ) : null}
            <div className="kv-block">
              <div className="kv-block-title">Funding at this point</div>
              <dl className="kv">
                <dt>Promised</dt>
                <dd><Money minor={project.funding.promisedMinor} currency={project.funding.currency} /></dd>
                <dt>Received</dt>
                <dd><Money minor={project.funding.receivedMinor} currency={project.funding.currency} /></dd>
                <dt>Spent</dt>
                <dd><Money minor={project.funding.spentMinor} currency={project.funding.currency} /></dd>
                <dt>Reserve</dt>
                <dd><Money minor={project.funding.reserveMinor} currency={project.funding.currency} /></dd>
              </dl>
            </div>
          </>
        ) : null}

        {data.kind === 'organization' && org ? (
          <>
            <p className="inline-note" style={{ marginBottom: 12 }}>{org.description}</p>
            <dl className="kv">
              <dt>Contributors</dt>
              <dd>{org.contributors.length}</dd>
              <dt>Scored</dt>
              <dd>{org.contributors.filter((c) => c.wallet?.trim()).length} with a wallet</dd>
              {org.wallet ? (
                <>
                  <dt>Wallet</dt>
                  <dd className="mono" style={{ wordBreak: 'break-all' }}>{org.wallet.address}</dd>
                </>
              ) : null}
              {data.allocationLabel ? (
                <>
                  <dt>Proposed</dt>
                  <dd><Money minor={data.allocationLabel as string} currency={project.currency} /></dd>
                </>
              ) : null}
            </dl>
            <button type="button" className="btn btn--sm" style={{ marginTop: 10 }} onClick={onJumpToContributors}>
              <Scale size={11} /> Open allocation ledger
            </button>
          </>
        ) : null}

        {data.kind === 'contributor' && contributor ? (
          <>
            <div style={{ marginBottom: 12 }}>
              <ProvenanceChip provenance="inferred" simulated={project.isSample} />
            </div>
            <dl className="kv">
              <dt>Organisation</dt>
              <dd>{org?.name}</dd>
              <dt>Activity</dt>
              <dd>{ACTIVITY_LABEL[contributor.activity as ActivityLevel]} × {data.activity === 'active' ? '1.00' : data.activity === 'moderate' ? '0.65' : '0.30'}</dd>
              <dt>Impact</dt>
              <dd>{IMPACT_LABEL[contributor.impact as ImpactLevel]} × {contributor.impact === 'high' ? '1.50' : contributor.impact === 'standard' ? '1.00' : '0.60'}</dd>
              <dt>Score</dt>
              <dd>
                {formatScore(
                  (contributor.activity === 'active' ? 100 : contributor.activity === 'moderate' ? 65 : 30) *
                    (contributor.impact === 'high' ? 150 : contributor.impact === 'standard' ? 100 : 60),
                )}
              </dd>
              {data.allocationLabel ? (
                <>
                  <dt>Proposed</dt>
                  <dd><Money minor={data.allocationLabel as string} currency={project.currency} /></dd>
                </>
              ) : null}
              <dt>Wallet</dt>
              <dd>
                {contributor.wallet?.trim() ? (
                  <span className="mono" style={{ wordBreak: 'break-all' }}>{contributor.wallet}</span>
                ) : (
                  <span className="status-pill status-pill--warn">Needs wallet / details</span>
                )}
              </dd>
            </dl>
            {contributor.profileUrl ? (
              <a href={contributor.profileUrl} target="_blank" rel="noopener noreferrer" className="btn btn--sm" style={{ marginTop: 10 }}>
                <Link2 size={11} /> Profile <ExternalLink size={10} />
              </a>
            ) : (
              <p className="inline-note" style={{ marginTop: 8 }}>No profile URL on file.</p>
            )}
            {contributor.notes ? <div className="note-box" style={{ marginTop: 10 }}>{contributor.notes}</div> : null}
            <div className="note-box" style={{ marginTop: 10 }}>
              Activity and impact ratings are human judgements entered by the project owner. They are not
              on-chain facts and do not measure work quality.
            </div>
          </>
        ) : null}

        {data.kind === 'project' || data.kind === 'package' ? (
          <>
            <dl className="kv">
              <dt>Name</dt>
              <dd>{data.name as string}</dd>
              {data.pkgVersion ? (
                <>
                  <dt>Version</dt>
                  <dd>{String(data.pkgVersion)}</dd>
                </>
              ) : null}
              {data.subtitle ? (
                <>
                  <dt>Summary</dt>
                  <dd>{data.subtitle as string}</dd>
                </>
              ) : null}
              {data.dependents !== undefined ? (
                <>
                  <dt>Dependents</dt>
                  <dd>{data.dependents as number} packages in this graph depend on it</dd>
                </>
              ) : null}
              {data.depth !== undefined ? (
                <>
                  <dt>Depth</dt>
                  <dd>{data.depth as number} from the project root</dd>
                </>
              ) : null}
            </dl>
            {data.kind === 'package' ? (
              <p className="inline-note" style={{ marginTop: 10 }}>
                Open Risk &amp; Report to attach documented funding or run a counterfactual for this package.
              </p>
            ) : null}
          </>
        ) : null}

        <div className="kv-block">
          <div className="kv-block-title">Project evidence</div>
          <p className="inline-note">
            {project.evidence.length} evidence record{project.evidence.length === 1 ? '' : 's'} on this project.{' '}
            {project.isSample ? 'All demo records are simulated.' : ''}
          </p>
        </div>
      </div>
    </aside>
  );
}

/** Legend shared by the Trace Map, matching the actual edge styling rules. */
export function GraphLegend({ mode }: { mode: 'money' | 'contributions' | 'dependencies' }) {
  return (
    <div className="graph-legend" aria-label="Map legend">
      <div className="legend-title">Edge style</div>
      <div className="legend-row">
        <span className="prov prov--onchain" style={{ padding: '0 4px' }}><span className="prov-mark" />On-chain</span>
        {mode === 'dependencies' ? 'verified dependency' : 'verified transfer'}
      </div>
      <div className="legend-row">
        <span className="prov prov--source" style={{ padding: '0 4px' }}><span className="prov-mark" />Source</span>
        documented
      </div>
      <div className="legend-row">
        <span className="prov prov--inferred" style={{ padding: '0 4px' }}><span className="prov-mark" />Inferred</span>
        proposed / computed
      </div>
      <div className="legend-row" style={{ marginTop: 3 }}>
        <span className="legend-line" />
        executed
      </div>
      <div className="legend-row">
        <span className="legend-line legend-line--dashed" />
        documented
      </div>
      <div className="legend-row">
        <span className="legend-line legend-line--dotted" />
        proposed / inferred
      </div>
      {mode === 'contributions' ? (
        <div className="legend-row" style={{ marginTop: 3 }}>
          <span className="legend-line" style={{ borderTopWidth: 4 }} />
          branch weight = org score
        </div>
      ) : null}
    </div>
  );
}


