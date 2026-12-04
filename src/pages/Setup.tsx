/**
 * Guided project setup — the primary way into OPEN TRACE.
 *
 * This page exists because the product's real job is to answer one question:
 * "given this much money, and these organisations and developers, who gets
 * what, and why?" So rather than opening on sample data, the app asks for the
 * inputs in the order a person actually has them:
 *
 *   1. the pool and its currency,
 *   2. how many organisations took part,
 *   3. how many developers each organisation contributed,
 *   4. how each developer actually performed.
 *
 * Step 3 asks for a *count* only as a convenience; the count immediately
 * materialises real contributor rows, and every number shown downstream is
 * derived from those rows, never from the typed count. That keeps the "no
 * phantom rows" rule enforced in code rather than by discipline.
 *
 * Nothing here is a payment. The output is a proposed distribution.
 */
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Coins,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import type { ActivityLevel, Contributor, CurrencyCode, ImpactLevel, Organization, Project } from '../types';
import { CURRENCIES } from '../types';
import { makeId } from '../lib/id';
import { formatMinor, parseMajorToMinor } from '../lib/money';
import { computeAllocation } from '../lib/allocation';
import { ACTIVITY_LABEL, ACTIVITY_WEIGHT, IMPACT_LABEL, IMPACT_MULTIPLIER } from '../lib/allocation';
import { Callout } from '../components/primitives';

type Step = 0 | 1 | 2 | 3;

interface DraftOrg {
  key: string;
  name: string;
  contributors: DraftContributor[];
  /** Collapsed by default so a 40-person org does not swamp the page. */
  open: boolean;
}

interface DraftContributor {
  key: string;
  name: string;
  activity: ActivityLevel;
  impact: ImpactLevel;
  wallet: string;
}

const STEPS: { title: string; hint: string }[] = [
  { title: 'The pool', hint: 'How much is being distributed, and in what currency' },
  { title: 'Organisations', hint: 'Who contributed developers to the project' },
  { title: 'Developers', hint: 'How many people each organisation brought' },
  { title: 'Contribution', hint: 'How each developer actually performed' },
];

function newContributor(index: number): DraftContributor {
  return {
    key: makeId('draft-c'),
    name: `Developer ${index}`,
    activity: 'moderate',
    impact: 'standard',
    wallet: '',
  };
}

function newOrg(index: number, size: number): DraftOrg {
  return {
    key: makeId('draft-org'),
    name: `Organisation ${String.fromCharCode(64 + index)}`,
    contributors: Array.from({ length: size }, (_, i) => newContributor(i + 1)),
    open: true,
  };
}

