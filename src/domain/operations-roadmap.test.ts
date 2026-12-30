import { describe, expect, it } from 'vitest';

import { createSeedState } from '@/data/seed';

import { buildOperationsRoadmap, createRoadmapWindow } from './operations-roadmap';

function plannedSeedTrip() {
  const trip = createSeedState().trips.find(
    (candidate) => candidate.status === 'planned',
  );
  if (!trip) {
    throw new Error('Expected a planned seed trip.');
  }
  return trip;
}

describe('90-day operations roadmap', () => {
  it('uses an inclusive window from today through day eighty-nine', () => {
    const window = createRoadmapWindow('90d', '2026-01-01');

    expect(window).toEqual({
      preset: '90d',
      start: '2026-01-01',
      end: '2026-03-31',
    });
  });

  it('includes planned trips on both window boundaries and excludes day ninety', () => {
    const seed = createSeedState();
    const trip = plannedSeedTrip();
    const state = {
      ...seed,
      trips: [
        { ...trip, date: '2026-01-01', id: 'trip-window-start' },
        { ...trip, date: '2026-03-31', id: 'trip-window-end' },
        { ...trip, date: '2026-04-01', id: 'trip-outside-window' },
      ],
    };
    const window = createRoadmapWindow('90d', '2026-01-01');

    const trips = buildOperationsRoadmap(state, window.start, window)
      .filter((entry) => entry.itemType === 'trips')
      .map((entry) => entry.sourceId);

    expect(trips).toEqual(['trip-window-start', 'trip-window-end']);
  });

  it('marks planned trips on either downtime endpoint as conflicts', () => {
    const seed = createSeedState();
    const trip = plannedSeedTrip();
    const maintenance = seed.maintenance[0];
    if (!maintenance) {
      throw new Error('Expected a maintenance record.');
    }
    const state = {
      ...seed,
      maintenance: [
        {
          ...maintenance,
          id: 'scheduled-downtime',
          scheduled: {
            start: '2026-01-15',
            end: '2026-01-16',
            facility: 'Test facility',
          },
        },
      ],
      trips: [
        { ...trip, date: '2026-01-15', id: 'trip-downtime-start' },
        { ...trip, date: '2026-01-16', id: 'trip-downtime-end' },
      ],
    };
    const window = createRoadmapWindow('90d', '2026-01-01');

    const entries = buildOperationsRoadmap(state, window.start, window);
    const startTrip = entries.find((entry) => entry.sourceId === 'trip-downtime-start');
    const endTrip = entries.find((entry) => entry.sourceId === 'trip-downtime-end');
    const downtime = entries.find(
      (entry) => entry.id === 'maintenance-downtime-scheduled-downtime',
    );

    expect(startTrip?.conflictSourceIds).toEqual(['scheduled-downtime']);
    expect(endTrip?.conflictSourceIds).toEqual(['scheduled-downtime']);
    expect(downtime?.conflictSourceIds).toEqual([
      'trip-downtime-end',
      'trip-downtime-start',
    ]);
  });
});
