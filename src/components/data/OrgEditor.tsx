/**
 * Organisation and contributor editor.
 *
 * Counts are always derived from the actual records, never entered by hand —
 * a "number of contributors" field could disagree with the list, and the
 * allocation would then silently rest on the wrong denominator.
 */
import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2, UserPlus } from 'lucide-react';
import type { Contributor, Organization, Project } from '../../types';
import { ACTIVITY_LABEL, IMPACT_LABEL, ACTIVITY_OPTIONS, IMPACT_OPTIONS, formatScore } from '../../lib/allocation';
import { makeId } from '../../lib/id';
import { Money } from '../primitives';

export function OrgEditor({
  project,
  onChange,
}: {
  project: Project;
  onChange: (organizations: Organization[]) => void;
}) {
  const [openId, setOpenId] = useState<string | undefined>(project.organizations[0]?.id);

  function updateOrg(orgId: string, patch: Partial<Organization>) {
    onChange(project.organizations.map((o) => (o.id === orgId ? { ...o, ...patch } : o)));
  }

  function removeOrg(orgId: string) {
    onChange(project.organizations.filter((o) => o.id !== orgId));
  }

  function addOrg() {
    const org: Organization = {
      id: makeId('org'),
      name: `Organisation ${project.organizations.length + 1}`,
      description: '',
      contributors: [],
    };
    onChange([...project.organizations, org]);
    setOpenId(org.id);
  }

  function addContributor(orgId: string) {
    const contributor: Contributor = {
      id: makeId('c'),
      name: 'New contributor',
      activity: 'moderate',
      impact: 'standard',
    };
    onChange(
      project.organizations.map((o) =>
        o.id === orgId ? { ...o, contributors: [...o.contributors, contributor] } : o,
      ),
    );
  }

  function updateContributor(orgId: string, contributorId: string, patch: Partial<Contributor>) {
    onChange(
      project.organizations.map((o) =>
        o.id === orgId
          ? {
              ...o,
              contributors: o.contributors.map((c) => (c.id === contributorId ? { ...c, ...patch } : c)),
            }
          : o,
      ),
    );
  }

  function removeContributor(orgId: string, contributorId: string) {
    onChange(
      project.organizations.map((o) =>
        o.id === orgId ? { ...o, contributors: o.contributors.filter((c) => c.id !== contributorId) } : o,
      ),
    );
  }

  return (
    <div>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <span className="inline-note">
          {project.organizations.length} organisations ·{' '}
          {project.organizations.reduce((acc, o) => acc + o.contributors.length, 0)} contributors
        </span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn--sm" onClick={addOrg}>
          <Plus size={11} /> Add organisation
        </button>
      </div>

      <div className="stack" style={{ gap: 8 }}>
        {project.organizations.map((org) => {
          const open = openId === org.id;
          const score = org.contributors.reduce(
            (acc, c) =>
              acc +
              (c.activity === 'active' ? 100 : c.activity === 'moderate' ? 65 : 30) *
                (c.impact === 'high' ? 150 : c.impact === 'standard' ? 100 : 60),
            0,
          );
          return (
            <div key={org.id} style={{ border: '1px solid var(--ink-200)', borderRadius: 6 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  background: open ? 'var(--paper-sunken)' : 'transparent',
                  borderBottom: open ? '1px solid var(--ink-200)' : 'none',
                }}
              >
                <button
                  type="button"
                  className="btn btn--ghost btn--icon btn--sm"
                  onClick={() => setOpenId(open ? undefined : org.id)}
                  aria-expanded={open}
                  aria-label={`${open ? 'Collapse' : 'Expand'} ${org.name}`}
                >
                  {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                <input
                  className="input"
                  style={{ flex: 1, border: 0, background: 'transparent', fontWeight: 560 }}
                  value={org.name}
                  onChange={(event) => updateOrg(org.id, { name: event.target.value })}
                  aria-label="Organisation name"
                />
                <span className="inline-note tnum" style={{ whiteSpace: 'nowrap' }}>
                  {org.contributors.length} contributors · score {formatScore(score)}
                </span>
                <button
                  type="button"
                  className="btn btn--ghost btn--icon btn--sm"
                  onClick={() => removeOrg(org.id)}
                  aria-label={`Remove ${org.name}`}
                >
                  <Trash2 size={12} />
                </button>
              </div>

              {open ? (
                <div style={{ padding: 12 }}>
                  <div className="form-grid form-grid--tight" style={{ marginBottom: 12 }}>
                    <div className="field">
                      <label htmlFor={`org-desc-${org.id}`}>Description</label>
                      <input
                        id={`org-desc-${org.id}`}
                        className="input"
                        value={org.description ?? ''}
                        onChange={(event) => updateOrg(org.id, { description: event.target.value })}
                        placeholder="What this group is responsible for"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`org-wallet-${org.id}`}>Wallet address (optional)</label>
                      <input
                        id={`org-wallet-${org.id}`}
                        className="input input--mono"
                        value={org.wallet?.address ?? ''}
                        onChange={(event) =>
                          updateOrg(org.id, {
                            wallet: event.target.value
                              ? { ...(org.wallet ?? { address: '' }), address: event.target.value }
                              : undefined,
                          })
                        }
                        placeholder="0x…"
                        aria-describedby={`org-wallet-hint-${org.id}`}
                      />
                      <span className="field-hint" id={`org-wallet-hint-${org.id}`}>
                        Never a private key or seed phrase.
                      </span>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table className="data">
                      <thead>
                        <tr>
                          <th style={{ minWidth: 150 }}>Contributor</th>
                          <th style={{ minWidth: 130 }}>Activity</th>
                          <th style={{ minWidth: 130 }}>Impact</th>
                          <th style={{ minWidth: 180 }}>Wallet</th>
                          <th style={{ minWidth: 160 }}>Profile URL</th>
                          <th style={{ width: 40 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {org.contributors.map((contributor) => (
                          <tr key={contributor.id}>
                            <td>
                              <input
                                className="input"
                                value={contributor.name}
                                onChange={(event) =>
                                  updateContributor(org.id, contributor.id, { name: event.target.value })
                                }
                                aria-label="Contributor name or alias"
                              />
                            </td>
                            <td>
                              <select
                                className="select"
                                value={contributor.activity}
                                onChange={(event) =>
                                  updateContributor(org.id, contributor.id, {
                                    activity: event.target.value as Contributor['activity'],
                                  })
                                }
                                aria-label={`Activity for ${contributor.name}`}
                              >
                                {ACTIVITY_OPTIONS.map((level) => (
                                  <option key={level} value={level}>
                                    {ACTIVITY_LABEL[level]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className="select"
                                value={contributor.impact}
                                onChange={(event) =>
                                  updateContributor(org.id, contributor.id, {
                                    impact: event.target.value as Contributor['impact'],
                                  })
                                }
                                aria-label={`Impact for ${contributor.name}`}
                              >
                                {IMPACT_OPTIONS.map((level) => (
                                  <option key={level} value={level}>
                                    {IMPACT_LABEL[level]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                className="input input--mono"
                                value={contributor.wallet ?? ''}
                                onChange={(event) =>
                                  updateContributor(org.id, contributor.id, {
                                    wallet: event.target.value || undefined,
                                  })
                                }
                                placeholder="optional"
                                aria-label={`Wallet for ${contributor.name}`}
                              />
                            </td>
                            <td>
                              <input
                                className="input"
                                value={contributor.profileUrl ?? ''}
                                onChange={(event) =>
                                  updateContributor(org.id, contributor.id, {
                                    profileUrl: event.target.value || undefined,
                                  })
                                }
                                placeholder="https://github.com/…"
                                aria-label={`Profile URL for ${contributor.name}`}
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn--ghost btn--icon btn--sm"
                                onClick={() => removeContributor(org.id, contributor.id)}
                                aria-label={`Remove ${contributor.name}`}
                              >
                                <Trash2 size={11} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button
                    type="button"
                    className="btn btn--sm"
                    style={{ marginTop: 8 }}
                    onClick={() => addContributor(org.id)}
                  >
                    <UserPlus size={11} /> Add contributor
                  </button>
                  <p className="inline-note" style={{ marginTop: 8 }}>
                    Activity × impact weights are transparent and editable. A contributor with no wallet
                    keeps their allocation in the ledger with the status “Needs wallet / details”.
                  </p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {project.organizations.length === 0 ? (
        <div className="empty-state">
          <p className="empty-state-body">
            No organisations yet. Add one to start modelling where value would flow.
          </p>
          <button type="button" className="btn btn--sm" onClick={addOrg}>
            <Plus size={11} /> Add the first organisation
          </button>
        </div>
      ) : null}

      {project.payouts.length > 0 ? (
        <p className="inline-note" style={{ marginTop: 10 }}>
          Recorded payouts:{' '}
          {project.payouts.map((p) => (
            <span key={p.id} style={{ marginRight: 8 }}>
              <Money minor={p.amountMinor} currency={p.currency} /> ({p.status})
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
