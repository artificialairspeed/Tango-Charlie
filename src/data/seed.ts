import { addLocalDays, addLocalMonths } from '../domain/dates';
import { estimateTrip } from '../domain/trips';
import type {
  AppState,
  Consumable,
  Document,
  Equipment,
  FlightLeg,
  LocalDate,
  MaintenanceEvent,
  Pilot,
  Settings,
  Squawk,
} from '../domain/types';
import { createEditablePlanningAssumptions } from './reference';

/** A deliberately fixed anchor makes every generated seed record reproducible. */
export const SEED_ANCHOR_DATE: LocalDate = '2026-12-28';

function onSeedDay(dayOffset: number): LocalDate {
  return addLocalDays(SEED_ANCHOR_DATE, dayOffset);
}

function roundPlanningValue(value: number): number {
  return Math.round(value * 100) / 100;
}

export const APPROVED_AIRCRAFT_IDENTITY = {
  tail: 'N648ME',
  faaModel: 'EMB-505',
  serial: '50500425',
  manufacturerYear: 2017,
  engineModel: 'PW535E',
} as const satisfies Pick<
  Equipment,
  'tail' | 'faaModel' | 'serial' | 'manufacturerYear' | 'engineModel'
>;

function createSeedAircraft(): Equipment {
  return {
    ...APPROVED_AIRCRAFT_IDENTITY,
    hours: 1788.4,
    cycles: 1492,
    location: 'KTCL',
  };
}

function createSeedMaintenance(aircraft: Equipment): MaintenanceEvent[] {
  const calendarInspectionDue = onSeedDay(18);
  const sixtyMonthDue = addLocalMonths(SEED_ANCHOR_DATE, 8);
  const oneTwentyMonthDue = addLocalMonths(SEED_ANCHOR_DATE, 9);
  const overdueInspectionDue = onSeedDay(-4);
  const databaseRefreshDue = onSeedDay(5);

  return [
    {
      id: 'maintenance-calendar-inspection',
      title: 'Calendar inspection',
      ata: '05',
      recurring: true,
      interval: { months: 12 },
      last: {
        date: addLocalMonths(calendarInspectionDue, -12),
        hours: aircraft.hours - 350,
        cycles: aircraft.cycles - 270,
      },
    },
    {
      id: 'maintenance-engine-hot-section-planning',
      title: 'Engine hot-section inspection',
      ata: '72',
      recurring: true,
      interval: { hours: 2500 },
      last: {
        date: onSeedDay(-30),
        hours: 0,
        cycles: aircraft.cycles - 390,
      },
    },
    {
      id: 'maintenance-sixty-month-planning',
      title: '60-month inspection',
      ata: '05',
      recurring: true,
      interval: { months: 60 },
      last: {
        date: addLocalMonths(sixtyMonthDue, -60),
        hours: aircraft.hours - 980,
        cycles: aircraft.cycles - 760,
      },
      scheduled: {
        start: onSeedDay(25),
        end: onSeedDay(29),
        facility: 'Scheduled maintenance facility',
      },
    },
    {
      id: 'maintenance-120-month-planning',
      title: '120-month inspection',
      ata: '05',
      recurring: true,
      interval: { months: 120 },
      last: {
        date: addLocalMonths(oneTwentyMonthDue, -120),
        hours: aircraft.hours - 1500,
        cycles: aircraft.cycles - 1200,
      },
    },
    {
      id: 'maintenance-overdue-planning-event',
      title: 'Overdue inspection',
      ata: '34',
      recurring: true,
      interval: { months: 24 },
      last: {
        date: addLocalMonths(overdueInspectionDue, -24),
        hours: aircraft.hours - 620,
        cycles: aircraft.cycles - 480,
      },
    },
    {
      id: 'maintenance-navigation-database-refresh',
      title: 'Navigation database refresh',
      ata: '34',
      recurring: true,
      interval: { months: 1 },
      last: {
        date: addLocalMonths(databaseRefreshDue, -1),
        hours: aircraft.hours - 20,
        cycles: aircraft.cycles - 15,
      },
    },
  ];
}

