/**
 * Overview — the project's economic summary.
 *
 * Promised, received, spent, the planning pool and the dependency risk signal
 * are deliberately separate figures in separate cards. Collapsing them would be
 * exactly the error this product exists to expose: a promised grant is not money
 * received, and a proposed allocation is not a payment.
 */
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CircleDollarSign,
  ExternalLink,
  FileText,
  GitBranch,
  Package,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react';
import type { Project } from '../types';
import {
  computeAllocation,
  ALLOCATION_FORMULA_LINES,
  formatScore,
} from '../lib/allocation';
import { computeDependencyMetrics, computeRisk } from '../lib/dependencies';
import { formatMinorCompact, formatMinor, subMinor, toBigIntSafe } from '../lib/money';
import { Callout, Metric, Money, ProvenanceChip, formatPct } from '../components/primitives';

export function OverviewPage({ project }: { project: Project }) {
  const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
  const metrics = computeDependencyMetrics(project.dependencyGraph);
  const risk = computeRisk(metrics, project.packageFunding);
  const contributorCount = project.organizations.reduce((acc, o) => acc + o.contributors.length, 0);

  const promised = toBigIntSafe(project.funding.promisedMinor);
  const received = toBigIntSafe(project.funding.receivedMinor);
  const spent = toBigIntSafe(project.funding.spentMinor);
  const reserve = toBigIntSafe(project.funding.reserveMinor);
  const lingering = toBigIntSafe(subMinor(project.funding.receivedMinor, project.funding.spentMinor));

  const receivedRatio = promised > 0n ? Number((received * 10_000n) / promised) / 10_000 : 0;
  const spentRatio = received > 0n ? Number((spent * 10_000n) / received) / 10_000 : 0;

  // Underfunded AND critical are two different things; a package can be badly
  // funded without being depended on widely. Keep them distinct so no label
  // overstates what the graph shows.
  const underfunded = risk.all.filter((r) => r.status === 'underfunded');
  const criticalPackages = risk.critical.length;
  const topRisk =
    risk.critical.find((r) => r.status !== 'adequately-funded') ?? risk.critical[0] ?? risk.all[0];

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 6 }}>
            Project overview
          </div>
          <h1 className="page-title">{project.name}</h1>
          <p className="page-sub">{project.description}</p>
          <div className="chip-row" style={{ marginTop: 10 }}>
            <a href={project.repoUrl} target="_blank" rel="noopener noreferrer" className="status-pill">
              <GitBranch size={10} /> repository <ExternalLink size={9} />
            </a>
            <span className="status-pill">{project.chain ?? 'No chain configured'}</span>
            <span className="status-pill">{project.currency}</span>
            {(project.tags ?? []).map((tag) => (
              <span className="status-pill" key={tag}>
                {tag}
              </span>
            ))}
            {project.isSample ? <span className="status-pill status-pill--reported">Sample project</span> : null}
          </div>
        </div>
        <div className="page-actions">
          <Link to={`/project/${project.id}/contributors`} className="btn btn--primary btn--lg">
            <Users size={13} /> Allocation ledger
          </Link>
          <Link to={`/project/${project.id}/risk`} className="btn btn--lg">
            <FileText size={13} /> Generate report
          </Link>
        </div>
      </div>

      <section className="card section-gap" aria-labelledby="opentrace-purpose">
        <div className="card-body">
          <h2 id="opentrace-purpose" className="card-title">
            Follow funding. Understand dependency risk.
          </h2>
          <p className="card-sub">
            OpenTrace connects funding evidence with a project’s software dependency
            graph, helping teams see what is funded, what remains uncertain, and which
            packages may create the greatest dependency exposure.
          </p>

          <div className="chip-row" style={{ marginTop: 12 }}>
            <span className="status-pill">1. Import dependency data</span>
            <span className="status-pill">2. Review funding evidence</span>
            <span className="status-pill">3. Explore allocation and risk</span>
          </div>

          <p className="inline-note" style={{ marginTop: 10 }}>
            Risk scores are heuristic signals, not predictions of failure. Proposed
            allocations are planning estimates, not payments.
          </p>
        </div>
      </section>

      <div className="metrics">
        <Metric
          label="Grant promised"
          value={<Money minor={project.funding.promisedMinor} currency={project.funding.currency} compact />}
          note={
            <span>
              {formatMinor(project.funding.promisedMinor, project.funding.currency)} ·{' '}
              <ProvenanceChip provenance={project.isSample ? 'source' : 'inferred'} simulated={project.isSample} compact />
            </span>
          }
          title="The amount documented as promised. This is not money in hand."
        />
        <Metric
          label="Received"
          value={<Money minor={project.funding.receivedMinor} currency={project.funding.currency} compact />}
          note={`${formatPct(receivedRatio * 100, 1)} of the promise`}
          progress={receivedRatio}
          title="Reported as received. Verified on-chain only where a transaction is marked on-chain verified."
        />
        <Metric
          label="Spent / paid out"
          value={<Money minor={project.funding.spentMinor} currency={project.funding.currency} compact />}
          note={`${formatPct(spentRatio * 100, 1)} of received`}
          progress={spentRatio}
        />
        <Metric
          label="Remaining"
          value={
            <Money
              minor={reserve > 0n ? project.funding.reserveMinor : lingering.toString()}
              currency={project.funding.currency}
              compact
            />
          }
          note={
            reserve > 0n
              ? 'Recorded reserve'
              : 'Derived: received − spent (no reserve recorded)'
          }
          title="Reported reserve if present, otherwise received minus spent."
        />
        <Metric
          label="Proposed allocation"
          value={<Money minor={project.planning.poolMinor} currency={project.currency} compact />}
          tone="accent"
          note={
            <span>
              Planning pool · <ProvenanceChip provenance="inferred" simulated={project.isSample} compact />
            </span>
          }
          badge={<span className="tnode-badge">PROPOSED</span>}
          title="The amount being modelled. Not a payment and not necessarily money received."
        />
        <Metric
          label="Dependency risk"
          value={
            risk.hasFundingEvidence && risk.aggregateRisk !== undefined ? (
              formatPct(risk.aggregateRisk * 100, 0)
            ) : (
              <span style={{ fontSize: 16, color: 'var(--ink-500)' }}>Insufficient evidence</span>
            )
          }
          tone={underfunded.length > 0 ? 'warn' : 'default'}
          note={
            risk.hasFundingEvidence
              ? `Coverage known for only ${risk.assessedCount}/${risk.all.length} packages · ${risk.fundingUnknownCount} unknown`
              : `${metrics.totalPackages} packages · ${risk.fundingUnknownCount} with no funding record`
          }
          title="Heuristic, reach-weighted. Not a probability of failure."
        />
      </div>

      <div className="two-col section-gap">
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <CircleDollarSign size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Where the money is</div>
                <div className="card-sub">Promised, received and spent are tracked separately</div>
              </div>
              <span style={{ flex: 1 }} />
              <Link to={`/project/${project.id}/trace`} className="btn btn--sm">
                Open trace map <ArrowRight size={11} />
              </Link>
            </div>
            <div className="card-body">
              <dl className="kv" style={{ gridTemplateColumns: '150px minmax(0,1fr)' }}>
                <dt>Promised</dt>
                <dd><Money minor={project.funding.promisedMinor} currency={project.funding.currency} /></dd>
                <dt>Received / reported</dt>
                <dd><Money minor={project.funding.receivedMinor} currency={project.funding.currency} /></dd>
                <dt>Spent / paid out</dt>
                <dd><Money minor={project.funding.spentMinor} currency={project.funding.currency} /></dd>
                <dt>Reserve</dt>
                <dd><Money minor={project.funding.reserveMinor} currency={project.funding.currency} /></dd>
                <dt>Planning pool</dt>
                <dd>
                  <Money minor={project.planning.poolMinor} currency={project.currency} />{' '}
                  <span className="cell-muted">· {project.planning.sourceLabel}</span>
                </dd>
              </dl>

              <div className="divider" />

              <div className="chip-row">
                <ProvenanceChip provenance={project.isSample ? 'source' : 'inferred'} simulated={project.isSample} />
                <span className="status-pill">
                  <Wallet size={10} /> treasury {project.treasuryWallet ? 'linked' : 'not set'}
                </span>
                <span className="status-pill">
                  <Building2 size={10} /> {project.organizations.length} organisations
                </span>
                <span className="status-pill">
                  <Users size={10} /> {contributorCount} contributors
                </span>
              </div>

              {received < promised ? (
                <div style={{ marginTop: 12 }}>
                  <Callout tone="warn" title="Promise ≠ cash.">
                    {formatMinor(promised.toString(), project.funding.currency)} was promised and{' '}
                    {formatMinor(received.toString(), project.funding.currency)} is reported received — a gap of{' '}
                    {formatMinor((promised - received).toString(), project.funding.currency)}. The
                    allocation below models {formatMinor(project.planning.poolMinor, project.currency)},
                    labelled as a planning pool, not a payment.
                  </Callout>
                </div>
              ) : null}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <TriangleAlert size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Dependency exposure</div>
                <div className="card-sub">
                  {metrics.totalPackages} packages · {metrics.direct.length} direct · depth {metrics.maxDepth} ·{' '}
                  {criticalPackages} critical
                </div>
              </div>
              <span style={{ flex: 1 }} />
              <Link to={`/project/${project.id}/risk`} className="btn btn--sm">
                Risk &amp; report <ArrowRight size={11} />
              </Link>
            </div>
            <div className="card-body card-body--flush">
              {project.dependencyGraph ? (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Package</th>
                        <th className="num">Dependents</th>
                        <th>Status</th>
                        <th className="num">Reach</th>
                      </tr>
                    </thead>
                    <tbody>
                      {risk.all.slice(0, 5).map((r) => (
                        <tr key={r.name}>
                          <td>
                            <span className="cell-strong">{r.name}</span>
                            {r.version ? <span className="row-sub">v{r.version}</span> : null}
                          </td>
                          <td className="num">{r.dependents}</td>
                          <td>
                            <FundingStatusPill status={r.status} />
                          </td>
                          <td className="num">{formatScore(Math.round(r.reach * 10_000))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state">
                  <Package size={22} color="var(--ink-300)" aria-hidden="true" />
                  <div className="empty-state-title">No dependency graph imported</div>
                  <p className="empty-state-body">
                    Import a package.json, package-lock.json, or the documented JSON graph to see which
                    packages the project depends on and where funding evidence is missing.
                  </p>
                  <Link to={`/project/${project.id}/data#import-deps`} className="btn btn--sm">
                    Import dependencies
                  </Link>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Proposed allocation by organisation</div>
                <div className="card-sub">Inferred · planning only, not payments</div>
              </div>
            </div>
            <div className="card-body">
              <AllocationBars project={project} />
              <div className="divider" />
              <p className="inline-note">
                {allocation.perContributor.length} contributors scored · total score{' '}
                {formatScore(allocation.totalScoreUnits)}
                {allocation.needsWalletCount > 0
                  ? ` · ${allocation.needsWalletCount} need wallet details but are still allocated`
                  : ''}
              </p>
              <Link
                to={`/project/${project.id}/contributors`}
                className="btn btn--sm"
                style={{ marginTop: 10 }}
              >
                Full ledger &amp; CSV <ArrowRight size={11} />
              </Link>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">How the allocation works</div>
                <div className="card-sub">Transparent, auditable, and human-judged</div>
              </div>
            </div>
            <div className="card-body">
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, lineHeight: 1.75, color: 'var(--ink-600)' }}>
                {ALLOCATION_FORMULA_LINES.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </section>

          {topRisk ? (
            <section className="card">
              <div className="card-head">
                <div>
                  <div className="card-title">Worth a closer look</div>
                  <div className="card-sub">Highest heuristic risk in this graph</div>
                </div>
              </div>
              <div className="card-body">
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{topRisk.name}</span>
                  <FundingStatusPill status={topRisk.status} />
                </div>
                <p className="inline-note">{topRisk.rationale}</p>
                <div className="stat-inline" style={{ marginTop: 10 }}>
                  <span>
                    dependents <b>{topRisk.dependents}</b>
                  </span>
                  <span>
                    depth <b>{topRisk.depth}</b>
                  </span>
                  <span>
                    coverage <b>{topRisk.coverage === undefined ? 'unknown' : formatPct(topRisk.coverage * 100, 0)}</b>
                  </span>
                </div>
                <Link
                  to={`/project/${project.id}/risk?package=${encodeURIComponent(topRisk.name)}`}
                  className="btn btn--sm"
                  style={{ marginTop: 12 }}
                >
                  Run counterfactual <ArrowRight size={11} />
                </Link>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function FundingStatusPill({ status }: { status: string }) {
  switch (status) {
    case 'underfunded':
      return <span className="status-pill status-pill--warn">Underfunded</span>;
    case 'funding-unknown':
      return <span className="status-pill status-pill--unknown">Funding unknown</span>;
    case 'insufficient-evidence':
      return <span className="status-pill status-pill--unknown">Insufficient evidence</span>;
    case 'adequately-funded':
      return <span className="status-pill status-pill--paid">Funded</span>;
    default:
      return <span className="status-pill">{status}</span>;
  }
}

function AllocationBars({ project }: { project: Project }) {
  const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
  const max = allocation.perOrganization.reduce((acc, o) => (o.allocationMinor > acc ? o.allocationMinor : acc), 0n);
  const hue = (index: number) => `hsl(${210 - index * 14} 24% ${34 + index * 7}%)`;

  return (
    <div className="alloc-chart">
      {allocation.perOrganization.map((org, index) => {
        const width = max > 0n ? Number((org.allocationMinor * 10_000n) / max) / 100 : 0;
        return (
          <div className="alloc-row" key={org.organizationId}>
            <span className="alloc-name">{org.organizationName}</span>
            <span className="alloc-amount">
              {formatMinorCompact(org.allocationMinor.toString(), project.currency)}
            </span>
            <div className="alloc-track">
              <div
                className="alloc-fill"
                style={{ width: `${width}%`, background: hue(index) }}
                role="img"
                aria-label={`${org.organizationName}: ${formatMinor(org.allocationMinor.toString(), project.currency)} proposed`}
              />
            </div>
            <span className="alloc-meta">
              score {formatScore(org.scoreUnits)} · {org.contributorCount} contributors ·{' '}
              {formatMinor(org.allocationMinor.toString(), project.currency)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
