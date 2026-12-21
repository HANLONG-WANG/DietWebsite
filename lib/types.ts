export type Mode = "cycle" | "double" | "transit" | "yamato" | "rest";
export type ActivityGoals = Record<Mode, number | null>;
export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export type Nutrients = {
  kcal: number;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
};
export type Extra = import("./nutrients").Extra;
/** Values for the stated quantity. `incomplete` lists nutrients whose value is only a known subtotal. */
export type Nutrition = Nutrients & { extra?: Extra; incomplete?: string[] };
/** 1 `unit` equals `amount` of `of`, e.g. 1 个 = 50 克. */
export type UnitConversion = { unit: string; amount: number; of: string };
export type Origin = "自制" | "食堂" | "餐厅" | "便利店" | "超市熟食" | "其他";
export type AmountSource = "weighed" | "entered" | "package" | "official" | "ai";
export type NutritionSource = "label" | "library" | "official" | "database" | "ai";
/** A portion drawn from a pantry batch. `share` is the fraction of the original batch. */
export type Take = {
  batch: string;
  mode: "portion" | "gram" | "whole" | "remain" | "all";
  value: number;
  share: number;
  at: string;
};
/** One ingredient line of a dish, entry or batch. Nutrition is stated for `base`. */
export type Component = {
  id: string;
  name: string;
  foodId?: string;
  temp?: boolean;
  quantity: number;
  unit: string;
  /** Fraction of the input actually counted (default 1). */
  used?: number;
  base: Nutrition & { quantity: number; unit: string };
  units?: UnitConversion[];
  amountSource?: AmountSource;
  nutritionSource?: NutritionSource;
  take?: Take;
  note?: string;
  /** Not visible in the evidence but reasonably inferred (oil, sugar, starch…). */
  inferred?: boolean;
  /** Corrected or added by the user; re-recognition keeps it as is. */
  edited?: boolean;
  /** Package ingredient list of a composite line, verbatim. */
  rawMaterials?: string;
};
/** How a recognized entry's totals were obtained. Totals from a reliable label stay fixed when lines change. */
export type Recognition = {
  method: "label" | "lookup" | "estimate";
  evidence?: string;
  /** The user set the entry's own name, amount or nutrition; re-recognition keeps them. */
  userEdited?: boolean;
};
export type Food = Nutrients & {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  basis: string;
  source: string;
  extra?: Extra;
  incomplete?: string[];
  kind?: "ingredient" | "dish";
  brand?: string;
  units?: UnitConversion[];
  origin?: Origin;
  /** Independent attributes, kept apart from the category. */
  rawState?: "生" | "熟";
  prep?: string;
  cooking?: string;
  processing?: string;
  /** Package ingredient list of a composite food (配料表), verbatim. */
  rawMaterials?: string;
  note?: string;
  /** Library entries created from photos keep the job and the evidence used. */
  sourcePhotos?: string;
  evidence?: string;
  /** Reusable recipe for a dish. */
  recipe?: { components: Component[]; portions: number | null; weight: number | null };
  /** What one basis amount (quantity unit) of a bought or canteen dish is made of. Not a recipe: nothing is cooked. */
  components?: Component[];
  /** How the AI obtained the totals; with label or lookup the totals stay fixed when lines change. */
  method?: Recognition["method"];
  /** Cover picture id, served by /api/food-covers. */
  cover?: string;
  /** Starred by the user: listed first when picking a food. Absent when not starred. */
  starred?: true;
  /** The user's own folder for the food in the library and when picking; absent when ungrouped. */
  group?: string;
};
export type MealTime = {
  time: string;
  source: "manual" | "recorded" | "exif" | "upload";
};
export type AnalysisPhoto = {
  id: string;
  date: string;
  meal: Meal;
  mealGroup: string | null;
  time: string | null;
  timeSource: MealTime["source"] | null;
  note: string | null;
  grouping: "food" | "split" | "legacy";
  imageCount: number;
  createdAt: string;
  completedAt: string | null;
};
export type Entry = Omit<
  Food,
  | "kind" | "recipe" | "units" | "brand" | "rawState" | "prep" | "cooking" | "processing" | "rawMaterials" | "note"
  | "sourcePhotos" | "evidence" | "components" | "method" | "group"
