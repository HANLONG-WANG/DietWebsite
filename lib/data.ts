import type { Food, Mode, Meal, State } from "./types";
export const MODES: Record<
  Mode,
  {
    name: string;
    short: string;
    description: string;
    activity: number;
    cycling: number;
  }
> = {
  cycle: {
    name: "骑车上学",
    short: "骑车上学",
    description: "往返关大高槻校区 · 晚间在家",
    activity: 350,
    cycling: 400,
  },
  double: {
    name: "骑车上学＋上班",
    short: "上学＋上班",
    description: "61.5 km · 约 4 小时骑行",
    activity: 400,
    cycling: 1450,
  },
  transit: {
    name: "乘车上学",
    short: "乘车上学",
    description: "电车／公交 · 校内步行",
    activity: 350,
    cycling: 0,
  },
  yamato: {
    name: "Yamato 上班",
    short: "Yamato",
    description: "前台接客 · 默认 5 小时",
    activity: 550,
    cycling: 0,
  },
  rest: {
    name: "休息／其他",
    short: "休息／其他",
    description: "自行记录饮食与活动",
    activity: 250,
    cycling: 0,
  },
};
export const MEALS: Record<Meal, string> = {
  breakfast: "早餐",
  lunch: "午餐",
  dinner: "晚餐",
  snack: "加餐",
};
export const MODEL = "weight-adaptive-v2";
export const defaultState = (): State => ({
  profile: {
    height: 185,
    age: 23,
    sex: "male",
    initialWeight: 105,
    target: 85,
    startDate: "2026-10-18",
    schedule: ["cycle", "cycle", "cycle", "cycle", "cycle", "yamato", "yamato"],
    calibration: true,
  },
  days: {},
  weights: [],
  foods: [],
  meals: [],
  reviews: [],
});
export function scaleFood(f: Food, quantity: number): Food {
  const ratio = quantity / f.quantity;
  return {
    ...f,
    quantity,
    kcal: f.kcal * ratio,
    protein: f.protein === null ? null : f.protein * ratio,
    fat: f.fat === null ? null : f.fat * ratio,
    carbs: f.carbs === null ? null : f.carbs * ratio,
  };
}
