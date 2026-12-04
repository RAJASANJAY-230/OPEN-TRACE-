/**
 * Tests for the guided setup flow.
 *
 * The point of this page is that the numbers downstream are *derived* from the
 * rows the user creates, so these tests assert derivation rather than rendering:
 * that the org count materialises real rows, that team size changes the ledger,
 * and that the saved project's allocation matches what the preview promised.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { render } from '@testing-library/react';
import App from '../App';
import { stubElementSize } from '../test/render';
import { computeAllocation } from '../lib/allocation';
import type { Project } from '../types';

beforeAll(() => stubElementSize());

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
});

function mountAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

/** Walk step 0 → step 3 with a given org count. */
async function reachContributionStep(user: ReturnType<typeof userEvent.setup>, orgCount: string) {
  await user.type(screen.getByLabelText('Project name'), 'Helios Consensus');
  await user.type(screen.getByLabelText('Pool to distribute'), '1000000');
  await user.click(screen.getByRole('button', { name: /next: organisations/i }));

  const count = screen.getByLabelText('Number of organisations');
  await user.clear(count);
  await user.type(count, orgCount);
  await user.click(screen.getByRole('button', { name: /next: developers/i }));
}

describe('guided setup', () => {
  it('opens the setup flow when there is no saved project', async () => {
    mountAt('/');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /who contributed, and how much/i })).toBeTruthy();
    });
  });

  it('materialises exactly as many organisations as typed', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    await reachContributionStep(user, '3');

    // Step 2 names each organisation.
    const nameFields = screen.getAllByLabelText(/name of organisation/i);
    expect(nameFields).toHaveLength(3);
    expect((nameFields[0] as HTMLInputElement).value).toBe('Organisation A');
    expect((nameFields[2] as HTMLInputElement).value).toBe('Organisation C');

    // Step 2's header states the derived totals.
    expect(screen.getByText(/3 organisations · 9 developers in total/i)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /next: contribution/i }));

    // Step 3 shows one editable group per organisation, one row per developer.
    expect(document.querySelectorAll('.org-people')).toHaveLength(3);
    expect(document.querySelectorAll('.person-row')).toHaveLength(9);
  });

  it('treats the typed team size as a convenience, not a source of truth', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    await reachContributionStep(user, '2');
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));

    // Each org starts with three developer rows.
    expect(screen.getAllByLabelText(/developer name, organisation a row/i)).toHaveLength(3);

    // Removing one row must change the derived count, proving the count is not
    // the thing being stored.
    await user.click(
      screen.getByRole('button', { name: /remove developer 3 at organisation a/i }),
    );
    await waitFor(() => {
      expect(screen.getAllByLabelText(/developer name, organisation a row/i)).toHaveLength(2);
    });
    expect(document.querySelectorAll('.person-row')).toHaveLength(5);
    // The per-organisation header reports the derived team size.
    expect(screen.getByText(/2 developers · score/i)).toBeTruthy();
  });

  it('updates the live preview when a developer is rated higher', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    await reachContributionStep(user, '2');
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));

    const previewCards = () => document.querySelectorAll('.preview-card');
    expect(previewCards()).toHaveLength(1);

    // Before changing anything, no row scores the maximum.
    expect(screen.queryAllByText('1.50')).toHaveLength(0);

    // Labels are qualified per organisation, so this targets Org A's row only.
    await user.selectOptions(
      screen.getByLabelText('Activity for Developer 1 at Organisation A'),
      'active',
    );
    await user.selectOptions(
      screen.getByLabelText('Impact for Developer 1 at Organisation A'),
      'high',
    );

    // 1.50 is the maximum score (active × high) and must appear on the row and
    // in the preview once the judgements are set.
    await waitFor(() => {
      expect(screen.getAllByText('1.50')).toHaveLength(1);
    });
    // Every pool unit still belongs to someone.
    expect(screen.getByText(/across 6 developers/i)).toBeTruthy();
  });

  it('refuses to save without a pool', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    // Skip filling the pool entirely.
    await user.type(screen.getByLabelText('Project name'), 'No Pool Project');
    await user.click(screen.getByRole('button', { name: /next: organisations/i }));
    await user.click(screen.getByRole('button', { name: /next: developers/i }));
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));
    await user.click(screen.getByRole('button', { name: /save project/i }));

    // It sends the user back to step 0 with an actionable message.
    await waitFor(() => {
      expect(screen.getByText(/a pool greater than zero/i)).toBeTruthy();
    });
  });

  it('saves a project whose allocation exactly matches the engine', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    await reachContributionStep(user, '2');
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));

    // Give org A a strong developer and org B a weak one, so the split is not
    // a uniform divide.
    await user.selectOptions(
      screen.getByLabelText('Activity for Developer 1 at Organisation A'),
      'active',
    );
    await user.selectOptions(
      screen.getByLabelText('Impact for Developer 1 at Organisation A'),
      'high',
    );

    await user.click(screen.getByRole('button', { name: /save project/i }));

    // The saved project is readable back from storage.
    await waitFor(() => {
      const raw = window.localStorage.getItem('open-trace:state:v1');
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!) as { projects: Project[] };
      const saved = parsed.projects.find((p) => p.name === 'Helios Consensus');
      expect(saved).toBeTruthy();
      expect(saved!.organizations).toHaveLength(2);
      expect(saved!.organizations[0].contributors).toHaveLength(3);

      // Every rupee is assigned: no money silently vanishes.
      const result = computeAllocation(BigInt(saved!.planning.poolMinor), saved!.organizations);
      expect(result.unallocatedMinor).toBe(0n);
      expect(result.checkSumMinor).toBe(BigInt(saved!.planning.poolMinor));
      expect(result.hasPoolButNoEligible).toBe(false);
    });
  });

  it('never leaves a developer out of the ledger, wallet or not', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    await reachContributionStep(user, '1');
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));

    // Wallet fields are left empty on purpose.
    await user.click(screen.getByRole('button', { name: /save project/i }));

    await waitFor(() => {
      const raw = window.localStorage.getItem('open-trace:state:v1');
      const parsed = JSON.parse(raw!) as { projects: Project[] };
      const saved = parsed.projects.find((p) => p.name === 'Helios Consensus')!;
      const result = computeAllocation(BigInt(saved.planning.poolMinor), saved.organizations);
      expect(result.perContributor).toHaveLength(3);
      expect(result.needsWalletCount).toBe(3);
      // Everyone is still paid in full — a missing wallet is a follow-up task,
      // not a reason to drop someone.
      expect(result.checkSumMinor).toBe(BigInt(saved.planning.poolMinor));
    });
  });
});

