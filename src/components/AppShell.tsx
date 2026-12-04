/**
 * Application chrome: wordmark, searchable project picker, live/demo status,
 * compact navigation, and the persistent demo banner.
 *
 * The data-status indicator states plainly whether the visible project is
 * simulated sample data or a local user record, and the banner repeats it for
 * the whole page — the product's credibility depends on never letting demo
 * data look like live chain evidence.
 */
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { CirclePlus, Database, FlaskConical, Gauge, LayoutDashboard, Map, Users } from 'lucide-react';
import type { AppStore } from '../store/useAppStore';
import { ProjectPicker } from './ProjectPicker';
import { Wordmark } from './Wordmark';

const NAV = [
  { to: '', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: 'trace', label: 'Trace Map', icon: Map },
  { to: 'contributors', label: 'Contributors', icon: Users },
  { to: 'risk', label: 'Risk & Report', icon: Gauge },
  { to: 'data', label: 'Project Data', icon: Database },
];

export function AppShell({ store }: { store: AppStore }) {
  const project = store.activeProject;
  const base = `/project/${project?.id ?? 'none'}`;
  const navigate = useNavigate();

  return (
    <div className="app-shell">
      <header className="masthead">
        <div className="container masthead-inner">
          <Wordmark />
          <div className="masthead-spacer" />
          <button
            type="button"
            className="btn btn--sm btn--primary"
            onClick={() => navigate('/setup')}
          >
            <CirclePlus size={11} aria-hidden="true" /> New distribution
          </button>
          <ProjectPicker
            projects={store.projects}
            activeId={project?.id}
            onSelect={(id) => {
              // Selecting a project must move the URL, not just the store:
              // routes read the project id from the path, so a state-only
              // change would leave the previous project's content on screen.
              store.setActiveProject(id);
              navigate(`/project/${id}`);
            }}
          />
          {!project ? (
            <span className="data-status data-status--user" title="No project is open">
              <span className="data-status-dot" aria-hidden="true" />
              No project open
            </span>
          ) : project.isSample ? (
            <span className="data-status data-status--demo" title="This project is fictional sample data">
              <span className="data-status-dot" aria-hidden="true" />
              Demo data
            </span>
          ) : (
            <span className="data-status data-status--user" title="Your locally saved project">
              <span className="data-status-dot" aria-hidden="true" />
              Local data
            </span>
          )}
        </div>
      </header>

      {project?.isSample ? (
        <div className="demo-banner" role="status">
          <FlaskConical size={12} aria-hidden="true" />
          <strong>Demo data</strong>
          <span>
            simulated, not live chain evidence · every wallet, transaction and source on this project is
            fictional
          </span>
          <span className="demo-banner-spacer" />
          <span style={{ opacity: 0.8 }}>
            {project.organizations.length} orgs ·{' '}
            {project.organizations.reduce((acc, o) => acc + o.contributors.length, 0)} contributors
          </span>
        </div>
      ) : null}

      <nav className="nav" aria-label="Project sections" hidden={!project}>
        <div className="container nav-inner">
          {project ? NAV.map((item) => {
            const to = item.to ? `${base}/${item.to}` : base;
            return (
              <NavLink
                key={item.label}
                to={to}
                end={item.end}
                className="nav-link"
              >
                <item.icon size={13} aria-hidden="true" />
                {item.label}
              </NavLink>
            );
          }) : null}
          <span style={{ flex: 1 }} />
          <span
            className="nav-link"
            style={{ cursor: 'default', color: 'var(--ink-400)', pointerEvents: 'none' }}
            aria-hidden="true"
          >
            {project ? `${project.currency} · ${project.chain ?? 'no chain'}` : ''}
          </span>
        </div>
      </nav>

      <main>
        <Outlet />
      </main>
    </div>
  );
}
