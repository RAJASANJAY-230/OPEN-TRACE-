/**
 * Small presentational primitives shared across pages.
 *
 * The provenance chip is the most important of these: it renders a text label
 * plus a shape mark, so the level of proof is never conveyed by colour alone
 * (WCAG 1.4.1). In demo mode the label is prefixed with "Demo ·" and carries a
 * DEMO tag, so a simulated label can never be read as live evidence.
 */
import type { ReactNode } from 'react';
import { AlertTriangle, ExternalLink, Info } from 'lucide-react';
import clsx from 'clsx';
import type { CurrencyCode, Evidence, Provenance } from '../types';
import { PROVENANCE_LABEL, provenanceLabel } from '../lib/provenance';
import { formatMinor, formatMinorCompact } from '../lib/money';

export function ProvenanceChip({
  provenance,
  simulated = false,
  compact = false,
}: {
  provenance: Provenance;
  simulated?: boolean;
  compact?: boolean;
}) {
  const label = simulated ? provenanceLabel(provenance, true) : PROVENANCE_LABEL[provenance];
  return (
    <span
      className={clsx('prov', `prov--${provenance}`, simulated && 'prov--demo')}
      title={PROVENANCE_LABEL[provenance]}
    >
      <span className="prov-mark" aria-hidden="true" />
      <span className="prov-text">{compact ? shortLabel(provenance) : label}</span>
    </span>
  );
}

function shortLabel(p: Provenance): string {
  return p === 'onchain' ? 'On-chain' : p === 'source' ? 'Source' : 'Inferred';
}

export function Metric({
  label,
  value,
  note,
  tone,
  progress,
  title,
  badge,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: 'default' | 'muted' | 'accent' | 'warn';
  progress?: number;
  title?: string;
  badge?: ReactNode;
}) {
  return (
    <div className="metric" title={title}>
      <div className="metric-top">
        <span className="metric-label">{label}</span>
        {badge}
      </div>
      <div
        className={clsx(
          'metric-value',
          tone === 'muted' && 'metric-value--muted',
          tone === 'warn' && 'metric-value--warn',
        )}
        style={tone === 'accent' ? { color: 'var(--brass-600)' } : undefined}
      >
        {value}
      </div>
      {note ? <div className="metric-note">{note}</div> : null}
      {progress !== undefined ? (
        <div className="metric-bar">
          <div
            className="metric-bar-fill"
            style={{ width: `${Math.max(0, Math.min(100, progress * 100))}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function Money({
  minor,
  currency,
  className,
  compact = false,
}: {
  minor: string | undefined | null;
  currency: CurrencyCode;
  className?: string;
  compact?: boolean;
}) {
  const text = compact ? formatMinorCompact(minor ?? undefined, currency) : formatMinor(minor, currency);
  return (
    <span className={clsx('tnum', className)} title={minor ? formatMinor(minor, currency) : 'No documented amount'}>
      {text}
    </span>
  );
}

export function EvidenceList({
  evidence,
  emptyLabel = 'No evidence attached.',
}: {
  evidence: Evidence[];
  emptyLabel?: string;
}) {
  if (evidence.length === 0) {
    return <p className="inline-note">{emptyLabel}</p>;
  }
  return (
    <div>
      {evidence.map((item) => (
        <div className="evidence-link" key={item.id}>
          <div style={{ flex: 1 }}>
            <div className="evidence-link-label">
              {item.label}
              {item.sourceUrl ? (
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="evidence-link"
                  style={{ display: 'inline-flex', marginLeft: 5, padding: 0, border: 0, verticalAlign: 'baseline' }}
                  aria-label={`Open source for ${item.label}`}
                >
                  <ExternalLink size={11} />
                </a>
              ) : null}
            </div>
            <div className="evidence-link-meta">
              {item.kind} · {item.date ?? 'undated'}
              {item.reference ? ` · ${item.reference}` : ''}
            </div>
            {item.note ? <div className="evidence-link-meta">{item.note}</div> : null}
          </div>
          <ProvenanceChip provenance={item.provenance} simulated={item.simulated} compact />
        </div>
      ))}
    </div>
  );
}

export function Callout({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warn' | 'danger';
  title?: string;
  children: ReactNode;
}) {
  const Icon = tone === 'warn' ? AlertTriangle : tone === 'danger' ? AlertTriangle : Info;
  return (
    <div
      className={clsx(
        'note-box',
        tone === 'warn' && 'note-box--warn',
        tone === 'danger' && 'note-box--danger',
      )}
    >
      <div style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
        <Icon size={13} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
        <div>
          {title ? <strong style={{ fontWeight: 620 }}>{title} </strong> : null}
          {children}
        </div>
      </div>
    </div>
  );
}


export function formatPct(value: number | undefined, digits = 1): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}
