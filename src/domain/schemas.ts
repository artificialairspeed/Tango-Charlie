import { z } from 'zod';

import { compareLocalDates, isLocalDate, isLocalTime } from './dates';
import type {
  AppState,
  Consumable,
  CurrencyActivity,
  Document,
  DowntimeWindow,
  Equipment,
  FlightLeg,
  MaintenanceCompletion,
  MaintenanceEvent,
  MaintenanceInterval,
  Pilot,
  Settings,
  Squawk,
  TrainingRecord,
} from './types';

const nonBlankString = z.string().trim().min(1, 'Required.');
const identifierSchema = nonBlankString.max(200);
const nonNegativeNumber = z.number().finite().min(0, 'Must be zero or greater.');
const positiveNumber = z.number().finite().positive('Must be greater than zero.');
const nonNegativeInteger = z.number().int().min(0, 'Must be zero or greater.');
const positiveInteger = z.number().int().positive('Must be greater than zero.');

export const localDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.')
  .refine(isLocalDate, 'Enter a valid calendar date.');

export const localTimeSchema = z
  .string()
  .regex(/^\d{2}:\d{2}$/, 'Use HH:mm.')
  .refine(isLocalTime, 'Enter a valid local time.');

const localMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM.');

export const equipmentSchema: z.ZodType<Equipment> = z
  .object({
    tail: nonBlankString.max(20),
    faaModel: nonBlankString.max(80),
    serial: nonBlankString.max(80),
    manufacturerYear: z.number().int().min(1903).max(9999),
    engineModel: nonBlankString.max(80),
    hours: nonNegativeNumber,
    cycles: nonNegativeInteger,
    location: nonBlankString.max(12),
  })
  .strict();

export const maintenanceIntervalSchema: z.ZodType<MaintenanceInterval> = z
  .object({
    months: positiveInteger.optional(),
    hours: positiveNumber.optional(),
    cycles: positiveInteger.optional(),
  })
  .strict()
  .refine(
    (interval) =>
      interval.months !== undefined ||
      interval.hours !== undefined ||
      interval.cycles !== undefined,
    'Enter at least one maintenance interval.',
  );

export const maintenanceCompletionSchema: z.ZodType<MaintenanceCompletion> = z
  .object({
    date: localDateSchema,
    hours: nonNegativeNumber,
    cycles: nonNegativeInteger,
  })
  .strict();

export const downtimeWindowSchema: z.ZodType<DowntimeWindow> = z
  .object({
    start: localDateSchema,
    end: localDateSchema,
    facility: nonBlankString.max(160),
  })
  .strict()
  .superRefine((window, context) => {
    if (compareLocalDates(window.start, window.end) > 0) {
      context.addIssue({
        code: 'custom',
        path: ['end'],
        message: 'Downtime must end on or after its start date.',
      });
    }
  });

export const maintenanceEventSchema: z.ZodType<MaintenanceEvent> = z
  .object({
    id: identifierSchema,
    title: nonBlankString.max(240),
    ata: z.string().trim().max(20).optional(),
    recurring: z.boolean(),
    interval: maintenanceIntervalSchema.optional(),
    last: maintenanceCompletionSchema.optional(),
    dueDate: localDateSchema.optional(),
    scheduled: downtimeWindowSchema.optional(),
    completedOn: localDateSchema.optional(),
  })
  .strict()
  .superRefine((event, context) => {
    if (event.recurring && !event.interval && !event.dueDate) {
      context.addIssue({
        code: 'custom',
        path: ['interval'],
        message: 'A recurring item needs an interval or an explicit due date.',
      });
    }

    if (
      event.last &&
      event.completedOn &&
      compareLocalDates(event.completedOn, event.last.date) < 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['completedOn'],
        message: 'Completion cannot be before the recorded last-completed date.',
      });
    }
  });

export const squawkSeveritySchema = z.enum(['grounding', 'major', 'minor']);
export const squawkStatusSchema = z.enum(['open', 'deferred', 'closed']);
export const melCategorySchema = z.enum(['A', 'B', 'C', 'D']);

