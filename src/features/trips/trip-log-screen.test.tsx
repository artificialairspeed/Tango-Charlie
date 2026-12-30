import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createSeedState } from '@/data/seed';
import { renderWithAppState } from '@/test/render';

import { TripLogScreen } from './trip-log-screen';

describe('TripLogScreen analytics', () => {
  it('renders selected-year analytics and selects the matching flight-leg row', async () => {
    const user = userEvent.setup();

    renderWithAppState(<TripLogScreen />, createSeedState());

    expect(
      await screen.findByRole('heading', { name: 'Trip analytics' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Monthly activity' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Fuel performance' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Cost efficiency relationship' }),
    ).toBeInTheDocument();

    const selectionButtons = screen.getAllByRole('button', { name: /KTCL–KCDR/i });
    const firstSelectionButton = selectionButtons[0];
    if (!firstSelectionButton) {
      throw new Error('Expected a selectable flight control.');
    }

    await user.click(firstSelectionButton);

    const selectedRow = await screen.findByLabelText(
      'KTCL to KCDR selected flight leg',
    );
    await waitFor(() => {
      expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
    });

    expect(selectedRow).toHaveFocus();
    expect(selectedRow).toHaveClass('bg-secondary/70');
  });

  it('keeps missing actual values explicit in analytics summaries', async () => {
    const state = createSeedState();
    const firstTrip = state.trips[0];
    if (!firstTrip) {
      throw new Error('Expected a seed flight leg.');
    }
    const incompleteTrip = { ...firstTrip };
    delete incompleteTrip.actualHours;
    delete incompleteTrip.burnedFuelLb;
    delete incompleteTrip.fuelCostUsd;

    renderWithAppState(<TripLogScreen />, {
      ...state,
      trips: [{ ...incompleteTrip, id: 'incomplete', status: 'flown' }],
    });

    expect(
      await screen.findByText(/Actual hours are unavailable for 1 leg/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Incomplete')).toHaveLength(3);
    expect(screen.getByText('Actual hours unavailable for 1 leg.')).toBeInTheDocument();
    expect(screen.getByText('Actual fuel unavailable for 1 leg.')).toBeInTheDocument();
    expect(screen.getAllByText('Fuel cost unavailable for 1 leg.')).toHaveLength(2);
    expect(
      screen.getByText(/Actual fuel is unavailable for 1 leg/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /No completed legs have both a positive distance and recorded fuel cost/i,
      ),
    ).toBeInTheDocument();
  });
});
