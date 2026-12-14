import { addDays } from "./dates";
import type { Day, RideTraining, State } from "./types";

export const activeRides = (day?: Day) =>
  (day?.rides ?? []).filter((r) => !r.deleting);

export function segmentMetrics(
  segment: NonNullable<RideTraining["segment"]>,
  massKg: number | null,
) {
  const seconds = segment.movingSeconds;
  const distance = segment.distanceM ?? 1650;
  const climb = segment.ascentM ?? 78;
  const v = seconds ? distance / seconds : null;
  const power =
    segment.modelWatts ??
    (massKg !== null && seconds && v !== null
      ? ((massKg * 9.81 * climb) / seconds +
          0.005 * massKg * 9.81 * v +
          0.5 * 1.2 * 0.4 * v ** 3) /
        0.97
      : null);
  return {
    power,
    ef:
      segment.ef ??
      (power !== null && segment.averageHr ? power / segment.averageHr : null),
  };
}

function loadForWeek(s: State, week: string) {
  const days = Array.from({ length: 7 }, (_, i) => s.days[addDays(week, i)]);
  const rides = days.flatMap(activeRides);
  const loads = rides.flatMap((r) => r.result?.training?.relativeEffort ?? []);
  const knownLoad = loads.reduce((sum, load) => sum + load, 0);
  // No logged rides on seven completed journal days is a recorded zero week.
  const observed = rides.length > 0 || days.every((d) => d?.complete);
  return {
    week,
    ridingDays: days.filter((d) => activeRides(d).length > 0).length,
    missing: rides.length - loads.length,
    knownLoad,
    total: observed && loads.length === rides.length ? knownLoad : null,
    largest: loads.length ? Math.max(...loads) : null,
  };
}
export function weeklyLoad(s: State, week: string) {
  const current = loadForWeek(s, week);
  const history = [1, 2, 3, 4].map((i) =>
    loadForWeek(s, addDays(week, -i * 7)),
  );
  const totals = history.flatMap((w) => w.total ?? []);
  const incompleteWeeks = history.filter((w) => w.missing > 0).length;
  const baseline = totals.length
    ? totals.reduce((a, b) => a + b, 0) / totals.length
    : null;
  const change =
    current.total !== null && baseline !== null && baseline > 0
      ? (current.total - baseline) / baseline
      : null;
  const largestShare =
    current.total && current.largest !== null
      ? current.largest / current.total
      : null;
  return {
    current,
    history,
    baseline,
    baselineWeeks: totals.length,
    incompleteWeeks,
    change,
    largestShare,
  };
}
export function loadLine({
  current,
  baseline,
  baselineWeeks,
  change,
  largestShare,
  incompleteWeeks,
}: ReturnType<typeof weeklyLoad>) {
  if (!current.ridingDays) return "本周无已记录骑行。";
  const total =
    current.total === null
      ? `已知负荷 ${current.knownLoad}，缺 ${current.missing} 趟相对强度`
      : `相对强度合计 ${current.total}`;
  const comparison =
    incompleteWeeks && baseline === null
      ? "基线周缺相对强度，无法计算增幅"
      : baseline === null
        ? "无基线，按刚开始训练对待，增量宜保守"
        : baseline === 0
          ? "基线为 0，无法计算百分比"
          : change === null
            ? "本周数据不全，无法计算增幅"
            : `较前 ${baselineWeeks} 个有记录周均值${change >= 0 ? "增加" : "减少"} ${Math.abs(change * 100).toFixed(1)}%${change > 0.3 ? "，增幅超过 30%" : ""}`;
  return `骑行 ${current.ridingDays} 天，${total}；${comparison}${incompleteWeeks && baseline !== null ? "（已排除缺项周）" : ""}${largestShare !== null && largestShare > 0.5 ? "；单趟超过一半，负荷过于集中" : ""}。`;
}

type ComparisonInput = {
  training?: RideTraining;
  recovery: boolean | null;
  massKg: number | null;
};

function fatigue(value: Day["feeling"]) {
  if (typeof value === "string") return value ? value === "有些疲劳" : null;
  if (value.精力) return value.精力 === "很疲惫" || value.精力 === "有点累";
  return value.原记录 === "有些疲劳" ? true : null;
}

export function recordedRecovery(day: Day, previous?: Day): boolean | null {
  const rides = activeRides(previous);
  const todayFatigue = fatigue(day.feeling);
  const priorFatigue = previous ? fatigue(previous.feeling) : null;
  if (
    (day.sleep !== null && day.sleep < 7) ||
    todayFatigue || priorFatigue ||
    rides.reduce((n, r) => n + (r.result?.minutes ?? 0), 0) > 90 ||
    rides.reduce((n, r) => n + (r.result?.distanceKm ?? 0), 0) > 40
  )
    return true;
  // Free text can record either fatigue or its absence. Leave it for the report reader.
  if (
    !previous?.complete ||
    priorFatigue === null ||
    todayFatigue === null ||
    day.sleep === null ||
    day.note ||
    previous.note ||
    rides.some((r) => r.result?.minutes == null || r.result.distanceKm == null)
  )
    return null;
  return false;
}

export function compareTest(current: ComparisonInput, prior: ComparisonInput) {
  const a = current.training,
    b = prior.training;
  const segment = a?.segment,
    old = b?.segment;
  const unavailable = (reason: string) =>
    ({ conclusion: "不可比", reason }) as const;
  if (!segment || !old || segment.name !== old.name)
    return unavailable("缺少共同的同向测试段");
  if (!a.departure || !b.departure) return unavailable("缺出发时刻");
  const clock = (time: string) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const delta = Math.abs(clock(a.departure) - clock(b.departure));
  if (Math.min(delta, 1440 - delta) > 180)
    return unavailable("出发时刻相差超过 3 小时");
  if (a.temperatureC === undefined || b.temperatureC === undefined)
    return unavailable("缺气温");
  if (Math.abs(a.temperatureC - b.temperatureC) > 8)
    return unavailable("气温相差超过 8°C");
  if (current.recovery === null || prior.recovery === null)
    return unavailable("需核实恢复状态");
  if (current.recovery !== prior.recovery) return unavailable("恢复状态不同");
  if (
    !segment.movingSeconds ||
    !old.movingSeconds ||
    !segment.averageHr ||
    !old.averageHr
  )
    return {
      conclusion: "不可比",
      limitation: "缺测试段移动用时或平均心率",
      weightSeconds: null,
    };
  const secondsSaved = old.movingSeconds - segment.movingSeconds;
  const fraction = secondsSaved / old.movingSeconds;
  const hrChange = segment.averageHr - old.averageHr;
  let conclusion: string;
  if (Math.abs(fraction) < 0.03 && Math.abs(hrChange) < 3) conclusion = "持平";
  else if (fraction >= 0.03)
    conclusion = hrChange >= 3 || a.intent === "pushed" ? "更用力" : "进步";
  else if (fraction <= -0.03 && hrChange >= 3) conclusion = "疲劳信号";
  else if (fraction <= -0.03 && hrChange <= -3) conclusion = "轻松骑";
  else conclusion = "不可比";
  const weightSeconds =
    secondsSaved > 0 && current.massKg !== null && prior.massKg !== null
      ? old.movingSeconds * (1 - current.massKg / prior.massKg)
      : null;
  return {
    conclusion,
    secondsSaved,
    hrChange,
    weightSeconds,
    limitation:
      conclusion === "不可比" ? "变化组合未对应已定义结论" : undefined,
  };
}
