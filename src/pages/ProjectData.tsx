/**
 * Project Data — manual entry for every record in the model.
 *
 * Design decisions worth noting:
 *  - Money fields parse to integer minor units on blur, so a half-typed value is
 *    never written to state and the user sees a field-level error instead.
 *  - Amounts in different currencies are never summed; each funding figure
 *    carries the project currency and the currency selector changes all of them
 *    together.
 *  - "Promised" and "received" are separate inputs that can never be merged.
 */
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Coins, FileJson, Package, ShieldCheck, Upload, Wallet } from 'lucide-react';
import type { CurrencyCode, DependencyGraph, Project } from '../types';
import { CURRENCIES } from '../types';
import { MoneyError, formatMinor, parseMajorToMinor } from '../lib/money';
import { optionalHttpUrl, optionalWalletAddress, sanitiseText } from '../lib/validation';
import { OrgEditor } from '../components/data/OrgEditor';
import { DependencyImporter, PackageFundingEditor } from '../components/data/DependencyImporter';
import { EvmVerifier } from '../components/data/EvmVerifier';
import { Callout, ProvenanceChip } from '../components/primitives';
import { downloadFile, slug } from '../lib/download';

type Section = 'funding' | 'orgs' | 'deps' | 'chain';

interface AmountFieldProps {
  id: string;
  label: string;
  valueMinor: string;
  currency: CurrencyCode;
  hint?: string;
  onChange: (minor: string) => void;
}

