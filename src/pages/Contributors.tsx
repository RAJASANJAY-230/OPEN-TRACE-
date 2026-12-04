/**
 * Contributors — the transparent allocation ledger.
 *
 * Shows the exact arithmetic for every contributor: the two weights, their
 * product, the resulting share of the pool, and the rounded allocation. It also
 * shows the largest-remainder adjustment, so a user can reproduce every paisa.
 *
 * Payment status is deliberately conservative. A row says "Paid — on-chain
 * verified" only when a payout record points at a chain transaction that was
 * receipt-verified. Everything else is Planned, Needs wallet/details, or
 * Reported paid.
 */
import { useMemo, useState } from 'react';
import { Download, Info, ListFilter } from 'lucide-react';
import type { PayoutRecord, Project } from '../types';
import {
  ACTIVITY_LABEL,
  ALLOCATION_DISCLAIMER,
  ALLOCATION_FORMULA_LINES,
  IMPACT_LABEL,
  computeAllocation,
  formatScore,
} from '../lib/allocation';
import { formatMinor } from '../lib/money';
import { toCsv } from '../lib/csv';
import { downloadFile } from '../lib/download';
import { Callout, Money, ProvenanceChip } from '../components/primitives';
import clsx from 'clsx';

type LedgerFilter = 'all' | 'needs-wallet' | 'paid' | 'reported';

export type PayoutState = 'paid-onchain' | 'reported-paid' | 'planned' | 'needs-wallet';

export function payoutStateFor(
  project: Project,
  contributorId: string,
): { state: PayoutState; records: PayoutRecord[] } {
  const records = project.payouts.filter((p) => p.contributorId === contributorId);
  const contributor = project.organizations
    .flatMap((o) => o.contributors)
    .find((c) => c.id === contributorId);
  const hasWallet = Boolean(contributor?.wallet?.trim());

  const onchain = records.find((record) => {
    if (record.status !== 'onchain') return false;
    const tx = project.transactions.find((t) => t.id === record.transactionId);
    return Boolean(tx && tx.status === 'verified' && tx.receiptStatus === 'success');
  });
  if (onchain) return { state: 'paid-onchain', records };
  if (records.length > 0) return { state: 'reported-paid', records };
  if (!hasWallet) return { state: 'needs-wallet', records };
  return { state: 'planned', records };
}

export function PayoutStatusPill({ state, simulated }: { state: PayoutState; simulated?: boolean }) {
  switch (state) {
    case 'paid-onchain':
      return (
        <span className="status-pill status-pill--paid">
          {simulated ? 'Demo · Paid — on-chain verified' : 'Paid — on-chain verified'}
        </span>
      );
    case 'reported-paid':
      return <span className="status-pill status-pill--reported">Reported paid</span>;
    case 'needs-wallet':
      return <span className="status-pill status-pill--warn">Needs wallet / details</span>;
    default:
      return <span className="status-pill">Planned</span>;
  }
}