function createSeedSquawks(): Squawk[] {
  return [
    {
      id: 'squawk-open-generator-fault',
      title: 'Generator fault annunciation',
      description: 'Generator fault annunciation during startup.',
      ata: '24',
      severity: 'grounding',
      status: 'open',
      reportedOn: onSeedDay(-2),
      airworthy: false,
      required: true,
      grounding: true,
    },
    {
      id: 'squawk-deferred-cabin-light',
      title: 'Cabin reading-light discrepancy',
      description: 'Cabin reading light inoperative.',
      ata: '33',
      severity: 'minor',
      status: 'deferred',
      reportedOn: onSeedDay(-8),
      airworthy: true,
      required: false,
      grounding: false,
      melCategory: 'C',
      deferredOn: onSeedDay(-6),
      deadline: onSeedDay(12),
      deferralReason: 'Cabin reading light inoperative.',
    },
    {
      id: 'squawk-closed-avionics-message',
      title: 'Avionics display message',
      description: 'Avionics display message.',
      ata: '34',
      severity: 'minor',
      status: 'closed',
      reportedOn: onSeedDay(-21),
      airworthy: true,
      required: false,
      grounding: false,
      closedOn: onSeedDay(-18),
      correctiveAction: 'Functional check completed.',
    },
  ];
}

function createSeedConsumables(): Consumable[] {
  return [
    {
      id: 'consumable-engine-oil',
      name: 'Engine oil',
      category: 'Engine service',
      quantity: 2,
      unit: 'qt',
      minimum: 4,
    },
    {
      id: 'consumable-oxygen',
      name: 'Portable oxygen cylinder',
      category: 'Safety equipment',
      quantity: 1,
      unit: 'cylinder',
      minimum: 1,
    },
    {
      id: 'consumable-lavatory-fluid',
      name: 'Lavatory fluid',
      category: 'Cabin service',
      quantity: 3,
      unit: 'gal',
      minimum: 2,
    },
    {
      id: 'consumable-catering-water',
      name: 'Bottled water',
      category: 'Cabin catering',
      quantity: 18,
      unit: 'bottles',
      minimum: 12,
    },
    {
      id: 'consumable-catering-snacks',
      name: 'Cabin snacks',
      category: 'Cabin catering',
      quantity: 4,
      unit: 'servings',
      minimum: 8,
    },
  ];
}

function createSeedDocuments(): Document[] {
  return [
    {
      id: 'document-registration',
      name: 'Aircraft registration',
      category: 'certificate',
      expiresOn: onSeedDay(550),
      warningDays: 30,
      requiredForFlight: true,
    },
    {
      id: 'document-airworthiness',
      name: 'Airworthiness certificate',
      category: 'certificate',
      warningDays: 30,
      requiredForFlight: true,
    },
    {
      id: 'document-insurance',
      name: 'Insurance certificate',
      category: 'insurance',
      expiresOn: onSeedDay(22),
      warningDays: 30,
      requiredForFlight: false,
    },
    {
      id: 'document-rvsm',
      name: 'RVSM authorization',
      category: 'authorization',
      expiresOn: onSeedDay(190),
      warningDays: 30,
      requiredForFlight: false,
    },
    {
      id: 'document-altimeter-static',
      name: 'Altimeter/static-system check',
      category: 'check',
      expiresOn: onSeedDay(18),
      warningDays: 30,
      requiredForFlight: false,
    },
    {
      id: 'document-transponder',
      name: 'Transponder check',
      category: 'check',
      expiresOn: onSeedDay(145),
      warningDays: 30,
      requiredForFlight: false,
    },
    {
      id: 'document-elt',
      name: 'ELT inspection',
      category: 'check',
      expiresOn: onSeedDay(-2),
      warningDays: 30,
      requiredForFlight: false,
    },
    {
      id: 'document-navigation-db',
      name: 'Navigation database subscription',
      category: 'database',
      expiresOn: onSeedDay(5),
      warningDays: 7,
      requiredForFlight: false,
    },
    {
      id: 'document-chart-db',
      name: 'Chart database subscription',
      category: 'database',
      expiresOn: onSeedDay(-1),
      warningDays: 7,
      requiredForFlight: false,
    },
    {
      id: 'document-engine-program',
      name: 'Engine program record',
      category: 'program',
      expiresOn: onSeedDay(120),
      warningDays: 30,
      requiredForFlight: false,
    },
    {
      id: 'document-mel-loa',
      name: 'MEL Letter of Authorization',
      category: 'authorization',
      warningDays: 30,
      requiredForFlight: false,
    },
  ];
}