export function SetupPage({
  onAdd,
  hasSamples,
  onLoadSamples,
  onRemoveSamples,
}: {
  onAdd: (project: Project) => void;
  hasSamples: boolean;
  onLoadSamples: () => void;
  onRemoveSamples: () => void;
}) {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(0);

  const [projectName, setProjectName] = useState('');
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [pool, setPool] = useState('');
  const [poolError, setPoolError] = useState<string | undefined>();

  const [orgCount, setOrgCount] = useState('5');
  const [organizations, setOrganizations] = useState<DraftOrg[]>([]);
  const [nameError, setNameError] = useState<string | undefined>();

  const topRef = useRef<HTMLDivElement>(null);

  const poolMinor = useMemo(() => {
    if (!pool.trim()) return 0n;
    try {
      return BigInt(parseMajorToMinor(pool, currency) ?? '0');
    } catch {
      return 0n;
    }
  }, [pool, currency]);

  const allContributors = organizations.flatMap((o) => o.contributors);
  const scored = allContributors.filter((c) => c.name.trim());

  // Live preview of the split, using the same engine the finished project will
  // use. This is what makes the tool feel like a calculator rather than a form.
  const preview = useMemo(() => {
    if (poolMinor <= 0n || organizations.length === 0) return undefined;
    const asObjects: Organization[] = organizations.map((o) => ({
      id: o.key,
      name: o.name || 'Untitled organisation',
      contributors: o.contributors
        .filter((c) => c.name.trim())
        .map<Contributor>((c) => ({
          id: c.key,
          name: c.name.trim(),
          activity: c.activity,
          impact: c.impact,
          wallet: c.wallet.trim() || undefined,
        })),
    }));
    return computeAllocation(poolMinor, asObjects);
  }, [poolMinor, organizations]);

  function go(next: Step) {
    setStep(next);
    // Not every environment implements scrollIntoView (jsdom, older embedded
    // webviews), and failing to scroll is never worth breaking the step change.
    topRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  /** Materialise the typed organisation count into real editable rows. */
  function applyOrgCount() {
    const parsed = Number(orgCount);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 60) {
      setNameError('Enter a whole number between 1 and 60.');
      return;
    }
    setNameError(undefined);
    setOrganizations((prev) => {
      if (parsed === prev.length) return prev;
      if (parsed < prev.length) return prev.slice(0, parsed);
      const added = Array.from({ length: parsed - prev.length }, (_, i) =>
        newOrg(prev.length + i + 1, 3),
      );
      return [...prev, ...added];
    });
    go(2);
  }

  function setOrgName(key: string, name: string) {
    setOrganizations((prev) => prev.map((o) => (o.key === key ? { ...o, name } : o)));
  }

  function setTeamSize(key: string, size: number) {
    setOrganizations((prev) =>
      prev.map((o) => {
        if (o.key !== key) return o;
        const next = Math.max(0, Math.min(500, size));
        const current = o.contributors;
        if (next === current.length) return o;
        if (next < current.length) return { ...o, contributors: current.slice(0, next) };
        return {
          ...o,
          contributors: [
            ...current,
            ...Array.from({ length: next - current.length }, (_, i) =>
              newContributor(current.length + i + 1),
            ),
          ],
        };
      }),
    );
  }

  function patchContributor(orgKey: string, cKey: string, patch: Partial<DraftContributor>) {
    setOrganizations((prev) =>
      prev.map((o) =>
        o.key === orgKey
          ? {
              ...o,
              contributors: o.contributors.map((c) => (c.key === cKey ? { ...c, ...patch } : c)),
            }
          : o,
      ),
    );
  }

  function removeContributor(orgKey: string, cKey: string) {
    setOrganizations((prev) =>
      prev.map((o) =>
        o.key === orgKey ? { ...o, contributors: o.contributors.filter((c) => c.key !== cKey) } : o,
      ),
    );
  }

  function addContributor(orgKey: string) {
    setOrganizations((prev) =>
      prev.map((o) =>
        o.key === orgKey
          ? { ...o, contributors: [...o.contributors, newContributor(o.contributors.length + 1)] }
          : o,
      ),
    );
  }

  function finish() {
    const errors: string[] = [];
    if (!projectName.trim()) errors.push('the project name');
    if (organizations.length === 0) errors.push('at least one organisation');
    if (scored.length === 0) errors.push('at least one named developer');
    if (poolMinor <= 0n) errors.push('a pool greater than zero');
    if (errors.length > 0) {
      setPoolError(`Before saving, add ${errors.join(', ')}.`);
      go(0);
      return;
    }

    const now = new Date().toISOString();
    const project: Project = {
      id: makeId('project'),
      name: projectName.trim(),
      description: description.trim(),
      repoUrl: '',
      isSample: false,
      currency,
      funding: {
        promisedMinor: poolMinor.toString(),
        receivedMinor: poolMinor.toString(),
        spentMinor: '0',
        reserveMinor: '0',
        currency,
      },
      planning: {
        poolMinor: poolMinor.toString(),
        sourceLabel: 'Distribution pool entered in setup',
        provenance: 'inferred',
        note: 'Entered by hand. This is the amount being modelled for distribution, not a confirmed on-chain balance.',
      },
      organizations: organizations.map<Organization>((o) => ({
        id: makeId('org'),
        name: o.name.trim() || 'Untitled organisation',
        contributors: o.contributors
          .filter((c) => c.name.trim())
          .map<Contributor>((c) => ({
            id: makeId('c'),
            name: c.name.trim(),
            activity: c.activity,
            impact: c.impact,
            wallet: c.wallet.trim() || undefined,
          })),
      })),
      packageFunding: [],
      transactions: [],
      payouts: [],
      evidence: [],
      createdAt: now,
      updatedAt: now,
    };
    onAdd(project);
    navigate(`/project/${project.id}`);
  }

  const totalDevs = allContributors.length;

  return (
    <div className="container page page-narrow" ref={topRef}>
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 5 }}>
            Set up a distribution
          </div>
          <h1 className="page-title">Who contributed, and how much?</h1>
          <p className="page-sub">
            Enter the pool, the organisations that contributed developers, and how each developer
            performed. OPEN TRACE works out each person&rsquo;s share from those judgements.
          </p>
        </div>
      </div>

      <div className="notice-row">
        {hasSamples ? (
          <Callout tone="info" title="Example projects are loaded.">
            They are fictional and labelled as such. Your own data is never mixed into them.{' '}
            <button type="button" className="link-btn" onClick={onRemoveSamples}>
              Remove the example projects
            </button>
          </Callout>
        ) : (
          <Callout tone="info" title="Starting from scratch.">
            Nothing is pre-filled and no sample numbers are loaded. If you would like to see a worked
            example first,{' '}
            <button type="button" className="link-btn" onClick={onLoadSamples}>
              load three fictional example projects
            </button>
            . They can be removed at any time.
          </Callout>
        )}
      </div>

      {/* ---------------------------------------------------------- steps */}
      <ol className="steps" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            className="step"
            data-state={i === step ? 'current' : i < step ? 'done' : 'todo'}
            aria-current={i === step ? 'step' : undefined}
          >
            <button type="button" className="step-btn" onClick={() => go(i as Step)}>
              <span className="step-index">{i < step ? <Check size={11} /> : i + 1}</span>
              <span className="step-text">
                <span className="step-title">{s.title}</span>
                <span className="step-hint">{s.hint}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {/* ------------------------------------------------------- step 0 */}
      {step === 0 ? (
        <section className="card">
          <div className="card-head">
            <Coins size={14} color="var(--ink-500)" aria-hidden="true" />
            <div>
              <div className="card-title">The money being distributed</div>
              <div className="card-sub">
                The total roughly available for this round. You can change it later.
              </div>
            </div>
          </div>
          <div className="card-body">
            <div className="form-grid">
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="setup-name">Project name</label>
                <input
                  id="setup-name"
                  className="input"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Helios Consensus"
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="setup-currency">Currency</label>
                <select
                  id="setup-currency"
                  className="select"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                >
                  {Object.entries(CURRENCIES).map(([code, meta]) => (
                    <option key={code} value={code}>
                      {code} — {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="setup-pool">Pool to distribute</label>
                <input
                  id="setup-pool"
                  className="input mono"
                  value={pool}
                  onChange={(e) => {
                    setPool(e.target.value);
                    setPoolError(undefined);
                  }}
                  placeholder="10000000"
                  inputMode="decimal"
                  aria-invalid={Boolean(poolError)}
                />
                <span className="field-hint">
                  {poolMinor > 0n
                    ? `= ${formatMinor(poolMinor.toString(), currency)} in minor units (${poolMinor.toString()} paise/cents)`
                    : 'Whole numbers or decimals. Stored as integer minor units.'}
                </span>
                {poolError ? <span className="field-error">{poolError}</span> : null}
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="setup-desc">What does this project do? (optional)</label>
                <textarea
                  id="setup-desc"
                  className="input"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="One or two lines. Shown at the top of the overview and in the report."
                />
              </div>
            </div>
            <div className="actions-row">
              <button type="button" className="btn btn--primary" onClick={() => go(1)}>
                Next: organisations <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------- step 1 */}
      {step === 1 ? (
        <section className="card">
          <div className="card-head">
            <Building2 size={14} color="var(--ink-500)" aria-hidden="true" />
            <div>
              <div className="card-title">How many organisations took part?</div>
              <div className="card-sub">
                Companies, foundations or teams that sent developers to build this project.
              </div>
            </div>
          </div>
          <div className="card-body">
            <div className="count-row">
              <button
                type="button"
                className="count-btn"
                onClick={() => setOrgCount(String(Math.max(1, Number(orgCount) - 1)))}
                aria-label="One fewer organisation"
              >
                <Minus size={14} />
              </button>
              <input
                id="setup-org-count"
                className="input mono count-input"
                value={orgCount}
                onChange={(e) => {
                  setOrgCount(e.target.value);
                  setNameError(undefined);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applyOrgCount();
                }}
                inputMode="numeric"
                aria-label="Number of organisations"
                aria-invalid={Boolean(nameError)}
              />
              <button
                type="button"
                className="count-btn"
                onClick={() => setOrgCount(String(Math.min(60, Number(orgCount) + 1)))}
                aria-label="One more organisation"
              >
                <Plus size={14} />
              </button>
              <span className="count-note">
                each starts with 3 developers, editable next
              </span>
            </div>
            {nameError ? <span className="field-error">{nameError}</span> : null}
            <div className="actions-row">
              <button type="button" className="btn" onClick={() => go(0)}>
                <ArrowLeft size={12} /> Back
              </button>
              <button type="button" className="btn btn--primary" onClick={applyOrgCount}>
                Next: developers <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------- step 2 */}
      {step === 2 ? (
        <section className="card">
          <div className="card-head">
            <UserRound size={14} color="var(--ink-500)" aria-hidden="true" />
            <div>
              <div className="card-title">Developers per organisation</div>
              <div className="card-sub">
                {organizations.length} organisations · {totalDevs} developers in total
              </div>
            </div>
          </div>
          <div className="card-body">
            <div className="team-grid">
              {organizations.map((org) => (
                <div key={org.key} className="team-card">
                  <input
                    className="input"
                    value={org.name}
                    onChange={(e) => setOrgName(org.key, e.target.value)}
                    aria-label={`Name of organisation ${organizations.indexOf(org) + 1}`}
                  />
                  <div className="team-stepper">
                    <button
                      type="button"
                      className="count-btn count-btn--sm"
                      onClick={() => setTeamSize(org.key, org.contributors.length - 1)}
                      aria-label={`One fewer developer at ${org.name}`}
                    >
                      <Minus size={12} />
                    </button>
                    <span className="team-count mono">{org.contributors.length}</span>
                    <button
                      type="button"
                      className="count-btn count-btn--sm"
                      onClick={() => setTeamSize(org.key, org.contributors.length + 1)}
                      aria-label={`One more developer at ${org.name}`}
                    >
                      <Plus size={12} />
                    </button>
                    <span className="team-count-label">developers</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="actions-row">
              <button type="button" className="btn" onClick={() => go(1)}>
                <ArrowLeft size={12} /> Back
              </button>
              <button type="button" className="btn btn--primary" onClick={() => go(3)}>
                Next: contribution <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------- step 3 */}
      {step === 3 ? (
        <>
          <section className="card">
            <div className="card-head">
              <Sparkles size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">How did each developer perform?</div>
                <div className="card-sub">
                  Two judgements per person. They multiply into a score, and the score divides the
                  pool.
                </div>
              </div>
            </div>
            <div className="card-body">
              <div className="legend-inline">
                <span className="legend-inline-item">
                  <strong>Activity</strong>
                  {(['active', 'moderate', 'limited'] as ActivityLevel[]).map((a) => (
                    <span key={a} className="legend-chip">
                      {ACTIVITY_LABEL[a]} ×{(ACTIVITY_WEIGHT[a] / 100).toFixed(2)}
                    </span>
                  ))}
                </span>
                <span className="legend-inline-item">
                  <strong>Impact</strong>
                  {(['high', 'standard', 'low'] as ImpactLevel[]).map((i) => (
                    <span key={i} className="legend-chip">
                      {IMPACT_LABEL[i]} ×{(IMPACT_MULTIPLIER[i] / 100).toFixed(2)}
                    </span>
                  ))}
                </span>
              </div>

              {organizations.map((org) => {
                const orgScore = (preview?.perOrganization.find((o) => o.organizationId === org.key)
                  ?.scoreUnits ?? 0) / 10_000;
                return (
                  <div key={org.key} className="org-people">
                    <button
                      type="button"
                      className="org-people-head"
                      onClick={() =>
                        setOrganizations((prev) =>
                          prev.map((o) => (o.key === org.key ? { ...o, open: !o.open } : o)),
                        )
                      }
                      aria-expanded={org.open}
                    >
                      <Building2 size={12} aria-hidden="true" />
                      <strong>{org.name || 'Untitled organisation'}</strong>
                      <span className="org-people-meta">
                        {org.contributors.length} developers · score {orgScore.toFixed(3)}
                      </span>
                      <span className="org-people-toggle">{org.open ? 'Hide' : 'Show'}</span>
                    </button>

                    {org.open ? (
                      <div className="people-list">
                        {org.contributors.map((c, index) => (
                          <div key={c.key} className="person-row">
                            <span className="person-index">{index + 1}</span>
                            <input
                              className="input"
                              value={c.name}
                              onChange={(e) =>
                                patchContributor(org.key, c.key, { name: e.target.value })
                              }
                              aria-label={`Developer name, ${org.name} row ${index + 1}`}
                              placeholder="Name or pseudonym"
                            />
                            <select
                              className="select"
                              value={c.activity}
                              onChange={(e) =>
                                patchContributor(org.key, c.key, {
                                  activity: e.target.value as ActivityLevel,
                                })
                              }
                              aria-label={`Activity for ${c.name} at ${org.name || 'organisation'}`}
                            >
                              {(['active', 'moderate', 'limited'] as ActivityLevel[]).map((a) => (
                                <option key={a} value={a}>
                                  {ACTIVITY_LABEL[a]}
                                </option>
                              ))}
                            </select>
                            <select
                              className="select"
                              value={c.impact}
                              onChange={(e) =>
                                patchContributor(org.key, c.key, {
                                  impact: e.target.value as ImpactLevel,
                                })
                              }
                              aria-label={`Impact for ${c.name} at ${org.name || 'organisation'}`}
                            >
                              {(['high', 'standard', 'low'] as ImpactLevel[]).map((i) => (
                                <option key={i} value={i}>
                                  {IMPACT_LABEL[i]}
                                </option>
                              ))}
                            </select>
                            <input
                              className="input mono"
                              value={c.wallet}
                              onChange={(e) =>
                                patchContributor(org.key, c.key, { wallet: e.target.value })
                              }
                              aria-label={`Wallet for ${c.name} at ${org.name || 'organisation'}`}
                              placeholder="0x… (optional)"
                            />
                            <span className="person-score mono">
                              {(
                                (ACTIVITY_WEIGHT[c.activity] * IMPACT_MULTIPLIER[c.impact]) /
                                10_000
                              ).toFixed(2)}
                            </span>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => removeContributor(org.key, c.key)}
                              aria-label={`Remove ${c.name} at ${org.name || 'organisation'}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => addContributor(org.key)}
                        >
                          <Plus size={11} /> Add developer to {org.name || 'this organisation'}
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>

          {preview && preview.eligibleCount > 0 ? (
            <section className="card preview-card">
              <div className="card-head">
                <Coins size={14} color="var(--ink-500)" aria-hidden="true" />
                <div>
                  <div className="card-title">Live preview</div>
                  <div className="card-sub">
                    {formatMinor(poolMinor.toString(), currency)} across {preview.eligibleCount}{' '}
                    developers. Updates as you type — nothing is saved yet.
                  </div>
                </div>
              </div>
              <div className="card-body">
                <table className="data data--compact">
                  <thead>
                    <tr>
                      <th>Organisation</th>
                      <th className="num">Score</th>
                      <th className="num">Share</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...preview.perOrganization]
                      .sort((a, b) => b.allocationMinor > a.allocationMinor ? 1 : -1)
                      .map((org) => (
                        <tr key={org.organizationId}>
                          <td>
                            {organizations.find((o) => o.key === org.organizationId)?.name ||
                              'Untitled'}
                          </td>
                          <td className="num mono">{(org.scoreUnits / 10_000).toFixed(3)}</td>
                          <td className="num mono">
                            {preview.totalScoreUnits > 0
                              ? `${((org.scoreUnits / preview.totalScoreUnits) * 100).toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="num mono strong">
                            {formatMinor(org.allocationMinor.toString(), currency)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total</td>
                      <td className="num mono">
                        {(preview.totalScoreUnits / 10_000).toFixed(3)}
                      </td>
                      <td className="num mono">100%</td>
                      <td className="num mono strong">
                        {formatMinor(preview.checkSumMinor.toString(), currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
                {preview.unallocatedMinor === 0n ? null : (
                  <Callout tone="warn" title="Rounding leftover">
                    {preview.unallocatedMinor.toString()} minor units could not be assigned.
                  </Callout>
                )}
              </div>
            </section>
          ) : null}

          <div className="actions-row actions-row--sticky">
            <button type="button" className="btn" onClick={() => go(2)}>
              <ArrowLeft size={12} /> Back
            </button>
            <button type="button" className="btn btn--primary btn--lg" onClick={finish}>
              <Check size={13} /> Save project &amp; open trace
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
