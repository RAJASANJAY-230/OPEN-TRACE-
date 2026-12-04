/**
 * Add project flow.
 *
 * Deliberately short: a name, a currency and an optional opening pool is enough
 * to start. Organisations and contributors are added afterwards on Project
 * Data, where the counts are derived from real records.
 *
 * Also hosts JSON backup/restore and CSV contributor import, since both are
 * entry paths into the same state.
 */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, FileUp, Plus, Upload, Users } from 'lucide-react';
import type { AppState, Contributor, CurrencyCode, Organization, Project } from '../types';
import { CURRENCIES } from '../types';
import { makeId } from '../lib/id';
import { MoneyError, parseMajorToMinor } from '../lib/money';
import { optionalHttpUrl, optionalWalletAddress, parseActivity, parseImpact, sanitiseText } from '../lib/validation';
import { parseCsv, rowsToObjects } from '../lib/csv';
import { Callout } from '../components/primitives';

export function NewProjectPage({
  onAdd,
  onRestore,
}: {
  onAdd: (project: Project) => void;
  onRestore: (state: AppState) => void;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [pool, setPool] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | undefined>();
  const [csvMessage, setCsvMessage] = useState<string | undefined>();
  const [pendingOrgs, setPendingOrgs] = useState<Organization[]>([]);

  function create() {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = 'Give the project a name.';
    const repoError = optionalHttpUrl(repoUrl, 'Repository URL');
    if (repoError) nextErrors.repo = repoError;
    let poolMinor = '0';
    if (pool.trim()) {
      try {
        poolMinor = parseMajorToMinor(pool, currency) ?? '0';
      } catch (err) {
        nextErrors.pool = err instanceof MoneyError ? err.message : 'Invalid amount.';
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const now = new Date().toISOString();
    const project: Project = {
      id: makeId('project'),
      name: sanitiseText(name, 120),
      description: sanitiseText(description, 800),
      repoUrl: repoUrl.trim(),
      isSample: false,
      currency,
      funding: {
        promisedMinor: '0',
        receivedMinor: '0',
        spentMinor: '0',
        reserveMinor: '0',
        currency,
      },
      planning: {
        poolMinor,
        sourceLabel: 'Manually entered planning pool',
        provenance: 'inferred',
        note: 'Entered by the project owner. Not evidence of funds received.',
      },
      organizations: pendingOrgs,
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

  function restore(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<AppState>;
        if (!parsed || !Array.isArray(parsed.projects)) {
          setRestoreMessage('That file does not look like an OPEN TRACE backup (no projects array).');
          return;
        }
        onRestore({ version: 1, projects: parsed.projects as Project[], lastProjectId: parsed.lastProjectId });
        setRestoreMessage(`Restored ${parsed.projects.length} project(s) from backup.`);
      } catch {
        setRestoreMessage('That file is not valid JSON.');
      }
    };
    reader.readAsText(file);
  }

  function importCsv(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const rows = parseCsv(text);
      if (rows.length < 2) {
        setCsvMessage('The CSV needs a header row and at least one contributor row.');
        return;
      }
      const records = rowsToObjects(rows);
      const byOrg = new Map<string, Organization>();
      let skipped = 0;
      for (const record of records) {
        const orgName = sanitiseText(record.organisation ?? record.organization ?? record.org ?? '', 120);
        const personName = sanitiseText(record.contributor ?? record.name ?? record.alias ?? '', 120);
        const activity = parseActivity(record.activity ?? 'moderate');
        const impact = parseImpact(record.impact ?? 'standard');
        if (!orgName || !personName || !activity || !impact) {
          skipped += 1;
          continue;
        }
        const wallet = record.wallet ?? '';
        const walletError = optionalWalletAddress(wallet, 'Wallet');
        if (walletError) {
          skipped += 1;
          continue;
        }
        if (!byOrg.has(orgName)) {
          byOrg.set(orgName, { id: makeId('org'), name: orgName, contributors: [] });
        }
        const contributor: Contributor = {
          id: makeId('c'),
          name: personName,
          wallet: wallet.trim() || undefined,
          profileUrl: record.profile_url || record.profile || undefined,
          activity,
          impact,
          notes: record.notes || undefined,
        };
        byOrg.get(orgName)!.contributors.push(contributor);
      }
      setPendingOrgs([...byOrg.values()]);
      setCsvMessage(
        `Imported ${[...byOrg.values()].reduce((acc, o) => acc + o.contributors.length, 0)} contributors across ${byOrg.size} organisations${
          skipped > 0 ? `. ${skipped} row(s) skipped (missing name, activity, impact or an invalid wallet).` : '.'
        } Save the project to keep them.`,
      );
    };
    reader.readAsText(file);
  }

  return (
    <div className="container page page-narrow">
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 5 }}>
            New project
          </div>
          <h1 className="page-title">Start a project record</h1>
          <p className="page-sub">
            Create a record, then add funding, wallets, organisations and contributors. Everything is
            stored in this browser only; nothing is uploaded.
          </p>
        </div>
      </div>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <Plus size={14} color="var(--ink-500)" aria-hidden="true" />
            <div>
              <div className="card-title">Project basics</div>
              <div className="card-sub">Only the name is required</div>
            </div>
          </div>
          <div className="card-body">
            <div className="form-grid">
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="np-name">Project name</label>
                <input
                  id="np-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Aurora Ledger"
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name ? <span className="field-error">{errors.name}</span> : null}
              </div>
              <div className="field">
                <label htmlFor="np-currency">Currency</label>
                <select
                  id="np-currency"
                  className="select"
                  value={currency}
                  onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
                >
                  {Object.entries(CURRENCIES).map(([code, meta]) => (
                    <option key={code} value={code}>
                      {code} — {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="np-pool">Planning pool (optional)</label>
                <input
                  id="np-pool"
                  className="input tnum"
                  value={pool}
                  onChange={(event) => setPool(event.target.value)}
                  placeholder="0"
                  inputMode="decimal"
                  aria-invalid={Boolean(errors.pool)}
                />
                {errors.pool ? (
                  <span className="field-error">{errors.pool}</span>
                ) : (
                  <span className="field-hint">A budget to model, not a payment.</span>
                )}
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="np-repo">Repository URL (optional)</label>
                <input
                  id="np-repo"
                  className="input"
                  value={repoUrl}
                  onChange={(event) => setRepoUrl(event.target.value)}
                  placeholder="https://github.com/…"
                  aria-invalid={Boolean(errors.repo)}
                />
                {errors.repo ? <span className="field-error">{errors.repo}</span> : null}
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="np-desc">Description (optional)</label>
                <textarea
                  id="np-desc"
                  className="textarea"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="What does this project do, and what are you trying to trace?"
                />
              </div>
            </div>

            <div className="toolbar" style={{ marginTop: 16 }}>
              <button type="button" className="btn btn--primary" onClick={create}>
                <Plus size={12} /> Create project
              </button>
              {pendingOrgs.length > 0 ? (
                <span className="inline-note">
                  {pendingOrgs.reduce((acc, o) => acc + o.contributors.length, 0)} contributors from CSV will
                  be added.
                </span>
              ) : null}
            </div>
          </div>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <Upload size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Import contributors from CSV</div>
                <div className="card-sub">Optional shortcut before saving</div>
              </div>
            </div>
            <div className="card-body">
              <input
                ref={csvRef}
                type="file"
                accept=".csv,text/csv"
                className="input"
                style={{ height: 'auto', paddingTop: 5 }}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) importCsv(file);
                }}
                aria-label="Import contributors CSV"
              />
              <p className="field-hint" style={{ marginTop: 8 }}>
                Header: <code>organisation, contributor, activity, impact, wallet, profile_url, notes</code>.
                Activity accepts Active / Moderate / Limited; impact accepts High / Standard / Low. Rows with
                an unreadable wallet are skipped rather than silently dropped from the allocation.
              </p>
              {csvMessage ? (
                <div className="note-box" style={{ marginTop: 10 }} role="status">
                  {csvMessage}
                </div>
              ) : null}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <FileUp size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Restore a JSON backup</div>
                <div className="card-sub">Replaces locally stored projects</div>
              </div>
            </div>
            <div className="card-body">
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="input"
                style={{ height: 'auto', paddingTop: 5 }}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) restore(file);
                }}
                aria-label="Restore JSON backup"
              />
              {restoreMessage ? (
                <div className="note-box" style={{ marginTop: 10 }} role="status">
                  {restoreMessage}
                </div>
              ) : null}
              <div style={{ marginTop: 12 }}>
                <Callout tone="warn" title="Restoring merges.">
                  Sample projects are always regenerated from code. Your own projects are replaced by the
                  backup’s records, so export the current state first if you need it.
                </Callout>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <Users size={14} color="var(--ink-500)" aria-hidden="true" />
              <div>
                <div className="card-title">Privacy</div>
              </div>
            </div>
            <div className="card-body">
              <p className="inline-note">
                Use pseudonyms where you can. Wallet addresses are public by nature, but a contributor’s
                wallet linked to a real name becomes identifying data — treat it accordingly. This app never
                asks for a private key, seed phrase or password, and never signs a transaction.
              </p>
            </div>
          </section>
        </div>
      </div>

      {restoreMessage?.includes('does not look') ? (
        <div className="note-box note-box--danger" style={{ marginTop: 12 }} role="alert">
          <AlertTriangle size={12} /> {restoreMessage}
        </div>
      ) : null}
    </div>
  );
}
