export const scales = {
  精力: ["很疲惫", "有点累", "一般", "有精神", "很充沛"],
  饥饿感: ["不饿", "微饿", "适中", "很饿", "饿极了"],
  身体恢复: ["很差", "较差", "一般", "较好", "很好"],
  心情: ["很低落", "有点差", "平静", "愉快", "很开心"],
  压力: ["很放松", "轻松", "一般", "有压力", "压力大"],
} as const;

export const feelingTags = [
  "肌肉酸痛", "身体轻快", "犯困", "腹胀", "头痛", "想吃零食",
  "注意力集中", "难以专注", "有干劲", "提不起劲", "焦虑", "满足",
] as const;

export type Feelings = {
  [K in keyof typeof scales]?: (typeof scales)[K][number];
} & {
  其他感受?: (typeof feelingTags)[number][];
  原记录?: string;
};

export function readFeelings(value: string | Feelings): Feelings {
  return typeof value === "string" ? (value ? { 原记录: value } : {}) : value;
}
