import type { Food, Mode, Meal, Entry, State } from "./types";
function food(
  id: string,
  name: string,
  quantity: number,
  unit: string,
  kcal: number,
  protein: number,
  fat: number,
  carbs: number,
  basis = "按食用份量，详见手册",
): Food {
  return {
    id,
    name,
    quantity,
    unit,
    kcal,
    protein,
    fat,
    carbs,
    basis,
    source: "PDF 修订版 · 2026.10.19",
  };
}
export const FOODS: Food[] = [
  food("egg", "鸡蛋", 1, "颗", 80, 6.8, 5.5, 0.2, "不含煎油；按颗记录"),
  food("soy", "大豆蛋白粉", 25, "g", 105, 21, 0.8, 2.5, "干粉重量"),
  food("toast", "朝の輝き 吐司", 1, "片", 149, 5.3, 2, 27.5),
  food(
    "fish",
    "盐烤青花鱼",
    1,
    "份",
    265,
    16.8,
    21.2,
    0.5,
    "食堂成品；鱼皮吃一半",
  ),
  food(
    "porkdish",
    "生姜烧猪肉",
    1,
    "份",
    315,
    18.2,
    18.5,
    11.8,
    "食堂成品；沥汁",
  ),
  food("riceS", "食堂米饭 S", 130, "g", 218, 3.3, 0.4, 48.2, "熟重"),
  food("riceM", "食堂米饭 M", 190, "g", 319, 4.8, 0.6, 70.5, "熟重"),
  food("coldtofu", "食堂冷奴", 1, "盒", 64, 5.5, 3.6, 1.8),
  food("onsen", "温泉蛋", 1, "颗", 79, 6.8, 5.4, 0.2),
  food("miso", "味噌汁", 1, "碗", 32, 1.9, 0.9, 3.8),
  food("basa", "巴沙鱼柳", 200, "g", 146, 30, 2.4, 0.2, "食材净重，烹饪前"),
  food("pork", "瘦猪肉片", 100, "g", 128, 20.5, 4.5, 0.2, "食材净重，烹饪前"),
  food("tofu", "木棉豆腐", 150, "g", 110, 10.5, 6.8, 2.3, "半盒食用净重"),
  food(
    "greens",
    "菠菜＋金针菇",
    200,
    "g",
    42,
    4.9,
    0.6,
    10.7,
    "各 100 g 食材净重",
  ),
  food(
    "stock",
    "高汤＋淡口酱油＋生姜",
    1,
    "份",
    25,
    1.5,
    0,
    4.1,
    "PDF 组合估值",
  ),
  food("cola", "零度可乐", 350, "ml", 0, 0, 0, 0),
  food(
    "chicken",
    "去皮鸡腿肉",
    200,
    "g",
    232,
    39,
    8,
    0,
    "去皮后净重，烹饪前；不含煎油",
  ),
  food("broccoli", "西兰花", 100, "g", 27, 3.5, 0.4, 4.3, "食材净重"),
  food("konjac", "魔芋丝", 100, "g", 6, 0.2, 0, 2.3),
  food("natto", "纳豆", 1, "盒", 86, 7.4, 4.5, 5.4, "45 g；确认料包是否包含"),
  food("riceHome", "家煮米饭", 180, "g", 280, 4.5, 0.5, 66.8, "熟重"),
  food(
    "onigiri",
    "鲑鱼／梅饭团",
    1,
    "个",
    172,
    4.8,
    1.2,
    35.5,
    "便利店估值；优先核对包装",
  ),
  food("skewer", "盐烤鸡肉串", 1, "串", 88, 12.8, 3.8, 0.4),
  food(
    "soupcombo",
    "豆腐＋金针菇味噌汤",
    1,
    "份",
    170,
    13,
    7.5,
    13.2,
    "豆腐 150 g＋金针菇 100 g；组合估值",
  ),
  food("coffee", "无糖黑咖啡", 1, "杯", 0, 0, 0, 0),
  food("oil", "烹饪油", 5, "g", 45, 0, 5, 0, "通用估值；以包装为准"),
];
FOODS.find((f) => f.id === "oil")!.source = "通用估算 · 9 kcal/g（以包装为准）";

export const MODES: Record<
  Mode,
  {
    name: string;
    short: string;
    description: string;
    activity: number;
    cycling: number;
    reference: number | null;
    target: number | null;
  }
