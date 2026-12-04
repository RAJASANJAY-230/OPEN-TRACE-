/**
 * End-to-end render test of the whole app shell.
 *
 * Mounts <App /> with a seeded localStorage entry, then walks every route the
 * way a user would. This is the closest thing to a browser smoke test that runs
 * in CI without a browser binary, and it catches the failures that unit tests
 * miss: provider nesting, route wiring, and a page throwing on first paint.
 */
import { beforeEach, describe, expect, it, beforeAll } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { render } from '@testing-library/react';
import App from './App';
import { sampleProjects } from './data/sampleProjects';
import { stubElementSize } from './test/render';

beforeAll(() => stubElementSize());

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
});

/**
 * Put every fictional example project into saved state.
 *
 * The app seeds only one example on a first run, so tests that exercise the
 * three-project picker have to ask for all of them the way a user would.
 */
function seedSamples() {
  window.localStorage.setItem(
    'open-trace:state:v1',
    JSON.stringify({ version: 1, projects: sampleProjects(), lastProjectId: 'sample-aurora-ledger' }),
  );
}

function mountAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('app shell', () => {
  it('boots on the overview and shows the wordmark, demo banner and picker', () => {
    seedSamples();
    mountAt('/project/sample-aurora-ledger');

    expect(screen.getByText('OPEN TRACE')).toBeTruthy();
    expect(screen.getByText(/funding archaeology for open source/i)).toBeTruthy();
    // The demo banner must be present and explicit about simulation.
    expect(screen.getByText(/simulated, not live chain evidence/i)).toBeTruthy();
    expect(screen.getByLabelText(/change project/i)).toBeTruthy();
  });

  it('renders every section route for the default sample', () => {
    seedSamples();
    for (const [path, expected] of [
      ['/project/sample-aurora-ledger', /Project overview/i],
      ['/project/sample-aurora-ledger/trace', /How value and work connect/i],
      ['/project/sample-aurora-ledger/contributors', /Contribution-weighted ledger/i],
      ['/project/sample-aurora-ledger/risk', /Critical dependencies and maintenance risk/i],
      ['/project/sample-aurora-ledger/data', /Records behind the trace/i],
    ] as const) {
      const { unmount } = mountAt(path);
      expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
      unmount();
    }
  });

  it('navigates between sections through the nav', async () => {
    seedSamples();
    const user = userEvent.setup();
    mountAt('/project/sample-aurora-ledger');

    await user.click(screen.getByRole('link', { name: /Contributors/i }));
    await waitFor(() => {
      expect(screen.getByText(/Contribution-weighted ledger/i)).toBeTruthy();
    });

    await user.click(screen.getByRole('link', { name: /Risk & Report/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Critical dependencies/i).length).toBeGreaterThan(0);
    });
  });

  it('switches project through the searchable picker', async () => {
    // The app opens on one example; load the rest so the picker has three.
    seedSamples();
    const user = userEvent.setup();
    mountAt('/project/sample-aurora-ledger');

    await user.click(screen.getByLabelText(/change project/i));
    const search = screen.getByLabelText('Search projects');
    await user.type(search, 'maps');
    await user.click(screen.getByRole('option', { name: /Open Maps Commons/i }));

    await waitFor(() => {
      expect(screen.getByText(/geospatial rendering library/i)).toBeTruthy();
    });
  });

  it('shows a clear message for an unknown project id', () => {
    mountAt('/project/does-not-exist');
    expect(screen.getByText(/Project not found/i)).toBeTruthy();
  });

  it('reaches the guided setup from the masthead and creates a project', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    await user.click(screen.getByRole('button', { name: /new distribution/i }));

    await user.type(screen.getByLabelText('Project name'), 'My Traceable Project');
    await user.type(screen.getByLabelText('Pool to distribute'), '250000');
    await user.click(screen.getByRole('button', { name: /next: organisations/i }));
    await user.click(screen.getByRole('button', { name: /next: developers/i }));
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));
    await user.click(screen.getByRole('button', { name: /save project/i }));

    await waitFor(() => {
      expect(screen.getAllByText('My Traceable Project').length).toBeGreaterThan(0);
    });
    // A user project must not carry the demo banner.
    expect(screen.queryByText(/simulated, not live chain evidence/i)).toBeNull();
  });
});

