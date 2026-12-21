import { z } from "zod";
import { feelingTags, scales } from "./feelings";
import { EXTRA_KEYS, PFC_LABELS } from "./nutrients";
import { normalizeUnit } from "./kitchen";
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
export const extra = z.record(z.enum(EXTRA_KEYS), n);
const nutrientKey = z.string().max(20);
const nutrition = z.object({
  kcal: n,
  protein: opt,
  fat: opt,
  carbs: opt,
  extra: extra.optional(),
  incomplete: z.array(nutrientKey).max(EXTRA_KEYS.length + Object.keys(PFC_LABELS).length).optional(),
});
/** Every stored unit passes here, whichever path (form, recognition, import) wrote it. */
const unitName = z.string().trim().min(1).max(20).transform(normalizeUnit);
export const unitConversion = z.object({ unit: unitName, amount: z.number().positive().max(100000), of: unitName });
export const origin = z.enum(["自制", "食堂", "餐厅", "便利店", "超市熟食", "其他"]);
export const take = z.object({
  batch: z.string().min(1).max(100),
  mode: z.enum(["portion", "gram", "whole", "remain", "all"]),
  value: z.number().finite().min(0).max(100000),
  share: z.number().finite().positive().max(1.000001),
  at: z.string().min(10).max(40),
});
export const component = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  foodId: z.string().max(100).optional(),
  temp: z.boolean().optional(),
  quantity: z.number().positive().max(100000),
  unit: unitName,
  used: z.number().min(0).max(1).optional(),
  base: nutrition.extend({ quantity: z.number().positive().max(100000), unit: unitName }),
  units: z.array(unitConversion).max(20).optional(),
  amountSource: z.enum(["weighed", "entered", "package", "official", "ai"]).optional(),
  nutritionSource: z.enum(["label", "library", "official", "database", "ai"]).optional(),
  take: take.optional(),
  note: z.string().max(1000).optional(),
  inferred: z.boolean().optional(),
  edited: z.boolean().optional(),
  rawMaterials: z.string().max(3000).optional(),
});
/** A cover picture: a fresh UUID, or `<library job UUID>-<photo index>` for a thumbnail uploaded with the job. */
export const coverId = z.string().regex(/^[0-9a-f-]{36}(-\d{1,2})?$/);
export const recognition = z.object({
  method: z.enum(["label", "lookup", "estimate"]),
  evidence: z.string().max(2000).optional(),
  userEdited: z.boolean().optional(),
});
const foodCore = nutrition.extend({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().positive().max(100000),
  unit: unitName,
  basis: z.string().max(200),
  source: z.string().max(200),
  origin: origin.optional(),
});
export const food = foodCore.extend({
  kind: z.enum(["ingredient", "dish"]).optional(),
  brand: z.string().max(120).optional(),
  units: z.array(unitConversion).max(20).optional(),
  rawState: z.enum(["生", "熟"]).optional(),
  prep: z.string().max(40).optional(),
  cooking: z.string().max(40).optional(),
  processing: z.string().max(40).optional(),
  rawMaterials: z.string().max(3000).optional(),
  note: z.string().max(1000).optional(),
  sourcePhotos: z.string().max(100).optional(),
  evidence: z.string().max(2000).optional(),
  components: z.array(component).max(100).optional(),
  method: z.enum(["label", "lookup", "estimate"]).optional(),
  cover: coverId.optional(),
  starred: z.literal(true).optional(),
  group: z.string().trim().min(1).max(30).optional(),
  recipe: z
    .object({
      components: z.array(component).max(100),
      portions: z.number().positive().max(1000).nullable(),
      weight: z.number().positive().max(100000).nullable(),
    })
    .optional(),
});
export const batch = nutrition.extend({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  date,
  createdAt: z.string().max(40),
  origin: origin.optional(),
  recipeId: z.string().max(100).optional(),
  cover: coverId.optional(),
  components: z.array(component).max(100),
  portions: z.number().positive().max(1000).nullable(),
  weight: z.number().positive().max(100000).nullable(),
  events: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ id: z.string().min(1).max(100), at: z.string().max(40), kind: z.literal("calibrate"), weight: z.number().positive().max(100000) }),
        z.object({ id: z.string().min(1).max(100), at: z.string().max(40), kind: z.enum(["discard", "share"]), take, note: z.string().max(500).optional() }),
      ]),
    )
    .max(500),
  note: z.string().max(1000).optional(),
  revisions: z
    .array(
      z.object({
        at: z.string().max(40),
        before: z.object({
          name: z.string().max(120),
          components: z.array(component).max(100),
          portions: z.number().positive().max(1000).nullable(),
          weight: z.number().positive().max(100000).nullable(),
          kcal: n,
          protein: opt,
          fat: opt,
          carbs: opt,
        }),
        days: z.array(z.object({ date, before: z.number().finite(), after: z.number().finite() })).max(400),
      }),
    )
    .max(50)
    .optional(),
});
export const mealSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);
export const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const mealTime = z.object({ time: clockTime, source: z.enum(["manual", "recorded", "exif", "upload"]) });
export const entry = foodCore.extend({
  meal: mealSchema,
  foodId: z.string().max(100).optional(),
  cover: coverId.optional(),
  components: z.array(component).max(100).optional(),
  take: take.optional(),
  recognition: recognition.optional(),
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
  batches: z.array(batch).optional(),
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

// Placeholders hide missing evidence instead of describing food; they are never accepted as lines.
const PLACEHOLDER = /未明确|未知食材|未知成分|热量补差|补差|其他成分|未识别/;
const agentBase = z.object({
  quantity: z.number().positive().max(100000),
  unit: unitName,
  kcal: n,
  protein: opt,
  fat: opt,
  carbs: opt,
  extra: extra.optional(),
});
/** One ingredient line as the recognition agent reports it. */
export const agentComponent = z.object({
  name: z.string().trim().min(1).max(120).refine((v) => !PLACEHOLDER.test(v), "食材名称不能是占位项"),
  quantity: z.number().positive().max(100000),
  unit: unitName,
  base: agentBase,
  foodId: z.string().max(100).optional(),
  amountSource: z.enum(["weighed", "entered", "package", "official", "ai"]).default("ai"),
  nutritionSource: z.enum(["label", "library", "official", "database", "ai"]).default("ai"),
  inferred: z.boolean().optional(),
  rawMaterials: z.string().trim().max(3000).optional(),
  note: z.string().trim().max(500).optional(),
});
export const photoResult = z.object({
  id: z.string().uuid(),
  items: z
    .array(
      foodCore.omit({ id: true, origin: true, extra: true, incomplete: true }).extend({
        basis: z.string().trim().max(200).default(""),
        source: z.string().trim().min(1).max(200),
        method: z.enum(["label", "lookup", "estimate"]),
        note: z.string().trim().max(1000).optional(),
        extra: extra.optional(),
        origin: origin.optional(),
        evidence: z.string().trim().max(2000).optional(),
        components: z.array(agentComponent).max(60).optional(),
        /** On re-recognition: the existing entry this item updates. */
        replaces: z.string().max(120).optional(),
      }),
    )
    .min(1)
    .max(50),
});
/** A library entry built from package photos. Creating it records no intake. */
export const libraryResult = z.object({
  id: z.string().uuid(),
  food: z.object({
    kind: z.enum(["ingredient", "dish"]),
    name: z.string().trim().min(1).max(120),
    brand: z.string().trim().max(120).optional(),
    quantity: z.number().positive().max(100000),
    unit: unitName,
    kcal: n,
    protein: opt,
    fat: opt,
    carbs: opt,
    extra: extra.optional(),
    units: z.array(unitConversion).max(20).optional(),
    rawMaterials: z.string().trim().max(3000).optional(),
    rawState: z.enum(["生", "熟"]).optional(),
    processing: z.string().trim().max(40).optional(),
    origin: origin.optional(),
    source: z.string().trim().min(1).max(200),
    basis: z.string().trim().max(200).default(""),
    evidence: z.string().trim().max(2000).optional(),
    method: z.enum(["label", "lookup", "estimate"]).optional(),
    /** Ingredient lines for one basis amount; only dishes are broken down. */
    components: z.array(agentComponent).max(60).optional(),
    /** Index of the photo that best shows what the food is. */
    cover: z.number().int().min(0).max(99).optional(),
  })
    .refine((f) => !f.components?.length || f.kind === "dish", "只有 dish 可以提交 components，食材和调味品用 rawMaterials")
    .refine((f) => !f.components?.length || f.method, "提交 components 时需要 method"),
});
