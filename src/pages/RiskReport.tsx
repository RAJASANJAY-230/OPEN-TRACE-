/**
 * Risk & Report.
 *
 * Dependency funding analysis, a single-control counterfactual simulation, and
 * the evidence-linked report. Everything on this page is explicitly labelled
 * heuristic / inferred where it is a computed estimate, and "Funding unknown"
 * where evidence is missing.
 */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileJson, Printer, Sigma, TriangleAlert } from 'lucide-react';
import type { Project } from '../types';
import {
  computeDependencyMetrics,
  computeRisk,
  simulateMaintenanceRisk,
} from '../lib/dependencies';
import { formatMinor } from '../lib/money';
import { formatScore } from '../lib/allocation';
import { downloadFile, slug } from '../lib/download';
import { buildReport, reportToJson } from '../lib/report';
import { Callout, Money, ProvenanceChip, formatPct } from '../components/primitives';
import { FundingStatusPill } from './Overview';

export function RiskReportPage({ project, updateProject }: { project: Project; updateProject: (fn: (p: Project) => Project) => void }) {
  const [params] = useSearchParams();
  const metrics = useMemo(() => computeDependencyMetrics(project.dependencyGraph), [project.dependencyGraph]);
  const risk = useMemo(() => computeRisk(metrics, project.packageFunding), [metrics, project.packageFunding]);

  const initial =
    params.get('package') ??
    project.simulation?.packageName ??
    risk.critical[0]?.name ??
    risk.all[0]?.name ??
    '';
  const [selectedPackage, setSelectedPackage] = useState(initial);
  const [reduction, setReduction] = useState(project.simulation?.capacityReduction ?? 0.5);

  const target = risk.all.find((r) => r.name === selectedPackage) ?? risk.all[0];
  const simulation = target ? simulateMaintenanceRisk(risk, metrics, target.name, reduction) : undefined;
  const report = useMemo(() => buildReport(project), [project]);

  function recordSimulation() {
    if (!target) return;
    updateProject((p) => ({
      ...p,
      simulation: {
        packageName: target.name,
        capacityReduction: reduction,
        updatedAt: new Date().toISOString(),
      },
    }));
  }

  function exportJson() {
    downloadFile(
      `${slug(project.name)}-report-${new Date().toISOString().slice(0, 10)}.json`,
      reportToJson(report),
      'application/json',
    );
  }

  return (
    <div className="container page">
      <div className="page-head no-print">
        <div>
          <div className="eyebrow" style={{ marginBottom: 5 }}>
            Risk &amp; report
          </div>
          <h1 className="page-title">Critical dependencies and maintenance risk</h1>
          <p className="page-sub">
            Reach and funding coverage are computed from this project’s imported graph and documented
            funding records only. A package with no documented funding is labelled “Funding unknown” — never
            “underfunded”.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => window.print()}>
            <Printer size={12} /> Print / PDF
          </button>
          <button type="button" className="btn btn--primary" onClick={exportJson}>
            <FileJson size={12} /> Export JSON report
          </button>
        </div>
      </div>

      {!project.dependencyGraph ? (
        <Callout tone="warn" title="No dependency graph.">
          Import a package.json, package-lock.json or JSON graph on the Project Data page to run this
          analysis. Without a graph there is nothing to measure, so no risk figure is shown.
        </Callout>
      ) : (
        <>
          <div className="metrics no-print" style={{ marginBottom: 16 }}>
            <div className="metric">
              <div className="metric-top">
                <span className="metric-label">Packages</span>
              </div>
              <div className="metric-value">{metrics.totalPackages}</div>
              <div className="metric-note">
                {metrics.direct.length} direct · {metrics.transitiveCount} transitive · depth {metrics.maxDepth}
              </div>
            </div>
            <div className="metric">
              <div className="metric-top">
                <span className="metric-label">Critical</span>
              </div>
              <div className="metric-value">{risk.critical.length}</div>
              <div className="metric-note">Reach ≥ 0.45 with ≥ 3 dependents, or a direct dependency</div>
            </div>
            <div className="metric">
              <div className="metric-top">
                <span className="metric-label">Underfunded</span>
              </div>
              <div className="metric-value" style={risk.underfundedCount > 0 ? { color: 'var(--signal-700)' } : undefined}>
                {risk.underfundedCount}
              </div>
              <div className="metric-note">Documented coverage below estimated need</div>
            </div>
            <div className="metric">
              <div className="metric-top">
                <span className="metric-label">Funding unknown</span>
              </div>
              <div className="metric-value">{risk.fundingUnknownCount}</div>
              <div className="metric-note">No documented funding figure — not assessed</div>
            </div>
            <div className="metric">
              <div className="metric-top">
                <span className="metric-label">Aggregate risk</span>
                <ProvenanceChip provenance="inferred" simulated={project.isSample} compact />
              </div>
              <div className="metric-value">
                {risk.aggregateRisk === undefined ? (
                  <span style={{ fontSize: 15, color: 'var(--ink-500)' }}>Insufficient evidence</span>
                ) : (
                  formatPct(risk.aggregateRisk * 100, 0)
                )}
              </div>
              <div className="metric-note">
                {risk.hasFundingEvidence
                  ? `Mean gap over ${risk.assessedCount} of ${risk.all.length} packages — not the whole graph`
                  : 'No package has both a funding and a need figure'}
              </div>
            </div>
          </div>

          <div className="two-col--wide two-col no-print">
            <section className="card">
              <div className="card-head">
                <div>
                  <div className="card-title">Dependency funding ledger</div>
                  <div className="card-sub">Sorted by heuristic risk — click a row to simulate it</div>
                </div>
              </div>
              <div className="card-body card-body--flush">
                <div className="table-wrap" style={{ maxHeight: 520, overflowY: 'auto' }}>
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Package</th>
                        <th className="num">Deps</th>
                        <th className="num">Reach</th>
                        <th className="num">Coverage</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {risk.all.map((r) => (
                        <tr
                          key={r.name}
                          onClick={() => setSelectedPackage(r.name)}
                          style={{
                            cursor: 'pointer',
                            background: r.name === target?.name ? 'var(--brass-50)' : undefined,
                          }}
                        >
                          <td>
                            <span className="cell-strong">{r.name}</span>
                            <span className="row-sub">
                              {r.version ? `v${r.version} · ` : ''}depth {r.depth}
                            </span>
                          </td>
                          <td className="num">{r.dependents}</td>
                          <td className="num">{formatScore(Math.round(r.reach * 10_000))}</td>
                          <td className="num">
                            {r.coverage === undefined ? '—' : formatPct(r.coverage * 100, 0)}
                          </td>
                          <td>
                            <FundingStatusPill status={r.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="card-foot">
                <Sigma size={11} /> Reach = log-scaled share of downstream dependents, plus a direct-dependency
                bump. It is a triage heuristic.
              </div>
            </section>

            <div className="stack">
              {target && simulation ? (
                <section className="card">
                  <div className="card-head">
                    <TriangleAlert size={14} color="var(--ink-500)" aria-hidden="true" />
                    <div>
                      <div className="card-title">Maintenance-risk counterfactual</div>
                      <div className="card-sub">Heuristic / inferred · not a probability</div>
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="field" style={{ marginBottom: 14 }}>
                      <span className="field-label">Dependency</span>
                      <select
                        className="select"
                        value={target.name}
                        onChange={(event) => setSelectedPackage(event.target.value)}
                      >
                        {risk.all.map((r) => (
                          <option key={r.name} value={r.name}>
                            {r.name} · {r.status}
                          </option>
                        ))}
                      </select>
                    </div>

                    <span className="field-label" id="reduction-label">
                      Maintenance-capacity reduction
                    </span>
                    <div className="form-row" style={{ marginTop: 6 }}>
                      <input
                        type="range"
                        min={0}
                        max={0.9}
                        step={0.05}
                        value={reduction}
                        onChange={(event) => setReduction(Number(event.target.value))}
                        aria-labelledby="reduction-label"
                        aria-valuetext={`${Math.round(reduction * 100)} percent reduction`}
                        style={{ flex: 1, accentColor: 'var(--ink-800)' }}
                      />
                      <span className="tnum" style={{ width: 44, textAlign: 'right', fontWeight: 600 }}>
                        {Math.round(reduction * 100)}%
                      </span>
                    </div>

                    <div className="divider" />

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="metric" style={{ border: '1px solid var(--ink-200)', borderRadius: 5 }}>
                        <div className="metric-label">Risk before</div>
                        <div className="metric-value" style={{ fontSize: 20 }}>
                          {formatPct(simulation.riskBefore * 100, 1)}
                        </div>
                      </div>
                      <div className="metric" style={{ border: '1px solid var(--ink-200)', borderRadius: 5 }}>
                        <div className="metric-label">Risk after</div>
                        <div
                          className="metric-value"
                          style={{ fontSize: 20, color: simulation.delta > 0 ? 'var(--signal-700)' : 'inherit' }}
                        >
                          {formatPct(simulation.riskAfter * 100, 1)}
                        </div>
                      </div>
                    </div>

                    <dl className="kv" style={{ marginTop: 12 }}>
                      <dt>Change</dt>
                      <dd>
                        {simulation.delta >= 0 ? '+' : ''}
                        {(simulation.delta * 100).toFixed(1)} points
                      </dd>
                      <dt>Downstream</dt>
                      <dd>{simulation.dependents} packages depend on it</dd>
                      <dt>Coverage</dt>
                      <dd>{simulation.coverage === undefined ? 'Unknown — no documented funding pair' : formatPct(simulation.coverage * 100, 0)}</dd>
                      <dt>Formula</dt>
                      <dd className="mono" style={{ fontSize: 10.5 }}>
                        risk = reach × (1 − coverage × (1 − reduction))
                      </dd>
                      <dt>Faithful to</dt>
                      <dd>{target.rationale}</dd>
                    </dl>

                    {target.coverage === undefined ? (
                      <div style={{ marginTop: 10 }}>
                        <Callout tone="warn" title="Unknown coverage.">
                          Because no funding/need pair is documented, reducing capacity cannot move an
                          evidence-based estimate. The figure stays at the reach-only value rather than
                          inventing a funding gap.
                        </Callout>
                      </div>
                    ) : null}

                    <div className="kv-block">
                      <div className="kv-block-title">Assumptions</div>
                      <ul style={{ margin: 0, paddingLeft: 15, fontSize: 11, lineHeight: 1.7, color: 'var(--ink-600)' }}>
                        {simulation.assumptions.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="toolbar" style={{ marginTop: 12 }}>
                      <button type="button" className="btn btn--sm" onClick={recordSimulation}>
                        Save this setting to the project
                      </button>
                      {project.simulation?.packageName === target.name &&
                      project.simulation.capacityReduction === reduction ? (
                        <span className="inline-note">Saved</span>
                      ) : null}
                    </div>
                  </div>
                </section>
              ) : null}

              {project.packageFunding.length > 0 ? (
                <section className="card">
                  <div className="card-head">
                    <div>
                      <div className="card-title">Funding evidence by package</div>
                      <div className="card-sub">What was documented, and how</div>
                    </div>
                  </div>
                  <div className="card-body card-body--flush">
                    <table className="data">
                      <thead>
                        <tr>
                          <th>Package</th>
                          <th className="num">Funding</th>
                          <th className="num">Need</th>
                          <th>Provenance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {project.packageFunding.map((f) => (
                          <tr key={f.packageName}>
                            <td className="cell-strong">{f.packageName}</td>
                            <td className="num">
                              {f.fundingMinor ? (
                                <Money minor={f.fundingMinor} currency={f.currency} compact />
                              ) : (
                                <span className="cell-muted">unknown</span>
                              )}
                            </td>
                            <td className="num">
                              {f.maintenanceNeedMinor ? (
                                <Money minor={f.maintenanceNeedMinor} currency={f.currency} compact />
                              ) : (
                                <span className="cell-muted">—</span>
                              )}
                            </td>
                            <td>
                              <ProvenanceChip provenance={f.provenance} simulated={project.isSample} compact />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null}
            </div>
          </div>

          {/* ------------------------------------------------------- report -- */}
          <div className="report-section card" style={{ marginTop: 22 }} id="report">
            <div className="print-only" style={{ padding: '0 0 12px', borderBottom: '1px solid #ccc', marginBottom: 12 }}>
              <div style={{ fontSize: 10, letterSpacing: '0.12em', fontWeight: 700 }}>OPEN TRACE</div>
              <div style={{ fontSize: 9, color: '#555' }}>
                Evidence-linked report · generated {new Date(report.generatedAt).toLocaleString()}
                {report.isSample ? ' · DEMO / SIMULATED DATA — not live chain evidence' : ''}
              </div>
            </div>
            <div className="card-head">
              <div>
                <div className="card-title">Evidence-linked report</div>
                <div className="card-sub">
                  Generated {new Date(report.generatedAt).toLocaleString()} · print to PDF or export JSON
                </div>
              </div>
            </div>
            <div className="card-body">
              <h1 style={{ fontSize: 22, marginBottom: 2 }}>{report.projectName}</h1>
              <p className="inline-note">
                {report.repoUrl} · {report.chain ?? 'no chain configured'} ·{' '}
                {report.isSample ? 'DEMO / SIMULATED DATA' : 'user-supplied project record'}
              </p>

              <div className="form-section">
                <div className="form-section-title">1 · Funding position</div>
                <table className="data">
                  <thead>
                    <tr>
                      <th>Figure</th>
                      <th className="num">Amount</th>
                      <th>Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.fundingRows.map((row) => (
                      <tr key={row.label}>
                        <td className="cell-strong">{row.label}</td>
                        <td className="num">{row.display}</td>
                        <td className="cell-muted">
                          {row.provenance ? (
                            <ProvenanceChip provenance={row.provenance} simulated={report.isSample} compact />
                          ) : (
                            '—'
                          )}{' '}
                          {row.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="form-section">
                <div className="form-section-title">2 · Trace summary</div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, lineHeight: 1.75 }}>
                  {report.traceSummary.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>

              <div className="form-section">
                <div className="form-section-title">3 · Organisation and contributor allocation</div>
                <p className="inline-note" style={{ marginBottom: 8 }}>
                  {report.formula}
                </p>
                <table className="data">
                  <thead>
                    <tr>
                      <th>Organisation</th>
                      <th className="num">Contributors</th>
                      <th className="num">Score</th>
                      <th className="num">Proposed</th>
                      <th>Payment status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.organizationRows.map((row) => (
                      <tr key={row.organizationId}>
                        <td className="cell-strong">{row.name}</td>
                        <td className="num">{row.contributorCount}</td>
                        <td className="num">{row.score}</td>
                        <td className="num">{row.allocation}</td>
                        <td className="cell-muted">{row.paymentSummary}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3}>Total proposed</td>
                      <td className="num">{formatMinor(report.poolMinor, report.currency)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
                <p className="inline-note" style={{ marginTop: 6 }}>
                  Per-contributor rows appear in the ledger and the CSV export. Allocations are
                  Inferred / proposed and are not payments.
                </p>
              </div>

              <div className="form-section">
                <div className="form-section-title">4 · Critical dependencies and funding gaps</div>
                <table className="data">
                  <thead>
                    <tr>
                      <th>Package</th>
                      <th className="num">Dependents</th>
                      <th className="num">Coverage</th>
                      <th>Status</th>
                      <th>Rationale</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.dependencyRows.map((row) => (
                      <tr key={row.name}>
                        <td className="cell-strong">{row.name}</td>
                        <td className="num">{row.dependents}</td>
                        <td className="num">{row.coverage}</td>
                        <td>
                          <FundingStatusPill status={row.status} />
                        </td>
                        <td className="cell-muted">{row.rationale}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="form-section">
                <div className="form-section-title">5 · Counterfactual risk result</div>
                {report.simulation ? (
                  <dl className="kv" style={{ gridTemplateColumns: '170px minmax(0,1fr)' }}>
                    <dt>Dependency</dt>
                    <dd>{report.simulation.packageName}</dd>
                    <dt>Capacity reduction</dt>
                    <dd>{Math.round(report.simulation.capacityReduction * 100)}%</dd>
                    <dt>Risk before / after</dt>
                    <dd>
                      {formatPct(report.simulation.riskBefore * 100, 1)} →{' '}
                      {formatPct(report.simulation.riskAfter * 100, 1)}
                    </dd>
                    <dt>Affected packages</dt>
                    <dd>{report.simulation.dependents}</dd>
                    <dt>Assumptions</dt>
                    <dd>
                      <ul style={{ margin: 0, paddingLeft: 15 }}>
                        {report.simulation.assumptions.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </dd>
                  </dl>
                ) : (
                  <p className="inline-note">
                    No simulation has been run or saved for this project.
                  </p>
                )}
              </div>

              <div className="form-section">
                <div className="form-section-title">6 · Evidence list</div>
                <table className="data">
                  <thead>
                    <tr>
                      <th>Evidence</th>
                      <th>Provenance</th>
                      <th>Date</th>
                      <th>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.evidenceRows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <span className="cell-strong">{row.label}</span>
                          {row.note ? <span className="row-sub">{row.note}</span> : null}
                        </td>
                        <td>
                          <ProvenanceChip provenance={row.provenance} simulated={row.simulated} compact />
                        </td>
                        <td className="cell-muted">{row.date ?? '—'}</td>
                        <td className="cell-muted" style={{ maxWidth: 260, wordBreak: 'break-all' }}>
                          {row.sourceUrl ?? row.reference ?? 'none'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="form-section">
                <Callout tone="warn" title="Limitations.">
                  {report.limitations.join(' ')}
                </Callout>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

