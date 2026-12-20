// Optional nutrients beyond kcal and PFC. A missing key means "not recorded"; 0 is an explicit zero.
export const EXTRA_NUTRIENTS = [
  { key: "sugar", label: "糖质", unit: "g", group: "碳水化合物相关", part: "carbs" },
  { key: "sugars", label: "糖类", unit: "g", group: "碳水化合物相关", part: "carbs" },
  { key: "fiber", label: "膳食纤维", unit: "g", group: "碳水化合物相关", part: "carbs" },
  { key: "satFat", label: "饱和脂肪酸", unit: "g", group: "脂肪相关", part: "fat" },
  { key: "transFat", label: "反式脂肪酸", unit: "g", group: "脂肪相关", part: "fat" },
  { key: "unsatFat", label: "不饱和脂肪酸", unit: "g", group: "脂肪相关", part: "fat" },
  { key: "epa", label: "EPA", unit: "mg", group: "脂肪相关" },
  { key: "dha", label: "DHA", unit: "mg", group: "脂肪相关" },
  { key: "salt", label: "食盐相当量", unit: "g", group: "矿物质" },
  { key: "sodium", label: "钠", unit: "mg", group: "矿物质" },
  { key: "potassium", label: "钾", unit: "mg", group: "矿物质" },
  { key: "calcium", label: "钙", unit: "mg", group: "矿物质" },
  { key: "iron", label: "铁", unit: "mg", group: "矿物质" },
  { key: "magnesium", label: "镁", unit: "mg", group: "矿物质" },
  { key: "zinc", label: "锌", unit: "mg", group: "矿物质" },
  { key: "copper", label: "铜", unit: "mg", group: "矿物质" },
  { key: "selenium", label: "硒", unit: "µg", group: "矿物质" },
  { key: "chromium", label: "铬", unit: "µg", group: "矿物质" },
  { key: "vitA", label: "维生素 A", unit: "µg", group: "维生素" },
  { key: "vitB1", label: "维生素 B1", unit: "mg", group: "维生素" },
  { key: "vitB2", label: "维生素 B2", unit: "mg", group: "维生素" },
  { key: "niacin", label: "烟酸", unit: "mg", group: "维生素" },
  { key: "vitB6", label: "维生素 B6", unit: "mg", group: "维生素" },
  { key: "vitB12", label: "维生素 B12", unit: "µg", group: "维生素" },
  { key: "folate", label: "叶酸", unit: "µg", group: "维生素" },
  { key: "pantothenicAcid", label: "泛酸", unit: "mg", group: "维生素" },
  { key: "biotin", label: "生物素", unit: "µg", group: "维生素" },
  { key: "vitC", label: "维生素 C", unit: "mg", group: "维生素" },
  { key: "vitD", label: "维生素 D", unit: "µg", group: "维生素" },
  { key: "vitE", label: "维生素 E", unit: "mg", group: "维生素" },
  { key: "vitK", label: "维生素 K", unit: "µg", group: "维生素" },
  { key: "valine", label: "缬氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "leucine", label: "亮氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "isoleucine", label: "异亮氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "threonine", label: "苏氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "lysine", label: "赖氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "methionine", label: "蛋氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "phenylalanine", label: "苯丙氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "tryptophan", label: "色氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "histidine", label: "组氨酸", unit: "mg", group: "必需氨基酸" },
  { key: "glycine", label: "甘氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "alanine", label: "丙氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "serine", label: "丝氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "asparticAcid", label: "天冬氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "arginine", label: "精氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "cysteine", label: "半胱氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "tyrosine", label: "酪氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "proline", label: "脯氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "glutamicAcid", label: "谷氨酸", unit: "mg", group: "非必需氨基酸" },
  { key: "cholesterol", label: "胆固醇", unit: "mg", group: "其他" },
  { key: "caffeine", label: "咖啡因", unit: "mg", group: "其他" },
] as const;
export type ExtraKey = (typeof EXTRA_NUTRIENTS)[number]["key"];
export type Extra = Partial<Record<ExtraKey, number>>;
export const EXTRA_KEYS = EXTRA_NUTRIENTS.map((n) => n.key) as [ExtraKey, ...ExtraKey[]];
export const nutrientInfo = (key: string) =>
  EXTRA_NUTRIENTS.find((n) => n.key === key);
export const PFC_LABELS = { protein: "蛋白质", fat: "脂肪", carbs: "碳水" } as const;

// Salt equivalent (g) = sodium (mg) × 2.54 / 1000. Fill the missing side so sums never double count.
export function withSalt(extra: Extra | undefined): Extra | undefined {
  if (!extra) return extra;
  const out = { ...extra };
  if (out.salt === undefined && out.sodium !== undefined)
    out.salt = (out.sodium * 2.54) / 1000;
  if (out.sodium === undefined && out.salt !== undefined)
    out.sodium = (out.salt / 2.54) * 1000;
  return out;
}
