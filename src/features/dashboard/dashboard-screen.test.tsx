import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSeedState } from '@/data/seed';
import { renderWithAppState } from '@/test/render';

import { DashboardScreen } from './dashboard-screen';

afterEach(() => {
  vi.useRealTimers();
});

describe('DashboardScreen readiness horizon', () => {
  it('renders the derived 90-day timeline and marks a planned-trip downtime conflict', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T12:00:00.000Z'));

    const state = createSeedState();
    const plannedTrip = state.trips.find((trip) => trip.status === 'planned');
    if (!plannedTrip) {
      throw new Error('Expected a planned seed trip.');
    }

    renderWithAppState(<DashboardScreen />, {
      ...state,
      trips: [{ ...plannedTrip, date: '2027-01-23', id: 'dashboard-conflict-trip' }],
    });

    expect(
      screen.getByRole('heading', { name: '90-day readiness horizon' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: /90-day readiness horizon from/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Schedule conflict')).toHaveLength(2);
    expect(screen.getAllByText(/Schedule conflict with/i)).toHaveLength(2);
  });
});