> = {
  cycle: {
    name: "骑车上学",
    short: "骑车上学",
    description: "往返关大高槻校区 · 晚间在家",
    activity: 350,
    cycling: 400,
    reference: 1603,
    target: 1212,
  },
  double: {
    name: "骑车上学＋上班",
    short: "上学＋上班",
    description: "61.5 km · 约 4 小时骑行 · 返程前补餐",
    activity: 400,
    cycling: 1450,
    reference: 2025,
    target: 1890,
  },
  transit: {
    name: "乘车上学",
    short: "乘车上学",
    description: "电车／公交 · 校内步行",
    activity: 350,
    cycling: 0,
    reference: 1482,
    target: 990,
  },
  yamato: {
    name: "Yamato 上班",
    short: "Yamato",
    description: "周末 · 5 小时前台接客",
    activity: 550,
    cycling: 0,
    reference: 1458,
    target: 1073,
  },
  rest: {
    name: "休息／其他",
    short: "休息／其他",
    description: "自行记录饮食与活动",
    activity: 250,
    cycling: 0,
    reference: null,
    target: null,
  },
};
export const MEALS: Record<Meal, string> = {
  breakfast: "早餐",
  lunch: "午餐",
  dinner: "晚餐",
  snack: "加餐",
};
export const MODEL = "weight-adaptive-v1";
export const defaultState = (): State => ({
  profile: {
    height: 185,
    age: 23,
    sex: "male",
    initialWeight: 105,
    startDate: "2026-10-18",
    target: 85,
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
export function template(
  mode: Mode,
  branch: "fish" | "pork" = "fish",
): Entry[] {
  if (mode === "rest") return [];
  const rows: [Meal, string, number?][] = [
    ["breakfast", "egg", 3],
    ["breakfast", "soy"],
  ];
  if (mode === "cycle" || mode === "double") rows.push(["breakfast", "toast"]);
  else rows.push(["breakfast", "coffee"]);
  if (mode === "cycle" || mode === "double" || mode === "transit") {
    rows.push(
      [
        "lunch",
        mode === "transit"
          ? "porkdish"
          : branch === "pork" && mode === "double"
            ? "porkdish"
            : "fish",
      ],
      ["lunch", mode === "double" ? "riceM" : "riceS"],
      ["lunch", "coldtofu"],
      ["lunch", "onsen"],
    );
    if (mode !== "transit") rows.push(["lunch", "miso"]);
  }
  if (mode === "cycle")
    rows.push(
      ["dinner", "basa"],
      ["dinner", "pork"],
      ["dinner", "tofu"],
      ["dinner", "greens"],
      ["dinner", "stock"],
      ["dinner", "cola"],
    );
  if (mode === "double")
    rows.push(
      ["snack", "onigiri"],
      ["snack", "skewer"],
      ["dinner", "chicken"],
      ["dinner", "basa", 150],
      ["dinner", "soupcombo"],
    );
  if (mode === "transit")
    rows.push(
      ["dinner", "chicken"],
      ["dinner", "tofu"],
      ["dinner", "broccoli"],
      ["dinner", "konjac"],
      ["dinner", "natto"],
    );
  if (mode === "yamato")
    rows.push(
      ["lunch", "riceHome"],
      ["lunch", "chicken"],
      ["lunch", "broccoli"],
      ["lunch", "natto"],
      ["dinner", "basa", 250],
      ["dinner", "pork", 50],
      ["dinner", "tofu"],
      ["dinner", "konjac", 150],
      ["dinner", "greens"],
      ["dinner", "egg"],
    );
  return rows.map(([meal, id, q], i) => {
    const f = FOODS.find((x) => x.id === id)!;
    const v = q ? scaleFood(f, q) : f;
    // Preserve the PDF's row-level rounding for these specific servings.
    if (mode === "double" && meal === "dinner" && id === "basa")
      Object.assign(v, { kcal: 110, carbs: 0.2 });
    if (mode === "yamato" && meal === "dinner" && id === "basa")
      Object.assign(v, { kcal: 183, carbs: 0.3 });
    if (mode === "yamato" && meal === "dinner" && id === "pork")
      Object.assign(v, { protein: 10.3, fat: 2.3 });
    return {
      ...v,
      id: `${mode}-${meal}-${i}`,
      meal,
      templateKey: `${mode}-${branch}-${meal}-${i}`,
    };
  });
}
