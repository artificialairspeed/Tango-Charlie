import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createSeedState } from '@/data/seed';
import {
  buildOperationsRoadmap,
  createRoadmapWindow,
  filterOperationsRoadmap,
} from '@/domain/operations-roadmap';

import { ReadinessHorizon } from './readiness-horizon';

function conflictingEntries() {
  const seed = createSeedState();
  const trip = seed.trips.find((candidate) => candidate.status === 'planned');
  const maintenance = seed.maintenance[0];
  if (!trip || !maintenance) {
    throw new Error('Expected planned Trip and maintenance seed records.');
  }

  const state = {
    ...seed,
    maintenance: [
      {
        ...maintenance,
        id: 'scheduled-downtime',
        scheduled: {
          start: '2026-12-30',
          end: '2026-12-31',
          facility: 'Test facility',
        },
        title: 'Calendar inspection',
      },
    ],
    trips: [{ ...trip, date: '2026-12-30', id: 'conflicting-trip' }],
  };
  const window = createRoadmapWindow('90d', '2026-12-28');
  const entries = filterOperationsRoadmap(
    buildOperationsRoadmap(state, window.start, window),
    { itemTypes: ['trips', 'maintenance', 'documents'] },
  );

  return { entries, window };
}

describe('ReadinessHorizon', () => {
  it('shows a semantic 90-day timeline and conflict details for both related records', () => {
    const { entries, window } = conflictingEntries();

    render(<ReadinessHorizon entries={entries} window={window} />);

    expect(
      screen.getByRole('heading', { name: '90-day readiness horizon' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: /90-day readiness horizon from/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Schedule conflict')).toHaveLength(2);
    expect(screen.getAllByText(/Schedule conflict with/i)).toHaveLength(2);
  });

  it('explains when no in-scope milestones occur', () => {
    const window = createRoadmapWindow('90d', '2026-12-28');

    render(<ReadinessHorizon entries={[]} window={window} />);

    expect(
      screen.getByText(
        /No maintenance, document, downtime, or planned Trip milestones/i,
      ),
    ).toBeInTheDocument();
  });
});