export const squawkSchema: z.ZodType<Squawk> = z
  .object({
    id: identifierSchema,
    title: nonBlankString.max(240),
    description: z.string().trim().max(4000),
    ata: nonBlankString.max(20),
    severity: squawkSeveritySchema,
    status: squawkStatusSchema,
    reportedOn: localDateSchema,
    airworthy: z.boolean(),
    required: z.boolean(),
    grounding: z.boolean(),
    melCategory: melCategorySchema.optional(),
    deferredOn: localDateSchema.optional(),
    deadline: localDateSchema.optional(),
    deferralReason: z.string().trim().min(1).max(2000).optional(),
    closedOn: localDateSchema.optional(),
    correctiveAction: z.string().trim().min(1).max(4000).optional(),
  })
  .strict()
  .superRefine((squawk, context) => {
    const isGrounding = squawk.grounding || squawk.severity === 'grounding';

    if (squawk.status === 'deferred') {
      if (isGrounding) {
        context.addIssue({
          code: 'custom',
          path: ['status'],
          message: 'A grounding Squawk cannot be deferred.',
        });
      }
      if (!squawk.deferredOn) {
        context.addIssue({
          code: 'custom',
          path: ['deferredOn'],
          message: 'A deferred Squawk needs a deferral date.',
        });
      }
      if (!squawk.deadline) {
        context.addIssue({
          code: 'custom',
          path: ['deadline'],
          message: 'A deferred Squawk needs a user-entered repair deadline.',
        });
      }
      if (!squawk.deferralReason) {
        context.addIssue({
          code: 'custom',
          path: ['deferralReason'],
          message: 'A deferred Squawk needs a recorded deferral reason.',
        });
      }
      if (
        squawk.deferredOn &&
        squawk.deadline &&
        compareLocalDates(squawk.deadline, squawk.deferredOn) < 0
      ) {
        context.addIssue({
          code: 'custom',
          path: ['deadline'],
          message: 'The repair deadline cannot be before the deferral date.',
        });
      }
    }

    if (squawk.status === 'closed') {
      if (!squawk.closedOn) {
        context.addIssue({
          code: 'custom',
          path: ['closedOn'],
          message: 'A closed Squawk needs a closure date.',
        });
      }
      if (!squawk.correctiveAction) {
        context.addIssue({
          code: 'custom',
          path: ['correctiveAction'],
          message: 'A closed Squawk needs a corrective action.',
        });
      }
    }
  });

export const consumableSchema: z.ZodType<Consumable> = z
  .object({
    id: identifierSchema,
    name: nonBlankString.max(160),
    category: nonBlankString.max(100),
    quantity: nonNegativeNumber,
    unit: nonBlankString.max(32),
    minimum: nonNegativeNumber,
  })
  .strict();

export const flightLegSchema: z.ZodType<FlightLeg> = z
  .object({
    id: identifierSchema,
    status: z.enum(['planned', 'flown']),
    date: localDateSchema,
    from: nonBlankString.max(8),
    to: nonBlankString.max(8),
    passengers: nonNegativeInteger,
    distanceNm: nonNegativeNumber,
    plannedHours: nonNegativeNumber,
    plannedFuelLb: nonNegativeNumber,
    planningFuelTotalLb: nonNegativeNumber,
    picId: identifierSchema,
    arrival: z.enum(['day', 'night']),
    alternate: z.string().trim().min(1).max(8).optional(),
    alternateNm: nonNegativeNumber.optional(),
    approaches: nonNegativeInteger.optional(),
    holdingTracking: z.boolean().optional(),
    qualifyingDayLanding: z.boolean().optional(),
    qualifyingNightFullStopLanding: z.boolean().optional(),
    departureTimeLocal: localTimeSchema.optional(),
    arrivalTimeLocal: localTimeSchema.optional(),
    groundTimeMinutes: nonNegativeInteger.optional(),
    actualHours: nonNegativeNumber.optional(),
    burnedFuelLb: nonNegativeNumber.optional(),
    fuelCostUsd: nonNegativeNumber.optional(),
    notes: z.string().trim().max(4000).optional(),
  })
  .strict()
  .superRefine((trip, context) => {
    // Historical completed legs can predate actual-time, fuel, or cost capture. Their optional
    // fields remain unavailable rather than invalidating otherwise usable local flight records.
    if (
      (trip.alternate && trip.alternateNm === undefined) ||
      (!trip.alternate && trip.alternateNm !== undefined)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['alternateNm'],
        message: 'An alternate airport and its distance must be recorded together.',
      });
    }
  });

