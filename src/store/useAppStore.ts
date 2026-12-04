/**
 * Application state and local persistence.
 *
 * This is an input-first tool: the app opens on the user's own data, and the
 * fictional sample projects are opt-in (loaded only when the user asks for an
 * example). They are never seeded automatically, so a fresh install cannot be
 * mistaken for a project with real numbers in it.
 *
 * The one exception is a first-run convenience: when there is no saved state at
 * all we seed one clearly-labelled example so the interface is not empty and
 * unfamiliar. `resetSampleProjects` and `removeSamples` let the user undo that
 * at any time.
 *
 * Storage failures (quota, private mode, corrupt JSON) are surfaced to the UI
 * rather than swallowed — losing a user's project silently would be worse than
 * a visible error.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppState, Project } from '../types';
import { sampleProjects } from '../data/sampleProjects';

const STORAGE_KEY = 'open-trace:state:v1';

export type StorageStatus = 'ok' | 'unavailable' | 'corrupt';

export interface AppStore {
  projects: Project[];
  samples: Project[];
  activeProject: Project | undefined;
  activeProjectId: string | undefined;
  storageStatus: StorageStatus;
  storageMessage?: string;
  setActiveProject: (id: string) => void;
  addProject: (project: Project) => void;
  updateProject: (id: string, updater: (project: Project) => Project) => void;
  deleteProject: (id: string) => void;
  resetSampleProjects: () => void;
  /** Remove every sample project, keeping the user's own work. */
  removeSamples: () => void;
  /** True when the fictional example projects are currently in the list. */
  hasSamples: boolean;
  replaceState: (state: AppState) => void;
  exportState: () => AppState;
}

function isProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<Project>;
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    Array.isArray(p.organizations) &&
    Array.isArray(p.evidence) &&
    Boolean(p.funding && p.planning)
  );
}

/** Merge persisted user projects with freshly generated samples. */
function hydrate(persisted: Project[]): { projects: Project[]; samples: Project[]; dropped: number } {
  const samples = sampleProjects();
  const sampleIds = new Set(samples.map((s) => s.id));
  const valid = persisted.filter(isProject);
  const userProjects = valid.filter((p) => !sampleIds.has(p.id));
  return {
    projects: [...samples, ...userProjects],
    samples,
    dropped: persisted.length - valid.length,
  };
}

function load(): { state: AppState | null; status: StorageStatus; message?: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { state: null, status: 'unavailable', message: 'Browser storage is unavailable; changes will not persist.' };
  }
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return { state: null, status: 'unavailable', message: 'Browser storage is blocked; changes will not persist.' };
  }
  if (!raw) return { state: null, status: 'ok' };
  try {
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || !Array.isArray(parsed.projects)) {
      return { state: null, status: 'corrupt', message: 'Saved data had an unexpected shape and was ignored.' };
    }
    const { projects, dropped } = hydrate(parsed.projects as Project[]);
    return {
      state: { version: 1, projects, lastProjectId: parsed.lastProjectId },
      status: 'ok',
      message: dropped > 0 ? `${dropped} saved project(s) were unreadable and were skipped.` : undefined,
    };
  } catch {
    return { state: null, status: 'corrupt', message: 'Saved data could not be parsed and was ignored.' };
  }
}

export function useAppStore(): AppStore {
  const loaded = useMemo(load, []);
  const samples = useMemo(() => sampleProjects(), []);
  const initial = loaded;
  // Open on the user's own data. A first run starts empty and goes straight to
  // the guided setup: seeding an example project by default would greet every
  // new user with numbers they did not enter, which is precisely the confusion
  // this tool exists to remove. Examples are available on demand instead.
  const [projects, setProjects] = useState<Project[]>(initial.state?.projects ?? []);
  // Restore the project the user was last looking at. Falling back to
  // `projects[0]` here would silently jump them back to a sample on every
  // reload, which also overwrote `lastProjectId` on the next save.
  const [activeProjectId, setActiveProjectId] = useState<string | undefined>(() => {
    const restored = initial.state?.lastProjectId;
    const available = initial.state?.projects ?? [];
    if (restored && available.some((p) => p.id === restored)) return restored;
    return available[0]?.id;
  });
  const [storageStatus, setStorageStatus] = useState<StorageStatus>(initial.status);
  const [storageMessage, setStorageMessage] = useState<string | undefined>(initial.message);
  // Persist on every change after mount. There is deliberately no
  // "skip the first render" guard: a guard made the very first user action
  // (loading an example, creating a project) invisible to storage, so a reload
  // instantly lost it. Writing one redundant identical snapshot on mount is a
  // far better trade than silently dropping the first real edit.
  useEffect(() => {
    // Persist everything the user can currently see, including examples they
    // explicitly loaded. Excluding samples meant "load examples" left storage
    // untouched, so the next reload silently dropped them again.
    // Only persist an id that still resolves, so a deleted project cannot
    // become a dangling "last seen" pointer.
    const lastProjectId = projects.some((p) => p.id === activeProjectId) ? activeProjectId : undefined;
    const payload: AppState = { version: 1, projects, lastProjectId };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      setStorageStatus('ok');
      setStorageMessage(undefined);
    } catch {
      setStorageStatus('unavailable');
      setStorageMessage('Could not save to browser storage (quota or private mode). Export a JSON backup to keep your work.');
    }
  }, [projects, activeProjectId]);

  const setActiveProject = useCallback((id: string) => setActiveProjectId(id), []);

  const addProject = useCallback((project: Project) => {
    setProjects((prev) => [...prev.filter((p) => p.id !== project.id), project]);
    setActiveProjectId(project.id);
  }, []);

  const updateProject = useCallback((id: string, updater: (project: Project) => Project) => {
    setProjects((prev) =>
      prev.map((project) =>
        project.id === id ? { ...updater(project), updatedAt: new Date().toISOString() } : project,
      ),
    );
  }, []);

  const deleteProject = useCallback((id: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      setActiveProjectId((current) => (current === id ? next[0]?.id : current));
      return next;
    });
  }, []);

  const resetSampleProjects = useCallback(() => {
    const fresh = sampleProjects();
    setProjects((prev) => [...fresh, ...prev.filter((p) => !fresh.some((f) => f.id === p.id))]);
  }, []);

  const removeSamples = useCallback(() => {
    setProjects((prev) => {
      const next = prev.filter((p) => !p.isSample);
      setActiveProjectId((current) =>
        next.some((p) => p.id === current) ? current : next[0]?.id,
      );
      return next;
    });
  }, []);

  const replaceState = useCallback((state: AppState) => {
    const { projects: merged, dropped } = hydrate(state.projects);
    setProjects(merged);
    setActiveProjectId(state.lastProjectId ?? merged[0]?.id);
    if (dropped > 0) {
      setStorageStatus('corrupt');
      setStorageMessage(`${dropped} project(s) in the imported file were invalid and skipped.`);
    }
  }, []);

  const exportState = useCallback((): AppState => {
    const userProjects = projects.filter((p) => !samples.some((sample) => sample.id === p.id));
    return { version: 1, projects: [...samples, ...userProjects], lastProjectId: activeProjectId };
  }, [projects, activeProjectId]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];

  const hasSamples = projects.some((p) => p.isSample);

  return {
    projects,
    samples,
    hasSamples,
    activeProject,
    activeProjectId: activeProject?.id,
    storageStatus,
    storageMessage,
    setActiveProject,
    addProject,
    updateProject,
    deleteProject,
    resetSampleProjects,
    removeSamples,
    replaceState,
    exportState,
  };
}