> & {
  /** The library food (or recipe) this entry was recorded from; its cover is shown in the journal. */
  foodId?: string;
  /** The entry's own photo (a cover id, served by /api/food-covers); it comes before the library cover. */
  cover?: string;
  meal: Meal;
  mealTime?: MealTime;
  mealGroup?: string;
  templateKey?: string;
  note?: string;
  /** Ingredients of this entry when it was cooked and eaten without storing. */
  components?: Component[];
  /** Set when the entry was eaten from a pantry batch. */
  take?: Take;
  recognition?: Recognition;
};
export type BatchEvent =
  | { id: string; at: string; kind: "calibrate"; weight: number }
  | { id: string; at: string; kind: "discard" | "share"; take: Take; note?: string };
/** One cooked pot (or any food stored for several meals). Nutrition is for the whole batch. */
export type Batch = Nutrition & {
  id: string;
  name: string;
  date: string;
  createdAt: string;
  origin?: Origin;
  recipeId?: string;
  components: Component[];
  portions: number | null;
  weight: number | null;
  events: BatchEvent[];
  note?: string;
  /** Photo of the cooked food (a cover id); entries taken from the batch show it in the journal. */
  cover?: string;
  /** Earlier versions of the cooking record, kept when it is corrected. */
  revisions?: BatchRevision[];
};
export type BatchRevision = {
  at: string;
  before: Pick<Batch, "name" | "components" | "portions" | "weight" | "kcal" | "protein" | "fat" | "carbs">;
  /** Day totals in kcal before and after this correction. */
  days: { date: string; before: number; after: number }[];
};
export type Profile = {
  height: number;
  age: number;
  sex: "male" | "female";
  initialWeight: number;
  startDate: string;
  target: number;
  schedule: Mode[];
  calibration: boolean;
};
export type Snapshot = {
  weight: number;
  height: number;
  age: number;
  sex: "male" | "female";
  correction: number;
  model: string;
};
export type RideTraining = import("zod").infer<typeof import("./validation").rideTraining>;
export type RideResult = {
  training?: RideTraining;
  descentM?: number;
  startElevationM?: number;
  endElevationM?: number;
  route?: "home-school" | "school-home";
  deviceSource?: "power-meter" | "verified-device";
  distanceKm: number | null;
  minutes: number | null;
  ascentM: number | null;
  activeKcal: number | null;
  description: string;
};
export type Ride = {
  estimate?: { version: string; kcal: number | null; elevationSource: string };
  deleting?: boolean;
  id: string;
  text: string;
  imageSet: string;
  imageCount: number;
  imageBatches?: { set: string; count: number }[];
  result: RideResult | null;
};
export type Day = {
  rides?: Ride[];
  date: string;
  mode: Mode;
  branch?: "fish" | "pork";
  historicalIntake?: number | null;
  entries: Entry[];
  complete: boolean;
  activity: { cycling: number | null; workHours: number | null; extra: number };
  note: string;
  sleep: number | null;
  feeling: string | import("./feelings").Feelings;
  snapshot: Snapshot;
  updatedAt: string;
};
export type Weight = { id: string; date: string; kg: number; note: string };
export type Review = {
  id: string;
  week: string;
  generatedAt: string;
  sourceHash: string;
  kind: "summary" | "ai";
  title: string;
  sections: { title: string; text: string }[];
};
export type State = {
  plans?: { activities?: Record<string, ActivityGoals>; weeks: Record<string, (number | null)[]>; dates: Record<string, number> };
  /** Runtime recognition state, excluded from backups and settings. */
  pendingFoodDays?: string[];
  profile: Profile;
  days: Record<string, Day>;
  weights: Weight[];
  foods: Food[];
  batches?: Batch[];
  meals: { id: string; name: string; entries: Entry[] }[];
  reviews: Review[];
  dailyReviews?: DailyReview[];
};

export type DailyReview = Omit<Review, "week" | "kind"> & { day: string };
export type AnalysisSnapshot = {
  state: State;
  photos: AnalysisPhoto[];
  revision: number;
};
