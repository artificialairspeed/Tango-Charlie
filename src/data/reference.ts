import type { Settings } from '../domain/types';

const DEFAULT_EDITABLE_PLANNING_ASSUMPTIONS: Readonly<Settings> = {
  usableFuelLb: 5300,
  cruiseKts: 420,
  burnLbPerHr: 1080,
  climbDescentHr: 0.25,
  planningReserveMinutes: 45,
  seats: 8,
  hoursPerMonth: 32,
  cyclesPerMonth: 24,
  taxiFuelLb: 110,
  contingencyPercent: 5,
  defaultGroundTimeMinutes: 45,
};

export function createEditablePlanningAssumptions(): Settings {
  return { ...DEFAULT_EDITABLE_PLANNING_ASSUMPTIONS };
}
