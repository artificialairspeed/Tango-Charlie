import { describe, expect, it } from 'vitest';

import { createSeedState } from '@/data/seed';

import { tripCheck } from './tripCheck';

describe('tripCheck scheduled downtime', () => {
  it('ignores scheduled downtime attached to inactive one-time maintenance', () => {
    const seed = createSeedState();
    const plannedTrip = seed.trips.find((trip) => trip.status === 'planned');
    const maintenance = seed.maintenance[0];
    if (!plannedTrip || !maintenance) {
      throw new Error('Expected planned Trip and maintenance seed records.');
    }

    const state = {
      ...seed,
      maintenance: [
        {
          ...maintenance,
          completedOn: '2026-12-01',
          id: 'completed-downtime',
          recurring: false,
          scheduled: {
            start: plannedTrip.date,
            end: plannedTrip.date,
            facility: 'Completed-maintenance facility',
          },
          title: 'Completed downtime event',
        },
      ],
    };

    const result = tripCheck(state, plannedTrip.id, '2026-12-28');

    expect(result.reasons).not.toContain(
      `Completed downtime event has scheduled downtime on ${plannedTrip.date}.`,
    );
  });
});