/** Amount input that commits only valid minor units and shows its own error. */
function AmountField({ id, label, valueMinor, currency, hint, onChange }: AmountFieldProps) {
  const [text, setText] = useState(() => formatMinor(valueMinor, currency, { withSymbol: false, }));
  const [error, setError] = useState<string | undefined>();

  function commit() {
    try {
      const minor = parseMajorToMinor(text, currency);
      setError(undefined);
      onChange(minor ?? '0');
      setText(formatMinor(minor ?? '0', currency, { withSymbol: false }));
    } catch (err) {
      setError(err instanceof MoneyError ? err.message : 'Invalid amount.');
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="amount-input">
        <span className="amount-input-prefix">{CURRENCIES[currency].symbol}</span>
        <input
          id={id}
          className="input tnum"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
          }}
          inputMode="decimal"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
      </div>
      {error ? (
        <span className="field-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function ProjectDataPage({
  project,
  updateProject,
}: {
  project: Project;
  updateProject: (fn: (p: Project) => Project) => void;
}) {
  const [params] = useSearchParams();
  const [section, setSection] = useState<Section>(
    params.get('section') === 'deps' ? 'deps' : 'funding',
  );
  const [pkgError, setPkgError] = useState<string | undefined>();
  const [urlErrors, setUrlErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | undefined>();

  const patch = (changes: Partial<Project>) => updateProject((p) => ({ ...p, ...changes }));

  const totalContributors = project.organizations.reduce((acc, o) => acc + o.contributors.length, 0);

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 5 }}>
            Project data
          </div>
          <h1 className="page-title">Records behind the trace</h1>
          <p className="page-sub">
            Everything here is stored locally in this browser. No data leaves the device unless you
            export it. Never enter a private key or seed phrase — none of these fields needs one.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              const payload = JSON.stringify({ version: 1, projects: [project] }, null, 2);
              downloadFile(`${slug(project.name)}-backup-${new Date().toISOString().slice(0, 10)}.json`, payload, 'application/json');
            }}
          >
            <FileJson size={12} /> Export this project
          </button>
        </div>
      </div>

      <div className="segmented" role="tablist" aria-label="Data section" style={{ marginBottom: 16 }}>
        {(
          [
            ['funding', 'Funding & wallets', Coins],
            ['orgs', 'Organisations & contributors', Building2],
            ['deps', 'Dependencies', Package],
            ['chain', 'Chain verification', ShieldCheck],
          ] as [Section, string, typeof Coins][]
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={section === key}
            aria-pressed={section === key}
            onClick={() => setSection(key)}
          >
            <Icon size={11} style={{ marginRight: 5, verticalAlign: -1 }} />
            {label}
          </button>
        ))}
      </div>

      {notice ? (
        <div className="note-box" style={{ marginBottom: 12 }} role="status">
          {notice}
        </div>
      ) : null}

      {section === 'funding' ? (
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Project identity</div>
                <div className="card-sub">Name, repository and currency</div>
              </div>
            </div>
            <div className="card-body">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="p-name">Project name</label>
                  <input
                    id="p-name"
                    className="input"
                    value={project.name}
                    onChange={(event) => patch({ name: sanitiseText(event.target.value, 120) })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="p-repo">Repository URL</label>
                  <input
                    id="p-repo"
                    className="input"
                    value={project.repoUrl}
                    onChange={(event) => patch({ repoUrl: event.target.value })}
                    onBlur={() => {
                      const err = optionalHttpUrl(project.repoUrl, 'Repository URL');
                      setUrlErrors((prev) => ({ ...prev, repo: err ?? '' }));
                    }}
                    aria-invalid={Boolean(urlErrors.repo)}
                  />
                  {urlErrors.repo ? <span className="field-error">{urlErrors.repo}</span> : null}
                </div>
                <div className="field">
                  <label htmlFor="p-chain">Chain (optional)</label>
                  <input
                    id="p-chain"
                    className="input"
                    value={project.chain ?? ''}
                    onChange={(event) => patch({ chain: event.target.value || undefined })}
                    placeholder="e.g. Ethereum mainnet"
                  />
                </div>
                <div className="field">
                  <label htmlFor="p-currency">Currency</label>
                  <select
                    id="p-currency"
                    className="select"
                    value={project.currency}
                    onChange={(event) => {
                      const currency = event.target.value as CurrencyCode;
                      setNotice(
                        'Currency changed. Existing amounts keep their numeric value and are reinterpreted in the new currency — check them before relying on totals.',
                      );
                      updateProject((p) => ({ ...p, currency, funding: { ...p.funding, currency } }));
                    }}
                  >
                    {Object.entries(CURRENCIES).map(([code, meta]) => (
                      <option key={code} value={code}>
                        {code} — {meta.label}
                      </option>
                    ))}
                  </select>
                  <span className="field-hint">Amounts in different currencies are never combined.</span>
                </div>
                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="p-desc">Description</label>
                  <textarea
                    id="p-desc"
                    className="textarea"
                    value={project.description}
                    onChange={(event) => patch({ description: sanitiseText(event.target.value, 800) })}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Funding position</div>
                <div className="card-sub">
                  Promised, received and spent are independent facts and are never derived from each other
                </div>
              </div>
              <span style={{ flex: 1 }} />
              <ProvenanceChip provenance="inferred" simulated={project.isSample} />
            </div>
            <div className="card-body">
              <div className="form-grid">
                <AmountField
                  id="f-promised"
                  label="Grant promised"
                  valueMinor={project.funding.promisedMinor}
                  currency={project.funding.currency}
                  hint="A commitment, not cash."
                  onChange={(minor) =>
                    updateProject((p) => ({ ...p, funding: { ...p.funding, promisedMinor: minor } }))
                  }
                />
                <AmountField
                  id="f-received"
                  label="Received / reported"
                  valueMinor={project.funding.receivedMinor}
                  currency={project.funding.currency}
                  hint="Only document this if it is reported received."
                  onChange={(minor) =>
                    updateProject((p) => ({ ...p, funding: { ...p.funding, receivedMinor: minor } }))
                  }
                />
                <AmountField
                  id="f-spent"
                  label="Spent / paid out"
                  valueMinor={project.funding.spentMinor}
                  currency={project.funding.currency}
                  onChange={(minor) =>
                    updateProject((p) => ({ ...p, funding: { ...p.funding, spentMinor: minor } }))
                  }
                />
                <AmountField
                  id="f-reserve"
                  label="Reserve"
                  valueMinor={project.funding.reserveMinor}
                  currency={project.funding.currency}
                  onChange={(minor) =>
                    updateProject((p) => ({ ...p, funding: { ...p.funding, reserveMinor: minor } }))
                  }
                />
              </div>

              <div className="form-section">
                <div className="form-section-title">Allocation planning pool</div>
                <div className="form-grid">
                  <AmountField
                    id="pool"
                    label="Budget to model"
                    valueMinor={project.planning.poolMinor}
                    currency={project.currency}
                    hint="The only figure the allocation uses. It is not a payment."
                    onChange={(minor) => updateProject((p) => ({ ...p, planning: { ...p.planning, poolMinor: minor } }))}
                  />
                  <div className="field">
                    <label htmlFor="pool-source">Pool source / provenance note</label>
                    <input
                      id="pool-source"
                      className="input"
                      value={project.planning.sourceLabel}
                      onChange={(event) =>
                        updateProject((p) => ({
                          ...p,
                          planning: { ...p.planning, sourceLabel: event.target.value },
                        }))
                      }
                    />
                    <span className="field-hint">
                      Say plainly where this budget would come from. “Promised grant” and “money received”
                      are different claims.
                    </span>
                  </div>
                  <div className="field">
                    <label htmlFor="pool-prov">Provenance</label>
                    <select
                      id="pool-prov"
                      className="select"
                      value={project.planning.provenance}
                      onChange={(event) =>
                        updateProject((p) => ({
                          ...p,
                          planning: { ...p.planning, provenance: event.target.value as Project['planning']['provenance'] },
                        }))
                      }
                    >
                      <option value="inferred">Inferred — planning assumption</option>
                      <option value="source">Source verified — cited document</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <Wallet size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Wallets</div>
                <div className="card-sub">Addresses only. Never a key, seed phrase or password.</div>
              </div>
            </div>
            <div className="card-body">
              {(['sourceWallet', 'treasuryWallet'] as const).map((key) => {
                const label = key === 'sourceWallet' ? 'Source wallet' : 'Treasury wallet';
                const wallet = project[key];
                return (
                  <div key={key} className="form-grid" style={{ marginBottom: 14 }}>
                    <div className="field">
                      <label htmlFor={`${key}-addr`}>{label} address</label>
                      <input
                        id={`${key}-addr`}
                        className="input input--mono"
                        value={wallet?.address ?? ''}
                        onChange={(event) =>
                          updateProject((p) => ({
                            ...p,
                            [key]: event.target.value
                              ? { ...(p[key] ?? {}), address: event.target.value, label: p[key]?.label ?? label }
                              : undefined,
                          }))
                        }
                        onBlur={() => {
                          const err = optionalWalletAddress(project[key]?.address, `${label} address`);
                          setUrlErrors((prev) => ({ ...prev, [key]: err ?? '' }));
                        }}
                        aria-invalid={Boolean(urlErrors[key])}
                        placeholder="0x…"
                      />
                      {urlErrors[key] ? <span className="field-error">{urlErrors[key]}</span> : null}
                    </div>
                    <div className="field">
                      <label htmlFor={`${key}-label`}>Label</label>
                      <input
                        id={`${key}-label`}
                        className="input"
                        value={wallet?.label ?? ''}
                        onChange={(event) =>
                          updateProject((p) => ({
                            ...p,
                            [key]: p[key] ? { ...p[key], label: event.target.value } : p[key],
                          }))
                        }
                        placeholder={label}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`${key}-doc`}>Public documentation URL</label>
                      <input
                        id={`${key}-doc`}
                        className="input"
                        value={wallet?.docUrl ?? ''}
                        onChange={(event) =>
                          updateProject((p) => ({
                            ...p,
                            [key]: p[key]
                              ? { ...p[key], docUrl: event.target.value || undefined }
                              : p[key],
                          }))
                        }
                        onBlur={() => {
                          const err = optionalHttpUrl(project[key]?.docUrl, 'Documentation URL');
                          setUrlErrors((prev) => ({ ...prev, [`${key}-doc`]: err ?? '' }));
                        }}
                        aria-invalid={Boolean(urlErrors[`${key}-doc`])}
                        placeholder="https://…"
                      />
                      {urlErrors[`${key}-doc`] ? (
                        <span className="field-error">{urlErrors[`${key}-doc`]}</span>
                      ) : (
                        <span className="field-hint">Without a public source, the link stays Inferred.</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}

      {section === 'orgs' ? (
        <section className="card">
          <div className="card-head">
            <Building2 size={14} color="var(--ink-500)" aria-hidden="true" />
            <div>
              <div className="card-title">Organisations and contributors</div>
              <div className="card-sub">
                Counts are derived from the records below — {totalContributors} contributors across{' '}
                {project.organizations.length} organisations
              </div>
            </div>
          </div>
          <div className="card-body">
            <OrgEditor project={project} onChange={(organizations) => patch({ organizations })} />
          </div>
        </section>
      ) : null}

      {section === 'deps' ? (
        <div className="stack">
          <section className="card" id="import-deps">
            <div className="card-head">
              <Upload size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Import a dependency graph</div>
                <div className="card-sub">package.json · package-lock.json · documented JSON graph</div>
              </div>
            </div>
            <div className="card-body">
              <DependencyImporter
                project={project}
                onImport={(graph: DependencyGraph) => {
                  patch({ dependencyGraph: graph });
                  setNotice(`Dependency graph imported: ${graph.packages.length} packages.`);
                }}
                onToggleReviewed={(reviewed) =>
                  updateProject((p) =>
                    p.dependencyGraph ? { ...p, dependencyGraph: { ...p.dependencyGraph, reviewed } } : p,
                  )
                }
              />
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <Package size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Package funding evidence</div>
                <div className="card-sub">
                  Leave funding blank to keep a package at “Funding unknown”
                </div>
              </div>
            </div>
            <div className="card-body">
              <PackageFundingEditor
                project={project}
                onChange={(packageFunding) => patch({ packageFunding })}
                onError={setPkgError}
              />
              {pkgError ? <p className="field-error" style={{ marginTop: 8 }}>{pkgError}</p> : null}
              <div style={{ marginTop: 14 }}>
                <Callout tone="info">
                  Coverage is documented funding ÷ estimated annual maintenance need. Without both sides the
                  package is reported as insufficient evidence, never as underfunded.
                </Callout>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {section === 'chain' ? (
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <ShieldCheck size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Verify an EVM transaction</div>
                <div className="card-sub">Read-only. Requires a configured RPC endpoint.</div>
              </div>
            </div>
            <div className="card-body">
              <EvmVerifier
                onRecord={(verification) => {
                  const evidenceId = `ev-${verification.hash.slice(0, 10)}`;
                  updateProject((p) => ({
                    ...p,
                    transactions: [
                      ...p.transactions,
                      {
                        id: `tx-${verification.hash.slice(0, 12)}`,
                        hash: verification.hash,
                        chainId: verification.chainId,
                        from: verification.from,
                        to: verification.to ?? undefined,
                        valueWei: verification.valueWei,
                        asset: verification.tokenTransfers.length > 0 ? verification.tokenTransfers[0].token : 'native',
                        blockNumber: verification.blockNumber,
                        receiptStatus: verification.status,
                        status: 'verified',
                        explorerUrl: verification.explorerUrl,
                        evidenceId,
                        note: 'Verified against the configured EVM RPC.',
                      },
                    ],
                    evidence: [
                      ...p.evidence,
                      {
                        id: evidenceId,
                        label: `On-chain transaction ${verification.hash.slice(0, 10)}…`,
                        kind: 'chain-transaction',
                        provenance: 'onchain',
                        reference: verification.hash,
                        date: verification.timestamp
                          ? new Date(verification.timestamp * 1000).toISOString().slice(0, 10)
                          : new Date().toISOString().slice(0, 10),
                        note: 'Receipt fetched from the configured RPC at verification time.',
                      },
                    ],
                  }));
                  setNotice('Verified transaction attached to the project.');
                }}
              />
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Transaction records</div>
                <div className="card-sub">
                  {project.transactions.filter((t) => t.status === 'verified' && !t.simulated).length}{' '}
                  receipt-verified · {project.transactions.length} total
                </div>
              </div>
            </div>
            <div className="card-body card-body--flush">
              {project.transactions.length === 0 ? (
                <div className="empty-state">
                  <p className="empty-state-body">
                    No transactions recorded. Transfers stay Inferred until a hash is verified against an
                    RPC.
                  </p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Hash</th>
                        <th>From → to</th>
                        <th className="num">Value</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {project.transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="mono" style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {tx.hash}
                            {tx.simulated ? <span className="row-sub">demo / simulated</span> : null}
                          </td>
                          <td className="mono cell-muted">
                            {tx.from ? `${tx.from.slice(0, 8)}…` : '—'} → {tx.to ? `${tx.to.slice(0, 8)}…` : '—'}
                          </td>
                          <td className="num">{tx.valueWei}</td>
                          <td>
                            <span
                              className={
                                tx.simulated
                                  ? 'status-pill status-pill--reported'
                                  : tx.status === 'verified'
                                    ? 'status-pill status-pill--paid'
                                    : 'status-pill'
                              }
                            >
                              {tx.simulated
                                ? 'Demo · simulated'
                                : tx.status === 'verified'
                                  ? 'Verified'
                                  : 'Reported'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              onClick={() =>
                                updateProject((p) => ({
                                  ...p,
                                  transactions: p.transactions.filter((t) => t.id !== tx.id),
                                }))
                              }
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
