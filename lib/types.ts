export type Mode = "cycle" | "double" | "transit" | "yamato" | "rest";
export type ActivityGoals = Record<Mode, number | null>;
export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export type Nutrients = {
  kcal: number;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
};
export type Food = Nutrients & {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  basis: string;
  source: string;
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
export type Entry = Food & { meal: Meal; mealTime?: MealTime; mealGroup?: string; templateKey?: string; note?: string };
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
