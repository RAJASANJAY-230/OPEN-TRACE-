/**
 * Dependency graph import.
 *
 * Accepts a file or pasted text. Format is detected from the file name first,
 * then from the JSON shape, so a user pasting a lockfile without a filename
 * still gets the transitive graph. Parse errors are shown inline with the
 * specific reason rather than as a generic failure.
 *
 * An imported graph is marked `reviewed: false` until the user confirms they
 * have looked at it; only a reviewed graph is treated as Source verified on the
 * dependency edges. That keeps an unreviewed paste from looking authoritative.
 */
import { useRef, useState } from 'react';
import { AlertTriangle, Check, FileUp, Package } from 'lucide-react';
import type { DependencyGraph, PackageFunding, Project } from '../../types';
import { DependencyParseError, parseDependencyFile } from '../../lib/dependencies';
import { Money } from '../primitives';

export function DependencyImporter({
  project,
  onImport,
  onToggleReviewed,
}: {
  project: Project;
  onImport: (graph: DependencyGraph) => void;
  onToggleReviewed: (reviewed: boolean) => void;
}) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [ok, setOk] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFile(file: File) {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setText(content.slice(0, 5_000_000));
      setError(undefined);
      setOk(undefined);
    };
    reader.onerror = () => setError('Could not read this file. Try pasting its contents instead.');
    reader.readAsText(file);
  }

  function importGraph() {
    setError(undefined);
    setOk(undefined);
    if (!text.trim()) {
      setError('Choose a file or paste JSON first.');
      return;
    }
    try {
      const graph = parseDependencyFile(text, fileName || 'pasted.json');
      onImport({ ...graph, sourceLabel: `${graph.sourceLabel ?? fileName} (imported)` });
      setOk(
        `Imported ${graph.packages.length} packages and ${graph.edges.length} edges (${graph.format}). Mark it reviewed when you have checked it.`,
      );
      setText('');
      setFileName('');
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      setError(err instanceof DependencyParseError ? err.message : 'Could not parse this file.');
    }
  }

  const graph = project.dependencyGraph;

  return (
    <div>
      {graph ? (
        <div className="note-box" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <Package size={13} style={{ marginTop: 1, flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <strong>{graph.rootName}</strong> · {graph.packages.length} packages · {graph.edges.length} edges ·{' '}
              {graph.format}
              <div className="evidence-link-meta">
                Imported {new Date(graph.importedAt).toLocaleString()} from {graph.sourceLabel ?? 'unknown source'}
              </div>
              <div style={{ marginTop: 8 }}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={Boolean(graph.reviewed)}
                    onChange={(event) => onToggleReviewed(event.target.checked)}
                  />
                  I have reviewed this graph — treat dependency edges as Source verified
                </label>
                <p className="field-hint" style={{ marginTop: 4 }}>
                  Unreviewed graphs render dependency edges as Inferred. Reviewing does not verify funding.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="form-grid form-grid--tight">
        <div className="field">
          <label htmlFor="dep-file">Upload a manifest</label>
          <input
            ref={inputRef}
            id="dep-file"
            type="file"
            accept=".json,application/json"
            className="input"
            style={{ paddingTop: 5, height: 'auto' }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) handleFile(file);
            }}
          />
          <span className="field-hint">package.json · package-lock.json · Open Trace JSON graph</span>
        </div>
        <div className="field">
          <label htmlFor="dep-paste">… or paste JSON</label>
          <textarea
            id="dep-paste"
            className="textarea input--mono"
            style={{ minHeight: 90 }}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setFileName('');
            }}
            placeholder={'{ "format": "open-trace-graph@1", "root": "my-project", "packages": [], "edges": [] }'}
            spellCheck={false}
          />
        </div>
      </div>

      <div className="toolbar" style={{ marginTop: 10 }}>
        <button type="button" className="btn btn--primary btn--sm" onClick={importGraph}>
          <FileUp size={11} /> Import dependency graph
        </button>
        {fileName ? <span className="inline-note">Selected: {fileName}</span> : null}
      </div>

      {error ? (
        <div className="note-box note-box--danger" style={{ marginTop: 10 }} role="alert">
          <AlertTriangle size={12} /> {error}
        </div>
      ) : null}
      {ok ? (
        <div className="note-box" style={{ marginTop: 10 }}>
          <Check size={12} color="var(--verified-500)" /> {ok}
        </div>
      ) : null}

      <details style={{ marginTop: 14 }}>
        <summary style={{ cursor: 'pointer', fontSize: 11.5, color: 'var(--ink-600)', fontWeight: 550 }}>
          Documented JSON graph format
        </summary>
        <pre
          className="note-box mono"
          style={{ marginTop: 8, overflowX: 'auto', fontSize: 10.5, lineHeight: 1.65 }}
        >{`{
  "format": "open-trace-graph@1",
  "root": "aurora-ledger",
  "packages": [
    { "name": "aurora-ledger", "version": "4.2.0" },
    { "name": "bytecode-trie",  "version": "3.1.0" }
  ],
  "edges": [
    { "from": "aurora-ledger", "to": "bytecode-trie", "range": "^3.0.0" }
  ]
}`}</pre>
        <p className="field-hint" style={{ marginTop: 6 }}>
          <code>nodes</code>/<code>links</code> are accepted as aliases for <code>packages</code>/
          <code>edges</code>. Direct and transitive dependencies are both supported: any package that
          is reachable from <code>root</code> counts, and its depth is the shortest path from the root.
        </p>
      </details>
    </div>
  );
}