export const documentCategorySchema = z.enum([
  'certificate',
  'insurance',
  'authorization',
  'check',
  'database',
  'program',
]);

export const documentSchema: z.ZodType<Document> = z
  .object({
    id: identifierSchema,
    name: nonBlankString.max(240),
    category: documentCategorySchema,
    expiresOn: localDateSchema.optional(),
    warningDays: nonNegativeInteger,
    requiredForFlight: z.boolean(),
  })
  .strict();

export const trainingRecordSchema: z.ZodType<TrainingRecord> = z
  .object({
    id: identifierSchema,
    kind: z.enum(['initial', 'recurrent', 'initialOrRecurrent', 'unspecified']),
    completedOn: localDateSchema.optional(),
    completedMonth: localMonthSchema.optional(),
    notes: z.string().trim().max(4000).optional(),
  })
  .strict()
  .refine(
    (record) => record.completedOn !== undefined || record.completedMonth !== undefined,
    'A training record needs a completion date or completion month.',
  );

export const currencyActivitySchema: z.ZodType<CurrencyActivity> = z
  .object({
    id: identifierSchema,
    date: localDateSchema,
    dayLandings: nonNegativeInteger,
    nightFullStopLandings: nonNegativeInteger,
    approaches: nonNegativeInteger,
    holdingProcedures: z.boolean(),
    courseTracking: z.boolean(),
  })
  .strict();

export const pilotSchema: z.ZodType<Pilot> = z
  .object({
    id: identifierSchema,
    name: nonBlankString.max(160),
    role: z.enum(['chiefPilot', 'pilot']),
    certificateLevel: z.literal('ATP').optional(),
    typeRatings: z.array(nonBlankString.max(120)),
    training: z.array(trainingRecordSchema),
    medicalExpiresOn: localDateSchema.optional(),
    annual61_58ValidThrough: localDateSchema.optional(),
    phenomType61_58ValidThrough: localDateSchema.optional(),
    activity: z.array(currencyActivitySchema),
  })
  .strict();

export const settingsSchema: z.ZodType<Settings> = z
  .object({
    usableFuelLb: positiveNumber,
    cruiseKts: positiveNumber,
    burnLbPerHr: positiveNumber,
    climbDescentHr: nonNegativeNumber,
    planningReserveMinutes: nonNegativeNumber,
    seats: positiveInteger,
    hoursPerMonth: positiveNumber,
    cyclesPerMonth: positiveNumber,
    taxiFuelLb: nonNegativeNumber,
    contingencyPercent: nonNegativeNumber.max(100),
    defaultGroundTimeMinutes: nonNegativeInteger,
  })
  .strict();

export const appStateSchema: z.ZodType<AppState> = z
  .object({
    version: z.literal(1),
    aircraft: equipmentSchema,
    settings: settingsSchema,
    squawks: z.array(squawkSchema),
    maintenance: z.array(maintenanceEventSchema),
    trips: z.array(flightLegSchema),
    consumables: z.array(consumableSchema),
    documents: z.array(documentSchema),
    pilots: z.array(pilotSchema),
  })
  .strict();

export const squawkFormSchema = z
  .object({
    title: nonBlankString.max(240),
    description: z.string().trim().max(4000),
    ata: nonBlankString.max(20),
    severity: squawkSeveritySchema,
    reportedOn: localDateSchema,
    airworthy: z.boolean(),
    required: z.boolean(),
    grounding: z.boolean(),
  })
  .strict();

export const deferralFormSchema = z
  .object({
    deferredOn: localDateSchema,
    deadline: localDateSchema,
    deferralReason: z.string().trim().min(1).max(2000),
    melCategory: melCategorySchema.optional(),
  })
  .strict()
  .superRefine((deferral, context) => {
    if (compareLocalDates(deferral.deadline, deferral.deferredOn) < 0) {
      context.addIssue({
        code: 'custom',
        path: ['deadline'],
        message: 'The repair deadline cannot be before the deferral date.',
      });
    }
  });