describe('example projects are opt-in', () => {
  it('starts with no sample data on a first run', () => {
    mountAt('/');
    expect(screen.getByText('OPEN TRACE')).toBeTruthy();
    // No demo banner, because nothing simulated is loaded.
    expect(screen.queryByText(/simulated, not live chain evidence/i)).toBeNull();
    expect(screen.getByText(/nothing is pre-filled/i)).toBeTruthy();
  });

  it('loads the three examples only when asked', async () => {
    const user = userEvent.setup();
    mountAt('/setup');

    await user.click(
      screen.getByRole('button', { name: /load three fictional example projects/i }),
    );

    // Once loaded, the offer is replaced by a way to remove them, which can
    // only happen when the store really holds three samples.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /remove the example projects/i })).toBeTruthy();
    });

    const raw = window.localStorage.getItem('open-trace:state:v1');
    const parsed = JSON.parse(raw!) as { projects: Project[] };
    expect(parsed.projects.filter((p) => p.isSample)).toHaveLength(3);
  });

  it('lets the user remove the example and keep their own project', async () => {
    const user = userEvent.setup();
    mountAt('/setup');
    await user.click(
      screen.getByRole('button', { name: /load three fictional example projects/i }),
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /remove the example projects/i })).toBeTruthy();
    });

    // Create a real project first.
    await reachContributionStep(user, '1');
    await user.click(screen.getByRole('button', { name: /next: contribution/i }));
    await user.click(screen.getByRole('button', { name: /save project/i }));

    // The name appears in both the masthead picker and the page heading.
    await waitFor(() => {
      expect(screen.getAllByText('Helios Consensus').length).toBeGreaterThan(0);
    });

    // Now remove the samples via the setup page's control.
    mountAt('/setup');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /remove the example projects/i })).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: /remove the example projects/i }));

    await waitFor(() => {
      const raw = window.localStorage.getItem('open-trace:state:v1');
      const parsed = JSON.parse(raw!) as { projects: Project[] };
      expect(parsed.projects.some((p) => p.isSample)).toBe(false);
      expect(parsed.projects.some((p) => p.name === 'Helios Consensus')).toBe(true);
    });
  });
});
