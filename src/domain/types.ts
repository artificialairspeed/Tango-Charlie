export type LocalDate = string;
export type LocalTime = string;

export interface Equipment {
  tail: string;
  faaModel: string;
  serial: string;
  manufacturerYear: number;
  engineModel: string;
  hours: number;
  cycles: number;
  location: string;
}

/** Alias retained for the aircraft terminology used throughout the UI. */
export type Aircraft = Equipment;

export interface MaintenanceInterval {
  months?: number | undefined;
  hours?: number | undefined;
  cycles?: number | undefined;
}

export interface MaintenanceCompletion {
  date: LocalDate;
  hours: number;
  cycles: number;
}

export interface DowntimeWindow {
  start: LocalDate;
  end: LocalDate;
  facility: string;
}

export interface MaintenanceEvent {
  id: string;
  title: string;
  ata?: string | undefined;
  recurring: boolean;
  interval?: MaintenanceInterval | undefined;
  last?: MaintenanceCompletion | undefined;
  dueDate?: LocalDate | undefined;
  scheduled?: DowntimeWindow | undefined;
  completedOn?: LocalDate | undefined;
}

/** Alias retained for the maintenance-tracker terminology in the design. */
export type MaintenanceItem = MaintenanceEvent;
export type Maintenance_Event = MaintenanceEvent;
export type Downtime_Window = DowntimeWindow;

export type SquawkSeverity = 'grounding' | 'major' | 'minor';
export type SquawkStatus = 'open' | 'deferred' | 'closed';
export type MelCategory = 'A' | 'B' | 'C' | 'D';

export interface Squawk {
  id: string;
  title: string;
  description: string;
  ata: string;
  severity: SquawkSeverity;
  status: SquawkStatus;
  reportedOn: LocalDate;
  /** Whether the issue has been assessed as airworthy for the recorded context. */
  airworthy: boolean;
  /** Whether the affected item is required for the recorded operation. */
  required: boolean;
  /** A grounding flag is stored separately from the user-facing severity label. */
  grounding: boolean;
  melCategory?: MelCategory | undefined;
  deferredOn?: LocalDate | undefined;
  /** A user-entered planning deadline. The app never derives a legal interval. */
  deadline?: LocalDate | undefined;
  deferralReason?: string | undefined;
  closedOn?: LocalDate | undefined;
  correctiveAction?: string | undefined;
}

export interface Consumable {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  minimum: number;
}

export type ArrivalCondition = 'day' | 'night';
export type TripStatus = 'planned' | 'flown';

/**
 * One flight leg is one Trip. A completed Trip always adds exactly one cycle.
 */
export interface FlightLeg {
  id: string;
  status: TripStatus;
  date: LocalDate;
  from: string;
  to: string;
  passengers: number;
  distanceNm: number;
  plannedHours: number;
  plannedFuelLb: number;
  planningFuelTotalLb: number;
  picId: string;
  arrival: ArrivalCondition;
  alternate?: string | undefined;
  alternateNm?: number | undefined;
  approaches?: number | undefined;
  holdingTracking?: boolean | undefined;
  qualifyingDayLanding?: boolean | undefined;
  qualifyingNightFullStopLanding?: boolean | undefined;
  departureTimeLocal?: LocalTime | undefined;
  arrivalTimeLocal?: LocalTime | undefined;
  groundTimeMinutes?: number | undefined;
  actualHours?: number | undefined;
  burnedFuelLb?: number | undefined;
  fuelCostUsd?: number | undefined;
  notes?: string | undefined;
}

export type Trip = FlightLeg;
export type Flight_Leg = FlightLeg;

export type DocumentCategory =
  | 'certificate'
  | 'insurance'
  | 'authorization'
  | 'check'
  | 'database'
  | 'program';

export interface Document {
  id: string;
  name: string;
  category: DocumentCategory;
  expiresOn?: LocalDate | undefined;
  /** Number of days before expiry when the record is labeled expiring. */
  warningDays: number;
  requiredForFlight: boolean;
}

export type PilotRole = 'chiefPilot' | 'pilot';
export type TrainingKind = 'initial' | 'recurrent' | 'initialOrRecurrent' | 'unspecified';

export interface TrainingRecord {
  id: string;
  kind: TrainingKind;
  completedOn?: LocalDate | undefined;
  /** A YYYY-MM value when an exact day is not available. */
  completedMonth?: string | undefined;
  notes?: string | undefined;
}

export interface CurrencyActivity {
  id: string;
  date: LocalDate;
  dayLandings: number;
  nightFullStopLandings: number;
  approaches: number;
  holdingProcedures: boolean;
  courseTracking: boolean;
}

export type Currency_Activity = CurrencyActivity;

export interface Pilot {
  id: string;
  name: string;
  role: PilotRole;
  certificateLevel?: 'ATP' | undefined;
  typeRatings: string[];
  training: TrainingRecord[];
  medicalExpiresOn?: LocalDate | undefined;
  annual61_58ValidThrough?: LocalDate | undefined;
  phenomType61_58ValidThrough?: LocalDate | undefined;
  activity: CurrencyActivity[];
}

export interface Settings {
  usableFuelLb: number;
  cruiseKts: number;
  burnLbPerHr: number;
  climbDescentHr: number;
  planningReserveMinutes: number;
  seats: number;
  hoursPerMonth: number;
  cyclesPerMonth: number;
  taxiFuelLb: number;
  contingencyPercent: number;
  defaultGroundTimeMinutes: number;
}

/** Alias for consumers using the settings name from the implementation plan. */
export type settings = Settings;

export interface AppState {
  version: 1;
  aircraft: Equipment;
  settings: Settings;
  squawks: Squawk[];
  maintenance: MaintenanceEvent[];
  trips: Trip[];
  consumables: Consumable[];
  documents: Document[];
  pilots: Pilot[];
}

export type App_State = AppState;

export type MaintenanceDueState = 'overdue' | 'dueSoon' | 'current';
export type MaintenanceLimit = 'date' | 'hours' | 'cycles';
export type DocumentDueState = 'compliant' | 'attention' | 'overdue';
export type SquawkBlockingState = 'clear' | 'caution' | 'grounded';
export type ReadinessStatus = 'grounded' | 'caution' | 'ready';