export const closeSquawkFormSchema = z
  .object({
    closedOn: localDateSchema,
    correctiveAction: z.string().trim().min(1).max(4000),
  })
  .strict();

export const maintenanceEventFormSchema = z
  .object({
    title: nonBlankString.max(240),
    ata: z.string().trim().max(20).optional(),
    recurring: z.boolean(),
    interval: maintenanceIntervalSchema.optional(),
    last: maintenanceCompletionSchema.optional(),
    dueDate: localDateSchema.optional(),
    scheduled: downtimeWindowSchema.optional(),
  })
  .strict();

export const maintenanceCompletionFormSchema = z
  .object({
    completedOn: localDateSchema,
  })
  .strict();

export const tripFormSchema = z
  .object({
    date: localDateSchema,
    from: nonBlankString.max(8),
    to: nonBlankString.max(8),
    passengers: nonNegativeInteger,
    distanceNm: nonNegativeNumber,
    plannedHours: nonNegativeNumber,
    plannedFuelLb: nonNegativeNumber,
    planningFuelTotalLb: nonNegativeNumber,
    picId: identifierSchema,
    arrival: z.enum(['day', 'night']),
    alternate: z.string().trim().min(1).max(8).optional(),
    alternateNm: nonNegativeNumber.optional(),
    approaches: nonNegativeInteger.optional(),
    holdingTracking: z.boolean().optional(),
    qualifyingDayLanding: z.boolean().optional(),
    qualifyingNightFullStopLanding: z.boolean().optional(),
    departureTimeLocal: localTimeSchema.optional(),
    arrivalTimeLocal: localTimeSchema.optional(),
    groundTimeMinutes: nonNegativeInteger.optional(),
    notes: z.string().trim().max(4000).optional(),
  })
  .strict();

export const tripCompletionFormSchema = z
  .object({
    actualHours: nonNegativeNumber,
    burnedFuelLb: nonNegativeNumber,
    fuelCostUsd: nonNegativeNumber,
    notes: z.string().trim().max(4000).optional(),
    qualifyingDayLanding: z.boolean().optional(),
    qualifyingNightFullStopLanding: z.boolean().optional(),
    approaches: nonNegativeInteger.optional(),
    holdingTracking: z.boolean().optional(),
  })
  .strict();

export const consumableFormSchema = z
  .object({
    name: nonBlankString.max(160),
    category: nonBlankString.max(100),
    quantity: nonNegativeNumber,
    unit: nonBlankString.max(32),
    minimum: nonNegativeNumber,
  })
  .strict();

export const documentFormSchema = z
  .object({
    name: nonBlankString.max(240),
    category: documentCategorySchema,
    expiresOn: localDateSchema.optional(),
    warningDays: nonNegativeInteger,
    requiredForFlight: z.boolean(),
  })
  .strict();

export const documentRenewalFormSchema = z
  .object({
    expiresOn: localDateSchema,
  })
  .strict();

export const pilotQualificationProfileSchema = z
  .object({
    name: nonBlankString.max(160),
    role: z.enum(['chiefPilot', 'pilot']),
    certificateLevel: z.literal('ATP').optional(),
    typeRatings: z.array(nonBlankString.max(120)),
    medicalExpiresOn: localDateSchema.optional(),
    annual61_58ValidThrough: localDateSchema.optional(),
    phenomType61_58ValidThrough: localDateSchema.optional(),
  })
  .strict();

export const pilotFormSchema = pilotQualificationProfileSchema.extend({
  training: z.array(trainingRecordSchema),
});

export const currencyActivityFormSchema = z
  .object({
    date: localDateSchema,
    dayLandings: nonNegativeInteger,
    nightFullStopLandings: nonNegativeInteger,
    approaches: nonNegativeInteger,
    holdingProcedures: z.boolean(),
    courseTracking: z.boolean(),
  })
  .strict();

