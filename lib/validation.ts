import { z } from "zod";
import { feelingTags, scales } from "./feelings";
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    "日期无效",
  );
const n = z.number().finite().min(0).max(100000),
  opt = n.nullable();
export const mode = z.enum(["cycle", "double", "transit", "yamato", "rest"]);
export const food = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().positive().max(100000),
  unit: z.string().min(1).max(20),
  basis: z.string().max(200),
  source: z.string().max(200),
  kcal: n,
  protein: opt,
  fat: opt,
  carbs: opt,
});
export const mealSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);
export const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const mealTime = z.object({ time: clockTime, source: z.enum(["manual", "recorded", "exif", "upload"]) });
export const entry = food.extend({
  meal: mealSchema,
  mealTime: mealTime.optional(),
  mealGroup: z.string().min(1).max(100).optional(),
  note: z.string().max(1000).optional(),
  templateKey: z.string().optional(),
});
const snapshot = z.object({
  weight: z.number().min(30).max(400),
  height: z.number().min(100).max(250),
  age: z.number().min(18).max(120),
  sex: z.enum(["male", "female"]),
  correction: z.number().min(-200).max(200),
  model: z.string(),
});
export const reviewSchema = z.object({
  id: z.string().min(1).max(100),
  week: date,
  generatedAt: z.string(),
  sourceHash: z.string(),
  kind: z.enum(["summary", "ai"]),
  title: z.string().min(1).max(200),
  sections: z
    .array(
      z.object({
        title: z.string().min(1).max(100),
        text: z.string().min(1).max(10000),
      }),
    )
    .min(1)
    .max(10),
});
// Only measurements from this ride or this traversal; absent keys are unknown.
export const rideTraining = z.object({
  departure: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  temperatureC: z.number().finite().optional(),
  averageHr: n.positive().optional(),
  enteredZ4: z.boolean().optional(),
  relativeEffort: n.optional(),
  intent: z.enum(["easy", "pushed"]).optional(),
  segment: z.object({
    name: z.literal("バーミヤンから関大前"),
    movingSeconds: n.positive().optional(), distanceM: n.positive().optional(), ascentM: n.optional(),
    averageHr: n.positive().optional(), cadence: n.optional(),
    modelWatts: n.positive().optional(), ef: n.positive().optional(),
  }).optional(),
});
export const rideResult = z.object({
  distanceKm: opt,
  minutes: opt,
  ascentM: opt,
  activeKcal: opt,
  deviceSource: z.enum(["power-meter", "verified-device"]).optional(),
  descentM: n.optional(),
  startElevationM: z.number().min(-500).max(9000).optional(),
  endElevationM: z.number().min(-500).max(9000).optional(),
  route: z.enum(["home-school", "school-home"]).optional(),
  training: rideTraining.optional(),
  description: z.string().trim().min(1).max(1000),
});
const ride = z
  .object({
    deleting: z.boolean().optional(),
    id: z.string().uuid(),
    text: z.string(),
    imageSet: z.string().uuid(),
    imageCount: z.number().int().nonnegative(),
    imageBatches: z
      .array(
        z.object({
          set: z.string().uuid(),
          count: z.number().int().positive(),
        }),
      )
      .optional(),
    result: rideResult.nullable(),
    estimate: z.object({ version: z.string(), kcal: opt, elevationSource: z.string() }).optional(),
  })
  .refine(
    (r) =>
      !r.imageBatches ||
      r.imageBatches.reduce((n, b) => n + b.count, 0) === r.imageCount,
    "骑行截图数量不一致",
  );
const dailyReview = reviewSchema
  .omit({ week: true, kind: true })
  .extend({ day: date });
export const dailyReviewRequest = dailyReview.omit({ generatedAt: true });
export const daySchema = z.object({
  date,
  mode,
  rides: z.array(ride).optional(),
  branch: z.enum(["fish", "pork"]).optional(),
  historicalIntake: n.nullable().optional(),
  entries: z.array(entry).max(200),
  complete: z.boolean(),
  activity: z.object({
    cycling: n.nullable(),
    workHours: z.number().min(0).max(24).nullable(),
    extra: n,
  }),
  note: z.string().max(3000),
  sleep: z.number().min(0).max(24).nullable(),
  feeling: z.union([
    z.string().max(100),
    z.object({
      精力: z.enum(scales.精力),
      饥饿感: z.enum(scales.饥饿感),
      身体恢复: z.enum(scales.身体恢复),
      心情: z.enum(scales.心情),
      压力: z.enum(scales.压力),
      其他感受: z.array(z.enum(feelingTags)).max(feelingTags.length),
      原记录: z.string().max(100),
    }).partial().strict(),
  ]),
  snapshot,
  updatedAt: z.string(),
});
export const deficitKcal = z.number().int().nonnegative().max(100000);
export const activityGoals = z.object({
  cycle: deficitKcal.nullable(), double: deficitKcal.nullable(), transit: deficitKcal.nullable(),
  yamato: deficitKcal.nullable(), rest: deficitKcal.nullable(),
});
export const deficitWeek = z.array(deficitKcal.nullable()).length(7);
export const stateSchema = z.object({
  plans: z.object({ activities: z.record(date, activityGoals).optional(), weeks: z.record(date, deficitWeek), dates: z.record(date, deficitKcal) }).optional(),
  profile: z.object({
    height: z.number().min(100).max(250),
    age: z.number().min(18).max(120),
    sex: z.enum(["male", "female"]),
    initialWeight: z.number().min(30).max(400),
    startDate: date,
    target: z.number().min(30).max(300),
    schedule: z.array(mode).length(7),
    calibration: z.boolean(),
  }),
  days: z
    .record(daySchema)
    .refine(
      (ds) => Object.entries(ds).every(([key, d]) => key === d.date),
      "记录日期不一致",
    ),
  weights: z
    .array(
      z.object({
        id: z.string(),
        date,
        kg: z.number().min(30).max(400),
        note: z.string().max(500),
      }),
    )
    .refine(
      (ws) => new Set(ws.map((w) => w.date)).size === ws.length,
      "同一天仅保留一次体重",
    ),
  foods: z.array(food),
  meals: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1).max(120),
      entries: z.array(entry),
    }),
  ),
  reviews: z.array(reviewSchema),
  dailyReviews: z.array(dailyReview).optional(),
});
export const backupSchema = z.union([
  z.object({
    format: z.literal("daily-balance-backup"),
    version: z.literal(2),
    exportedAt: z.string(),
    state: stateSchema,
  }),
  z.object({ revision: z.number().int().min(0), state: stateSchema }),
]);
export const reviewRequest = z.object({
  week: date,
  id: z.string().min(1).max(100),
  sourceHash: z.string().optional(),
  title: z.string().min(1).max(200).optional(),
  sections: reviewSchema.shape.sections.optional(),
});

export const photoResult = z.object({
  id: z.string().uuid(),
  items: z
    .array(
      food.omit({ id: true }).extend({
        basis: z.string().trim().max(200).default(""),
        source: z.string().trim().min(1).max(200),
        method: z.enum(["label", "lookup", "estimate"]),
        note: z.string().trim().max(1000).optional(),
      }),
    )
    .min(1)
    .max(50),
});