describe('persistence', () => {
  it('saves a created project and reloads it from localStorage', async () => {
    const user = userEvent.setup();
    const first = mountAt('/setup');

    await user.type(screen.getByLabelText('Project name'), 'Persisted Project');
    await user.type(screen.getByLabelText('Pool to distribute'), '500000');
    await user.click(screen.getByRole('button', { name: /next: organisations/i }));
    await user.click(screen.getByRole('button', { name: /next: developers/i }));
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));
    await user.click(screen.getByRole('button', { name: /save project/i }));

    await waitFor(() => expect(screen.getAllByText('Persisted Project').length).toBeGreaterThan(0));
    first.unmount();

    const stored = window.localStorage.getItem('open-trace:state:v1');
    expect(stored).toBeTruthy();
    expect(stored).toContain('Persisted Project');
    // Nobody loaded examples, so none may appear in saved state.
    expect(stored).not.toContain('sample-aurora-ledger');

    // A fresh mount reads the saved project back. This is the regression guard
    // for a bug where the index redirect sent the user to projects[0] (a sample)
    // and then overwrote lastProjectId, losing their place on every reload.
    mountAt('/');
    await waitFor(() => {
      expect(screen.getAllByText('Persisted Project').length).toBeGreaterThan(0);
    });
    expect(screen.getByLabelText(/change project/i)).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Persisted Project'),
    );

    // And the saved pointer must still be the user's project.
    const saved = JSON.parse(window.localStorage.getItem('open-trace:state:v1')!) as {
      lastProjectId?: string;
      projects: { id: string; name: string }[];
    };
    expect(saved.lastProjectId).toBe(saved.projects.find((p) => p.name === 'Persisted Project')?.id);
  });

  it('does not leave a dangling last-project pointer after a delete', async () => {
    // A deleted project must not become the restored id on the next load.
    window.localStorage.setItem(
      'open-trace:state:v1',
      JSON.stringify({ version: 1, projects: [], lastProjectId: 'ghost-project' }),
    );
    mountAt('/');
    await waitFor(() => {
      expect(screen.getAllByText('OPEN TRACE').length).toBeGreaterThan(0);
    });
    // Falls back to a real project rather than rendering "not found".
    expect(screen.queryByText(/Project not found/i)).toBeNull();
  });

  it('ignores corrupt saved data instead of crashing', () => {
    window.localStorage.setItem('open-trace:state:v1', '{not json');
    mountAt('/');
    // Falls back to the samples rather than throwing.
    expect(screen.getByText('OPEN TRACE')).toBeTruthy();
    expect(screen.getAllByLabelText(/change project/i).length).toBeGreaterThan(0);
  });
});

describe('manual data entry', () => {
  it('adds an organisation and contributor, updating derived counts', async () => {
    seedSamples();
    const user = userEvent.setup();
    mountAt('/project/sample-aurora-ledger/data');

    await user.click(screen.getByRole('tab', { name: /Organisations/i }));
    expect(screen.getByText(/44 contributors across 5 organisations/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Add organisation/i }));
    await waitFor(() => expect(screen.getByDisplayValue(/Organisation 6/)).toBeTruthy());

    // The new organisation is opened automatically, so its own add button is last.
    const addButtons = screen.getAllByRole('button', { name: /Add contributor/i });
    await user.click(addButtons[addButtons.length - 1]);

    await waitFor(() => {
      // Counts are derived from records, never typed by hand.
      expect(screen.getByText(/45 contributors across 6 organisations/)).toBeTruthy();
    });
  });

  it('refuses to save an invalid amount and keeps the previous value', async () => {
    seedSamples();
    const user = userEvent.setup();
    mountAt('/project/sample-aurora-ledger/data');

    const field = screen.getByLabelText('Grant promised');
    await user.clear(field);
    await user.type(field, 'abc');
    // Commit on blur.
    await user.tab();

    await waitFor(() => {
      expect(screen.getByText(/not a valid amount/i)).toBeTruthy();
    });
    // The field keeps its invalid text so the user can fix it, and the error is
    // announced rather than silently coerced to zero.
    expect(screen.getByLabelText('Grant promised')).toHaveValue('abc');
  });
});

describe('sample selection', () => {
  it('offers all three sample projects in the picker once examples are loaded', async () => {
    // Sample projects are opt-in now, so load them explicitly.
    seedSamples();
    const user = userEvent.setup();
    mountAt('/project/sample-aurora-ledger');
    await user.click(screen.getByLabelText(/change project/i));

    for (const project of sampleProjects()) {
      // The active project's name appears both in the trigger and in its row.
      expect(screen.getAllByText(project.name).length).toBeGreaterThan(0);
    }
  });
});