export const reducerActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('replaceState'), payload: appStateSchema }).strict(),
  z.object({ type: z.literal('resetToSeed') }).strict(),
  z.object({ type: z.literal('updateEquipment'), payload: equipmentSchema }).strict(),
  z.object({ type: z.literal('updateSettings'), payload: settingsSchema }).strict(),
  z.object({ type: z.literal('createSquawk'), payload: squawkSchema }).strict(),
  z.object({ type: z.literal('updateSquawk'), payload: squawkSchema }).strict(),
  z
    .object({
      type: z.literal('recordDeferral'),
      payload: z
        .object({ id: identifierSchema, deferral: deferralFormSchema })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal('closeSquawk'),
      payload: z
        .object({ id: identifierSchema, closure: closeSquawkFormSchema })
        .strict(),
    })
    .strict(),
  z
    .object({ type: z.literal('createMaintenance'), payload: maintenanceEventSchema })
    .strict(),
  z
    .object({ type: z.literal('updateMaintenance'), payload: maintenanceEventSchema })
    .strict(),
  z
    .object({
      type: z.literal('completeMaintenance'),
      payload: z
        .object({ id: identifierSchema, completion: maintenanceCompletionFormSchema })
        .strict(),
    })
    .strict(),
  z.object({ type: z.literal('createTrip'), payload: flightLegSchema }).strict(),
  z.object({ type: z.literal('updateTrip'), payload: flightLegSchema }).strict(),
  z
    .object({
      type: z.literal('completeTrip'),
      payload: z
        .object({ id: identifierSchema, completion: tripCompletionFormSchema })
        .strict(),
    })
    .strict(),
  z.object({ type: z.literal('createConsumable'), payload: consumableSchema }).strict(),
  z.object({ type: z.literal('updateConsumable'), payload: consumableSchema }).strict(),
  z.object({ type: z.literal('createDocument'), payload: documentSchema }).strict(),
  z.object({ type: z.literal('updateDocument'), payload: documentSchema }).strict(),
  z
    .object({
      type: z.literal('renewDocument'),
      payload: z
        .object({ id: identifierSchema, renewal: documentRenewalFormSchema })
        .strict(),
    })
    .strict(),
  z.object({ type: z.literal('createPilot'), payload: pilotSchema }).strict(),
  z.object({ type: z.literal('updatePilot'), payload: pilotSchema }).strict(),
  z
    .object({
      type: z.literal('updateQualificationProfile'),
      payload: z
        .object({ id: identifierSchema, profile: pilotQualificationProfileSchema })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal('createTrainingRecord'),
      payload: z
        .object({ id: identifierSchema, record: trainingRecordSchema })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal('updateTrainingRecord'),
      payload: z
        .object({ id: identifierSchema, record: trainingRecordSchema })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal('logCurrencyActivity'),
      payload: z
        .object({ id: identifierSchema, activity: currencyActivitySchema })
        .strict(),
    })
    .strict(),
]);

export type SquawkFormValues = z.infer<typeof squawkFormSchema>;
export type DeferralFormValues = z.infer<typeof deferralFormSchema>;
export type CloseSquawkFormValues = z.infer<typeof closeSquawkFormSchema>;
export type MaintenanceEventFormValues = z.infer<typeof maintenanceEventFormSchema>;
export type MaintenanceCompletionFormValues = z.infer<
  typeof maintenanceCompletionFormSchema
>;
export type TripFormValues = z.infer<typeof tripFormSchema>;
export type TripCompletionFormValues = z.infer<typeof tripCompletionFormSchema>;
export type ConsumableFormValues = z.infer<typeof consumableFormSchema>;
export type DocumentFormValues = z.infer<typeof documentFormSchema>;
export type DocumentRenewalFormValues = z.infer<typeof documentRenewalFormSchema>;
export type PilotQualificationProfileValues = z.infer<
  typeof pilotQualificationProfileSchema
>;
export type PilotFormValues = z.infer<typeof pilotFormSchema>;
export type CurrencyActivityFormValues = z.infer<typeof currencyActivityFormSchema>;
export type ReducerAction = z.infer<typeof reducerActionSchema>;
export type ReducerActionPayload = ReducerAction;