function createSeedPilots(): Pilot[] {
  return [
    {
      id: 'pilot-tyler-chapman',
      name: 'Tyler Chapman',
      role: 'chiefPilot',
      certificateLevel: 'ATP',
      typeRatings: ['EMB-505'],
      training: [
        {
          id: 'training-tyler-december-2026',
          kind: 'initialOrRecurrent',
          completedMonth: '2026-12',
        },
      ],
      activity: [
        {
          id: 'currency-tyler-day-instrument',
          date: onSeedDay(-63),
          dayLandings: 1,
          nightFullStopLandings: 0,
          approaches: 3,
          holdingProcedures: true,
          courseTracking: false,
        },
        {
          id: 'currency-tyler-night-instrument',
          date: onSeedDay(-20),
          dayLandings: 2,
          nightFullStopLandings: 1,
          approaches: 3,
          holdingProcedures: false,
          courseTracking: true,
        },
      ],
    },
    {
      id: 'pilot-glyn-mcmanus',
      name: 'Glyn McManus',
      role: 'pilot',
      certificateLevel: 'ATP',
      typeRatings: ['EMB-505'],
      training: [
        {
          id: 'training-glyn-october-2026',
          kind: 'recurrent',
          completedMonth: '2026-10',
        },
      ],
      activity: [],
    },
  ];
}

function createTripPlan(distanceNm: number, settings: Settings, alternateNm?: number) {
  const estimate = estimateTrip(distanceNm, settings, alternateNm ?? 0);
  return {
    distanceNm,
    plannedHours: roundPlanningValue(estimate.hours),
    plannedFuelLb: roundPlanningValue(estimate.tripFuelLb),
    planningFuelTotalLb: roundPlanningValue(estimate.planningFuelTotalLb),
  };
}

function createSeedTrips(settings: Settings): FlightLeg[] {
  const tclToCdr = createTripPlan(161.33, settings);
  const okcToDal = createTripPlan(157.2, settings);

  return [
    {
      id: 'trip-flown-ktcl-kcdr',
      status: 'flown',
      date: onSeedDay(-38),
      from: 'KTCL',
      to: 'KCDR',
      passengers: 3,
      ...tclToCdr,
      picId: 'pilot-tyler-chapman',
      arrival: 'day',
      departureTimeLocal: '09:20',
      arrivalTimeLocal: '10:02',
      groundTimeMinutes: 55,
      qualifyingDayLanding: true,
      actualHours: 0.7,
      burnedFuelLb: 810,
      fuelCostUsd: 4293,
    },
    {
      id: 'trip-flown-kcdr-ktcl',
      status: 'flown',
      date: onSeedDay(-16),
      from: 'KCDR',
      to: 'KTCL',
      passengers: 2,
      ...tclToCdr,
      picId: 'pilot-tyler-chapman',
      arrival: 'night',
      departureTimeLocal: '18:10',
      arrivalTimeLocal: '18:52',
      groundTimeMinutes: 45,
      qualifyingNightFullStopLanding: true,
      actualHours: 0.72,
      burnedFuelLb: 830,
      fuelCostUsd: 4399,
    },
    {
      id: 'trip-planned-kokc-kdal',
      status: 'planned',
      date: onSeedDay(30),
      from: 'KOKC',
      to: 'KDAL',
      passengers: 3,
      ...okcToDal,
      picId: 'pilot-tyler-chapman',
      arrival: 'day',
      departureTimeLocal: '10:00',
      groundTimeMinutes: 60,
    },
  ];
}

/** Returns a fresh, deterministic AppState without reading the live clock. */
export function createSeedState(): AppState {
  const aircraft = createSeedAircraft();
  const settings = createEditablePlanningAssumptions();

  return {
    version: 1,
    aircraft,
    settings,
    squawks: createSeedSquawks(),
    maintenance: createSeedMaintenance(aircraft),
    trips: createSeedTrips(settings),
    consumables: createSeedConsumables(),
    documents: createSeedDocuments(),
    pilots: createSeedPilots(),
  };
}

export const createSeedData = createSeedState;
