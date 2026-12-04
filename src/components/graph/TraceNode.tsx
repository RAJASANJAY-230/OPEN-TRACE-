/**
 * Custom React Flow node.
 *
 * The node type is chosen from `data.kind`, and everything the user needs to
 * judge an entity without opening the inspector is visible here: the role, the
 * name, the money figure, the contributor count, and — for packages — the
 * funding status as a text badge (never colour alone).
 */
import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import clsx from 'clsx';
import type { CurrencyCode } from '../../types';
import { Building2, Coins, Package, TriangleAlert, UserRound, Wallet } from 'lucide-react';
import type { TraceNode } from '../../lib/graph';
import { formatMinor } from '../../lib/money';

function truncateAddress(address: string): string {
  if (address.length <= 18) return address;
  return `${address.slice(0, 8)}…${address.slice(-6)}`;
}

function riskBadge(status: string | undefined) {
  switch (status) {
    case 'underfunded':
      return { label: 'Underfunded', cls: 'status-pill--warn' };
    case 'funding-unknown':
      return { label: 'Funding unknown', cls: 'status-pill--unknown' };
    case 'insufficient-evidence':
      return { label: 'Insufficient evidence', cls: 'status-pill--unknown' };
    case 'adequately-funded':
      return { label: 'Funded', cls: 'status-pill--paid' };
    default:
      return undefined;
  }
}

export const TraceNodeView = memo(function TraceNodeView({ data, selected }: NodeProps<TraceNode>) {
  const d = data;
  const kind = d.kind;

  return (
    <div
      className={clsx('tnode', `tnode--${kind}`)}
      data-selected={selected ? 'true' : 'false'}
      data-risk={kind === 'package' ? (d.risk as string | undefined) : undefined}
    >
      <Handle type="target" position={Position.Left} style={{ opacity: 0, width: 1, height: 1 }} />

      {kind === 'wallet' ? (
        <>
          <div className="tnode-kind">
            <span>{d.role === 'source' ? 'Grant source' : 'Project treasury'}</span>
            <Wallet size={10} />
          </div>
          <div className="tnode-title">{d.label as string}</div>
          <div className="tnode-sub mono">{truncateAddress(d.address as string)}</div>
          <div className="tnode-figs">
            <span>{d.simulated ? 'Demo wallet' : 'Wallet'}</span>
            <span className="tnode-badge">{d.role === 'source' ? 'SOURCE' : 'TREASURY'}</span>
          </div>
        </>
      ) : null}

      {kind === 'organization' ? (
        <>
          <div className="tnode-kind">
            <span>Organisation</span>
            <Building2 size={10} />
          </div>
          <div className="tnode-title">{d.name as string}</div>
          <div className="tnode-sub">
            <strong className="tnode-count">{(d.contributorCount as number) ?? 0} developers</strong>
            {d.sharePct !== undefined ? ` · ${d.sharePct.toFixed(1)}% of score` : ''}
          </div>
          <div className="tnode-figs">
            <span>proposed</span>
            <span className="tnode-amount">
              {d.allocationLabel ? formatMinor(d.allocationLabel as string, (d.currency as CurrencyCode) ?? 'INR') : '—'}
            </span>
          </div>
        </>
      ) : null}

      {kind === 'contributor' ? (
        <>
          <div className="tnode-kind">
            <span>{String(d.activity)}</span>
            <UserRound size={10} />
          </div>
          <div className="tnode-title">{d.name as string}</div>
          <div className="tnode-sub">
            {String(d.impact)} impact
            {!d.hasWallet ? ' · needs wallet' : ''}
          </div>
          <div className="tnode-figs">
            <span>proposed</span>
            <span className="tnode-amount">
              {d.allocationLabel ? formatMinor(d.allocationLabel as string, (d.currency as CurrencyCode) ?? 'INR') : '—'}
            </span>
          </div>
        </>
      ) : null}

      {kind === 'project' ? (
        <>
          <div className="tnode-kind">
            <span>Project</span>
            <Coins size={10} />
          </div>
          <div className="tnode-title">{d.name as string}</div>
          <div className="tnode-sub">{d.subtitle as string}</div>
          <div className="tnode-figs">
            <span>trace root</span>
            <span className="tnode-badge">{d.badge ? String(d.badge) : 'PROJECT'}</span>
          </div>
        </>
      ) : null}

      {kind === 'package' && String(d.badge) === 'COLLAPSED' ? (
        <>
          <div className="tnode-kind">
            <span>Hidden contributors</span>
            <UserRound size={10} />
          </div>
          <div className="tnode-title">{d.name as string}</div>
          <div className="tnode-sub">{d.subtitle as string}</div>
          <div className="tnode-figs">
            <span>click to expand</span>
            <span className="tnode-badge">EXPAND</span>
          </div>
        </>
      ) : null}

      {kind === 'package' && String(d.badge) !== 'COLLAPSED' ? (
        <>
          <div className="tnode-kind">
            <span>{d.badge ? String(d.badge) : 'Package'}</span>
            <Package size={10} />
          </div>
          <div className="tnode-title">{d.name as string}</div>
          <div className="tnode-sub">
            {d.pkgVersion ? `v${String(d.pkgVersion)} · ` : ''}
            {d.dependents !== undefined ? `${d.dependents} dependent${d.dependents === 1 ? '' : 's'}` : (d.subtitle ?? '')}
            {d.depth !== undefined ? ` · depth ${d.depth}` : ''}
          </div>
          {(() => {
            const badge = riskBadge(d.risk as string | undefined);
            if (!badge) return d.subtitle && d.dependents !== undefined ? <div className="tnode-sub">{d.subtitle}</div> : null;
            return (
              <div className="tnode-figs">
                <span className={clsx('status-pill', badge.cls)}>
                  {d.risk === 'underfunded' ? <TriangleAlert size={9} /> : null}
                  {badge.label}
                </span>
                <span className="tnode-badge">{d.pkgVersion ? 'PKG' : 'PACKAGE'}</span>
              </div>
            );
          })()}
        </>
      ) : null}

      <Handle type="source" position={Position.Right} style={{ opacity: 0, width: 1, height: 1 }} />
    </div>
  );
});