export function ContributorsPage({ project }: { project: Project }) {
  const allocation = useMemo(
    () => computeAllocation(BigInt(project.planning.poolMinor), project.organizations),
    [project],
  );
  const [filter, setFilter] = useState<LedgerFilter>('all');
  const [busy, setBusy] = useState(false);

  const rows = allocation.perContributor.filter((row) => {
    const payout = payoutStateFor(project, row.contributor.id);
    if (filter === 'needs-wallet') return row.needsWallet;
    if (filter === 'paid') return payout.state === 'paid-onchain';
    if (filter === 'reported') return payout.state === 'reported-paid';
    return true;
  });

  function exportCsv() {
    setBusy(true);
    const header = [
      'organisation',
      'contributor',
      'activity',
      'activity_weight',
      'impact',
      'impact_multiplier',
      'score',
      'pool',
      'currency',
      'exact_share_minor',
      'allocation_minor',
      'allocation_major',
      'rounding_remainder_units',
      'wallet',
      'payment_status',
      'status_note',
    ];
    const body = allocation.perContributor.map((row) => {
      const payout = payoutStateFor(project, row.contributor.id);
      return [
        row.organizationName,
        row.contributor.name,
        ACTIVITY_LABEL[row.contributor.activity],
        (row.activityWeight / 100).toFixed(2),
        IMPACT_LABEL[row.contributor.impact],
        (row.impactMultiplier / 100).toFixed(2),
        formatScore(row.scoreUnits),
        project.planning.poolMinor,
        project.currency,
        row.flooredShareMinor.toString(),
        row.allocationMinor.toString(),
        formatMinor(row.allocationMinor.toString(), project.currency, { withSymbol: false }),
        row.remainder.toString(),
        row.contributor.wallet ?? '',
        payout.state,
        row.needsWallet ? 'No wallet on file — allocation held, not paid' : '',
      ];
    });
    const meta = [
      ['# OPEN TRACE — proposed payout plan'],
      ['# Project', project.name],
      ['# Generated', new Date().toISOString()],
      ['# Pool (minor units)', project.planning.poolMinor],
      ['# Currency', project.currency],
      ['# Formula', ALLOCATION_FORMULA_LINES.join(' | ')],
      ['# Disclaimer', ALLOCATION_DISCLAIMER],
      ['# This is a proposed plan. It is not a payment and was not executed.'],
      [],
    ];
    const csv = toCsv([...meta, header, ...body]);
    downloadFile(
      `${slug(project.name)}-proposed-allocation-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8',
    );
    window.setTimeout(() => setBusy(false), 300);
  }

  const totalPaid = allocation.perContributor
    .filter((r) => payoutStateFor(project, r.contributor.id).state === 'paid-onchain')
    .reduce((acc, r) => acc + r.allocationMinor, 0n);

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 5 }}>
            Contributors · proposed allocation
          </div>
          <h1 className="page-title">Contribution-weighted ledger</h1>
          <p className="page-sub">
            Every eligible contributor appears here, including those without a wallet. The pool is{' '}
            <Money minor={project.planning.poolMinor} currency={project.currency} /> from{' '}
            <em>{project.planning.sourceLabel}</em>.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn--primary" onClick={exportCsv} disabled={busy}>
            <Download size={12} /> {busy ? 'Preparing…' : 'Export CSV'}
          </button>
        </div>
      </div>

      <div className="metrics" style={{ marginBottom: 16 }}>
        <div className="metric">
          <div className="metric-top">
            <span className="metric-label">Planning pool</span>
            <ProvenanceChip provenance="inferred" simulated={project.isSample} compact />
          </div>
          <div className="metric-value">
            <Money minor={project.planning.poolMinor} currency={project.currency} compact />
          </div>
          <div className="metric-note">Proposed, not paid</div>
        </div>
        <div className="metric">
          <div className="metric-top">
            <span className="metric-label">Scored contributors</span>
          </div>
          <div className="metric-value">{allocation.eligibleCount}</div>
          <div className="metric-note">
            {allocation.excludedCount > 0 ? `${allocation.excludedCount} excluded · ` : ''}
            total score {formatScore(allocation.totalScoreUnits)}
          </div>
        </div>
        <div className="metric">
          <div className="metric-top">
            <span className="metric-label">Needs wallet / details</span>
          </div>
          <div className="metric-value" style={allocation.needsWalletCount > 0 ? { color: 'var(--signal-700)' } : undefined}>
            {allocation.needsWalletCount}
          </div>
          <div className="metric-note">Allocated but cannot be paid yet</div>
        </div>
        <div className="metric">
          <div className="metric-top">
            <span className="metric-label">Evidence-supported payouts</span>
          </div>
          <div className="metric-value">
            <Money minor={totalPaid.toString()} currency={project.currency} compact />
          </div>
          <div className="metric-note">
            {project.isSample ? 'Demo · on-chain verified (simulated)' : 'On-chain verified transfers only'}
          </div>
        </div>
      </div>

      <div className="two-col--wide two-col">
        <section className="card">
          <div className="card-head">
            <ListFilter size={14} color="var(--ink-500)" aria-hidden="true" />
            <div>
              <div className="card-title">Proposed payout ledger</div>
              <div className="card-sub">
                Rounding uses largest remainder, so the ledger sums exactly to the pool
              </div>
            </div>
            <span style={{ flex: 1 }} />
            <div className="segmented" role="group" aria-label="Filter ledger">
              {(
                [
                  ['all', 'All'],
                  ['needs-wallet', 'Needs wallet'],
                  ['reported', 'Reported'],
                  ['paid', 'Paid'],
                ] as [LedgerFilter, string][]
              ).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="card-body card-body--flush">
            <div className="table-wrap" style={{ maxHeight: 620, overflowY: 'auto' }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Contributor</th>
                    <th>Activity × impact</th>
                    <th className="num">Score</th>
                    <th className="num">Proposed</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const payout = payoutStateFor(project, row.contributor.id);
                    return (
                      <tr key={row.contributor.id}>
                        <td>
                          <span className="cell-strong">{row.contributor.name}</span>
                          <span className="row-sub">{row.organizationName}</span>
                        </td>
                        <td className="cell-muted">
                          {ACTIVITY_LABEL[row.contributor.activity]} × {IMPACT_LABEL[row.contributor.impact]}
                          <span className="row-sub">
                            {(row.activityWeight / 100).toFixed(2)} × {(row.impactMultiplier / 100).toFixed(2)}
                          </span>
                        </td>
                        <td className="num">{formatScore(row.scoreUnits)}</td>
                        <td className="num">
                          <Money minor={row.allocationMinor.toString()} currency={project.currency} />
                          {row.remainder > 0n ? (
                            <span className="row-sub">+rounding unit</span>
                          ) : null}
                        </td>
                        <td>
                          <PayoutStatusPill state={payout.state} simulated={project.isSample} />
                          {payout.records.length > 0 ? (
                            <span className="row-sub">
                              {payout.records
                                .map((r) => formatMinor(r.amountMinor, r.currency))
                                .join(' · ')}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: '28px 12px', color: 'var(--ink-500)' }}>
                        No contributors match this filter.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>
                      Sum of {allocation.perContributor.length} allocations
                    </td>
                    <td className="num">
                      <Money minor={allocation.checkSumMinor.toString()} currency={project.currency} />
                    </td>
                    <td>
                      {allocation.unallocatedMinor === 0n ? (
                        <span className="status-pill status-pill--paid">Balanced</span>
                      ) : (
                        <span className="status-pill status-pill--warn">
                          {formatMinor(allocation.unallocatedMinor.toString(), project.currency)} unallocated
                        </span>
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          <div className="card-foot">
            <Info size={11} aria-hidden="true" />
            Allocations are Inferred / proposed. This ledger is exported as a plan — it does not execute payments.
          </div>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Organisation totals</div>
                <div className="card-sub">Σ of their contributors’ proposed allocations</div>
              </div>
            </div>
            <div className="card-body card-body--flush">
              <table className="data">
                <thead>
                  <tr>
                    <th>Organisation</th>
                    <th className="num">Contribs</th>
                    <th className="num">Score</th>
                    <th className="num">Proposed</th>
                  </tr>
                </thead>
                <tbody>
                  {[...allocation.perOrganization]
                    .sort((a, b) => (b.allocationMinor > a.allocationMinor ? 1 : -1))
                    .map((org) => (
                      <tr key={org.organizationId}>
                        <td className="cell-strong">{org.organizationName}</td>
                        <td className="num">{org.contributorCount}</td>
                        <td className="num">{formatScore(org.scoreUnits)}</td>
                        <td className="num">
                          <Money minor={org.allocationMinor.toString()} currency={project.currency} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">The formula, in full</div>
                <div className="card-sub">Reproduce every figure by hand</div>
              </div>
            </div>
            <div className="card-body">
              <ol style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, lineHeight: 1.8, color: 'var(--ink-600)' }}>
                {ALLOCATION_FORMULA_LINES.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
              <div style={{ marginTop: 12 }}>
                <Callout tone="warn" title="What this is not.">
                  {ALLOCATION_DISCLAIMER} A blockchain transaction can prove a transfer; it cannot prove
                  a person’s work quality.
                </Callout>
              </div>
              <div className="divider" />
              <div className="kv-block-title">Worked example — highest-scoring row</div>
              {allocation.perContributor[0] ? (
                <WorkedExample project={project} row={allocation.perContributor[0]} allocation={allocation} />
              ) : (
                <p className="inline-note">No contributors yet.</p>
              )}
            </div>
          </section>

          {project.payouts.length > 0 ? (
            <section className="card">
              <div className="card-head">
                <div>
                  <div className="card-title">Recorded payments</div>
                  <div className="card-sub">Only these rows can carry a paid status</div>
                </div>
              </div>
              <div className="card-body card-body--flush">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Contributor</th>
                      <th className="num">Amount</th>
                      <th>Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.payouts.map((payout) => {
                      const contributor = project.organizations
                        .flatMap((o) => o.contributors)
                        .find((c) => c.id === payout.contributorId);
                      const tx = project.transactions.find((t) => t.id === payout.transactionId);
                      const proven = payout.status === 'onchain' && tx?.status === 'verified';
                      return (
                        <tr key={payout.id}>
                          <td>
                            <span className="cell-strong">{contributor?.name ?? 'Unknown contributor'}</span>
                            <span className="row-sub">{payout.note}</span>
                          </td>
                          <td className="num">
                            <Money minor={payout.amountMinor} currency={payout.currency} />
                          </td>
                          <td>
                            <span
                              className={clsx(
                                'status-pill',
                                proven ? 'status-pill--paid' : 'status-pill--reported',
                              )}
                            >
                              {proven ? (payout.simulated ? 'Demo · verified' : 'Verified') : 'Reported'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function WorkedExample({
  project,
  row,
  allocation,
}: {
  project: Project;
  row: ReturnType<typeof computeAllocation>['perContributor'][number];
  allocation: ReturnType<typeof computeAllocation>;
}) {
  const numerator = BigInt(project.planning.poolMinor) * BigInt(row.scoreUnits);
  const denominator = BigInt(allocation.totalScoreUnits || 1);
  return (
    <div className="note-box" style={{ lineHeight: 1.7 }}>
      <div>
        <strong>{row.contributor.name}</strong> — {row.organizationName}
      </div>
      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-600)', marginTop: 4 }}>
        score = {formatScore(row.activityWeight)} × {formatScore(row.impactMultiplier)} ={' '}
        {formatScore(row.scoreUnits)}
      </div>
      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-600)' }}>
        exact = ({project.planning.poolMinor} × {row.scoreUnits}) ÷ {allocation.totalScoreUnits} ={' '}
        {(Number(numerator) / Number(denominator)).toFixed(2)} minor units
      </div>
      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-600)' }}>
        floored = {row.flooredShareMinor.toString()} · remainder = {row.remainder.toString()}
      </div>
      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-900)', fontWeight: 600 }}>
        allocated = {row.allocationMinor.toString()} minor units ={' '}
        {formatMinor(row.allocationMinor.toString(), project.currency)}
      </div>
    </div>
  );
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