export function PackageFundingEditor({
  project,
  onChange,
  onError,
}: {
  project: Project;
  onChange: (rows: PackageFunding[]) => void;
  onError: (message: string | undefined) => void;
}) {
  const [name, setName] = useState('');
  const [funding, setFunding] = useState('');
  const [need, setNeed] = useState('');

  function toMinor(value: string): string | undefined {
    if (!value.trim()) return undefined;
    const numeric = Number(value.replace(/,/g, ''));
    if (!Number.isFinite(numeric) || numeric < 0) {
      onError('Funding and need must be non-negative numbers.');
      return undefined;
    }
    if (numeric > 1e12) {
      onError('That amount is implausibly large.');
      return undefined;
    }
    return Math.round(numeric * 100).toString();
  }

  function add() {
    onError(undefined);
    const trimmed = name.trim();
    if (!trimmed) {
      onError('Enter a package name.');
      return;
    }
    const fundingMinor = toMinor(funding);
    const needMinor = toMinor(need);
    if (funding && fundingMinor === undefined) return;
    if (need && needMinor === undefined) return;
    const row: PackageFunding = {
      packageName: trimmed,
      fundingMinor,
      maintenanceNeedMinor: needMinor,
      currency: project.currency,
      provenance: 'inferred',
      note: 'Entered manually in Project Data.',
    };
    const others = project.packageFunding.filter((f) => f.packageName.toLowerCase() !== trimmed.toLowerCase());
    onChange([...others, row]);
    setName('');
    setFunding('');
    setNeed('');
  }

  return (
    <div>
      <div className="form-grid form-grid--tight">
        <div className="field">
          <label htmlFor="pf-name">Package</label>
          <input
            id="pf-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="bytecode-trie"
            list="known-packages"
          />
          <datalist id="known-packages">
            {(project.dependencyGraph?.packages ?? []).map((pkg) => (
              <option key={pkg.name} value={pkg.name} />
            ))}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor="pf-funding">Documented annual funding</label>
          <input
            id="pf-funding"
            className="input tnum"
            value={funding}
            onChange={(event) => setFunding(event.target.value)}
            placeholder="empty = funding unknown"
            inputMode="decimal"
          />
        </div>
        <div className="field">
          <label htmlFor="pf-need">Estimated annual maintenance need</label>
          <input
            id="pf-need"
            className="input tnum"
            value={need}
            onChange={(event) => setNeed(event.target.value)}
            placeholder="empty = insufficient evidence"
            inputMode="decimal"
          />
        </div>
        <div className="field">
          <span className="field-label">&nbsp;</span>
          <button type="button" className="btn" onClick={add}>
            Save funding record
          </button>
        </div>
      </div>

      {project.packageFunding.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data">
            <thead>
              <tr>
                <th>Package</th>
                <th className="num">Funding</th>
                <th className="num">Need</th>
                <th className="num">Coverage</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {project.packageFunding.map((row) => {
                const fundingMinor = row.fundingMinor ? BigInt(row.fundingMinor) : undefined;
                const needMinor = row.maintenanceNeedMinor ? BigInt(row.maintenanceNeedMinor) : undefined;
                const coverage =
                  fundingMinor !== undefined && needMinor !== undefined && needMinor > 0n
                    ? Math.min(1, Number((fundingMinor * 10_000n) / needMinor) / 10_000)
                    : undefined;
                return (
                  <tr key={row.packageName}>
                    <td className="cell-strong">{row.packageName}</td>
                    <td className="num">
                      {row.fundingMinor ? <Money minor={row.fundingMinor} currency={row.currency} compact /> : 'unknown'}
                    </td>
                    <td className="num">
                      {row.maintenanceNeedMinor ? (
                        <Money minor={row.maintenanceNeedMinor} currency={row.currency} compact />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num">{coverage === undefined ? '—' : `${Math.round(coverage * 100)}%`}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() =>
                          onChange(project.packageFunding.filter((r) => r.packageName !== row.packageName))
                        }
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="inline-note" style={{ marginTop: 10 }}>
          No package funding recorded. Every package will report “Funding unknown” rather than being
          called underfunded.
        </p>
      )}
    </div>
  );
}
