/**
 * Routing and page wiring.
 *
 * Section pages are keyed by project id so switching projects cannot leave a
 * stale allocation on screen. The nav is deliberately compact: Overview, Trace
 * Map, Contributors, Risk & Report, Project Data.
 */
import { useEffect } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { useAppStore } from './store/useAppStore';
import { OverviewPage } from './pages/Overview';
import { TraceMapPage } from './pages/TraceMap';
import { ContributorsPage } from './pages/Contributors';
import { RiskReportPage } from './pages/RiskReport';
import { ProjectDataPage } from './pages/ProjectData';
import { NewProjectPage } from './pages/NewProject';
import { SetupPage } from './pages/Setup';
import { NotFound } from './pages/NotFound';
import type { Project } from './types';

function ProjectRoute({
  store,
  view,
}: {
  store: ReturnType<typeof useAppStore>;
  view: 'overview' | 'trace' | 'contributors' | 'risk' | 'data';
}) {
  const { projectId } = useParams();
  const project = store.projects.find((p) => p.id === projectId);

  // Keep the header picker in sync with deep links. This must run in an effect,
  // not during render: a render-phase state update on a sibling hook can cause
  // React to re-render with stale props.
  useEffect(() => {
    if (project && store.activeProjectId !== project.id) {
      store.setActiveProject(project.id);
    }
  }, [project, store]);

  if (!project) {
    return (
      <NotFound
        title="Project not found"
        body="That project id is not in local storage. It may have been deleted, or the link may be from another browser."
        actionHref={`/project/${store.projects[0]?.id ?? ''}`}
        actionLabel="Go to the first project"
      />
    );
  }

  const updateProject = (fn: (p: Project) => Project) => store.updateProject(project.id, fn);

  switch (view) {
    case 'trace':
      return <TraceMapPage key={project.id} project={project} />;
    case 'contributors':
      return <ContributorsPage key={project.id} project={project} />;
    case 'risk':
      return <RiskReportPage key={project.id} project={project} updateProject={updateProject} />;
    case 'data':
      return <ProjectDataPage key={project.id} project={project} updateProject={updateProject} />;
    default:
      return <OverviewPage key={project.id} project={project} />;
  }
}

export default function App() {
  const store = useAppStore();

  return (
    <Routes>
      <Route element={<AppShell store={store} />}>
        <Route
          index
          element={<Navigate to={store.activeProjectId ? `/project/${store.activeProjectId}` : '/setup'} replace />}
        />
        <Route
          path="setup"
          element={
            <SetupPage
              onAdd={(project) => store.addProject(project)}
              hasSamples={store.hasSamples}
              onLoadSamples={store.resetSampleProjects}
              onRemoveSamples={store.removeSamples}
            />
          }
        />
        <Route
          path="project/new"
          element={
            <NewProjectPage
              onAdd={(project) => store.addProject(project)}
              onRestore={(state) => store.replaceState(state)}
            />
          }
        />
        <Route path="project/:projectId" element={<ProjectRoute store={store} view="overview" />} />
        <Route path="project/:projectId/trace" element={<ProjectRoute store={store} view="trace" />} />
        <Route
          path="project/:projectId/contributors"
          element={<ProjectRoute store={store} view="contributors" />}
        />
        <Route path="project/:projectId/risk" element={<ProjectRoute store={store} view="risk" />} />
        <Route path="project/:projectId/data" element={<ProjectRoute store={store} view="data" />} />
        <Route
          path="*"
          element={
            <NotFound
              title="Nothing here"
              body="That page does not exist in OPEN TRACE."
              actionHref={`/project/${store.projects[0]?.id ?? ''}`}
              actionLabel="Back to overview"
            />
          }
        />
      </Route>
    </Routes>
  );
}
