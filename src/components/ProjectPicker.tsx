/**
 * Searchable project selector.
 *
 * Search matches name, description, tags and repository URL, so a user who
 * remembers "the geospatial one" or a repo fragment can find it. Sample and
 * user projects are grouped so a demo project can never be mistaken for one
 * the user created.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import type { Project } from '../types';

export function ProjectPicker({
  projects,
  activeId,
  onSelect,
}: {
  projects: Project[];
  activeId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const active = projects.find((p) => p.id === activeId);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
    else setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) =>
      [p.name, p.description, p.repoUrl, ...(p.tags ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [projects, query]);

  const samples = filtered.filter((p) => p.isSample);
  const userProjects = filtered.filter((p) => !p.isSample);

  function choose(id: string) {
    onSelect(id);
    setOpen(false);
  }

  return (
    <div className="picker" ref={rootRef}>
      <button
        type="button"
        className="picker-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Project: ${active?.name ?? 'none selected'}. Change project`}
      >
        <Search size={13} color="var(--ink-400)" aria-hidden="true" />
        <span className="picker-trigger-text">
          <span className="picker-trigger-name">{active?.name ?? 'Select a project'}</span>
        </span>
        {active?.isSample ? <span className="tnode-badge">DEMO</span> : null}
        <ChevronsUpDown size={13} color="var(--ink-400)" aria-hidden="true" />
      </button>

      {open ? (
        <div className="picker-panel" role="dialog" aria-label="Choose project">
          <div className="picker-search">
            <Search size={13} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search projects, tags, repositories…"
              aria-label="Search projects"
            />
            {query ? (
              <button
                type="button"
                className="btn btn--ghost btn--icon btn--sm"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={11} />
              </button>
            ) : null}
          </div>
          <div className="picker-list" role="listbox" aria-label="Projects">
            {filtered.length === 0 ? (
              <p className="picker-empty">
                No project matches “{query}”.
                <br />
                Try a tag, a repository name, or clear the search.
              </p>
            ) : null}

            {samples.length > 0 ? (
              <>
                <div className="picker-group-label">Sample projects · fictional</div>
                {samples.map((project) => (
                  <button
                    type="button"
                    key={project.id}
                    className="picker-option"
                    role="option"
                    aria-selected={project.id === activeId}
                    onClick={() => choose(project.id)}
                  >
                    <span style={{ flex: 1 }}>
                      <span className="picker-option-name">
                        {project.name}
                        {project.id === activeId ? <Check size={11} color="var(--verified-500)" /> : null}
                      </span>
                      <span className="picker-option-meta">
                        {project.organizations.length} orgs ·{' '}
                        {project.organizations.reduce((acc, o) => acc + o.contributors.length, 0)} contributors ·{' '}
                        {project.currency}
                      </span>
                    </span>
                  </button>
                ))}
              </>
            ) : null}

            {userProjects.length > 0 ? (
              <>
                <div className="picker-group-label">Your projects · local</div>
                {userProjects.map((project) => (
                  <button
                    type="button"
                    key={project.id}
                    className="picker-option"
                    role="option"
                    aria-selected={project.id === activeId}
                    onClick={() => choose(project.id)}
                  >
                    <span style={{ flex: 1 }}>
                      <span className="picker-option-name">
                        {project.name}
                        {project.id === activeId ? <Check size={11} color="var(--verified-500)" /> : null}
                      </span>
                      <span className="picker-option-meta">
                        {project.organizations.length} orgs ·{' '}
                        {project.organizations.reduce((acc, o) => acc + o.contributors.length, 0)} contributors
                      </span>
                    </span>
                  </button>
                ))}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
