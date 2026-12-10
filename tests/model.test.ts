import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultState, scaleFood } from "../lib/data";
import {
  totals,
  makeDay,
  expenditure,
  cyclingEnergy,
  trend,
  currentWeight,
  forecast,
  calibration,
  summary,
  addDays,
  weekStats,
} from "../lib/model";
import { changedLockedDay } from "../lib/day-lock";
import { dailyHash } from "../lib/daily-report";
import { backupSchema } from "../lib/validation";
import { food } from "./sample-food";
import { dayPlan, plannedDeficit, initialActivityGoals } from "../lib/energy-plan";
import { applySettings, settingsSchema } from "../lib/journal-ops";
test("weekly goals take effect by date; one-day overrides and zero survive import", async () => {
  const s = defaultState(), old = makeDay(s,"2026-11-02");
  old.snapshot.model = "weight-adaptive-v1";
  old.mode = "double"; old.branch = "pork"; s.days[old.date] = old;
  const hash = await dailyHash(s,old.date);
  const week = [200,500,300,400,0,200,300];
  applySettings(s,{type:"plan.week",date:"2026-11-09",before:null,after:week});
  applySettings(s,{type:"plan.date",date:"2026-11-17",before:null,after:0});
  applySettings(s,{type:"plan.week",date:"2026-11-18",before:null,after:week.map(() => 150)});
  assert.equal(dayPlan(s,old,3000).intake,2075);
  assert.equal(await dailyHash(s,old.date),hash);
  for (const [date,value] of [["2026-11-10",500],["2026-11-13",0],["2026-11-17",0],["2026-11-24",150]] as const)
    assert.equal(plannedDeficit(s,date),value);
  assert.equal(backupSchema.parse({state:s,revision:0}).state.plans?.dates["2026-11-17"],0);
  applySettings(s,{type:"plan.date",date:"2026-11-17",before:0,after:null});
  assert.equal(plannedDeficit(s,"2026-11-17"),500);
});
test("activity goals follow the logged mode, keep earlier goals and yield to date overrides", async () => {
  const s = defaultState();
  s.plans = { weeks: { "2026-11-02": [200,500,200,200,200,300,300] }, dates: {} };
  const date = "2026-11-09", previous = "2026-11-08";
  s.days[previous] = makeDay(s, previous);
  const previousHash = await dailyHash(s,previous);
  assert.deepEqual(initialActivityGoals(s,date), {cycle:null,double:null,transit:null,yamato:300,rest:null});
  const goals = {cycle:400,double:600,transit:null,yamato:300,rest:0};
  applySettings(s, settingsSchema.parse({type:"plan.activity",date,before:null,after:goals}));
  assert.equal(plannedDeficit(s,previous),300);
  assert.equal(await dailyHash(s,previous),previousHash);
  assert.equal(plannedDeficit(s,date),400);
  assert.equal(plannedDeficit(s,"2026-11-14"),300);
  const day = s.days[date] = makeDay(s,date);
  day.mode = "rest";
  assert.equal(dayPlan(s,day,2200).intake,2200);
  applySettings(s,{ type:"plan.date",date,before:null,after:150 });
  day.mode = "double";
  assert.equal(plannedDeficit(s,date),150);
  applySettings(s,{ type:"plan.date",date,before:150,after:null });
  assert.equal(plannedDeficit(s,date),600);
  day.mode = "transit";
  assert.equal(dayPlan(s,day,2200).source,"unset");
  const restored = backupSchema.parse({state:s,revision:0}).state;
  assert.deepEqual(restored.plans?.activities?.[date],goals);
});
test("unknown macros remain unknown and scaled servings preserve them", () => {
  const f = { ...food, quantity: 1, kcal: 80, protein: null };
  assert.equal(scaleFood(f, 2).protein, null);
  assert.equal(scaleFood(f, 2).kcal, 160);
  assert.equal(totals([{ ...f, meal: "lunch" }]).unknown, true);
});
test("sparse weights preserve measurements and do not invent daily averages", () => {
  const s = defaultState();
  s.weights = [
    { id: "1", date: "2026-10-20", kg: 104, note: "" },
    { id: "2", date: "2026-10-27", kg: 102, note: "" },
  ];
  const tr = trend(s, "2026-10-28");
  assert.equal(tr.length, 2);
  assert.equal(tr[1].kg, 102);
  assert(tr[1].trend > 102 && tr[1].trend < 104);
  assert.equal(currentWeight(s, "2026-10-19"), 105);
});
test("activity replacement does not double count and historical snapshot stays fixed", () => {
  const s = defaultState();
  const d = makeDay(s, "2026-10-20");
  d.mode = "cycle";
  const before = expenditure(d);
  d.activity.cycling = 600;
  assert.equal(expenditure(d) - before, 200);
  s.days[d.date] = d;
  s.weights.push({ id: "w", date: "2026-10-21", kg: 100, note: "" });
  assert.equal(expenditure(s.days[d.date]), before + 200);
  const expected = before - 50 - (750 * 5) / 105;
  assert(Math.abs(expenditure(makeDay(s, "2026-10-22")) - expected) < 1e-9);
});
test("partial days are excluded from weekly deficit and forecast", () => {
  const s = defaultState(),
    d = makeDay(s, "2026-11-02");
  d.entries = [food];
  s.days[d.date] = d;
  assert.equal(weekStats(s, "2026-11-02").avg, null);
  assert.equal(forecast(s, "2026-11-09").actual, null);
  assert.equal(calibration(s, "2026-11-09").value, 0);
});
test("future expenditure adapts as weight declines; target is strict below", () => {
  const s = defaultState();
  for (let i = 0; i < 14; i++) {
    const d = makeDay(s, addDays("2026-10-26", i));
    d.entries = [food];
    d.complete = true;
    s.days[d.date] = d;
  }
  assert.equal(forecast(s,"2026-11-09").actual,null);
  s.weights = ["2026-11-01","2026-11-08"].map(date => ({date,id:date,kg:105,note:""}));
  s.pendingFoodDays = ["2026-11-02"];
  s.days["2026-11-03"].entries = [];
  const f = forecast(s, "2026-11-09");
  assert.equal(f.recent,12);
  assert(f.actual);
  const p = f.actual.rows;
  const early = p[0].kg - p[1].kg,
    late = p[20].kg - p[21].kg;
  assert(early > late);
  assert(f.actual.reached !== null);
  assert(f.low!.reached! < f.high!.reached!);
});
test("validated imports reject malformed dates and duplicate weights", () => {
  const state = defaultState();
  assert(backupSchema.safeParse({ state, revision: 0 }).success);
  assert(backupSchema.safeParse({state,format:"daily-balance-backup",version:2,exportedAt:"2026-12-08T00:00:00Z"}).success);
  state.weights = [{ id: "a", date: "2026-02-30", kg: 100, note: "" }];
  assert(!backupSchema.safeParse({ state, revision: 0 }).success);
});
test("weekly summary is explicitly statistical and contains source fingerprint", async () => {
  const s = defaultState();
  const a = await summary(s, "2026-11-02");
  assert.equal(a.kind, "summary");
  assert.equal(a.sourceHash.length, 64);
  s.days["2026-11-02"] = makeDay(s, "2026-11-02");
  const b = await summary(s, "2026-11-02");
  assert.notEqual(a.sourceHash, b.sourceHash);
  assert(a.sections[0].text.includes("未记录 7 天"));
});

test("ride energy uses one source and weekly metrics distinguish unknown from zero", () => {
  const s = defaultState(), d = makeDay(s, "2026-11-02");
  d.mode = "cycle";
  d.snapshot.weight = 84;
  const ride = { id: crypto.randomUUID(), text: "", imageSet: crypto.randomUUID(), imageCount: 1,
    result: { distanceKm: 15, minutes: 40, activeKcal: 370, deviceSource: "verified-device" as const, ascentM: 0, description: "通勤" } };
  d.rides = [ride];
  s.days[d.date] = d;
  assert.deepEqual(cyclingEnergy(d), { source: "device", kcal: 370 });
  d.rides.push({ ...ride, id: crypto.randomUUID(), result: null });
  assert.deepEqual(cyclingEnergy(d), { source: "incomplete", kcal: 320 });
  d.complete = true;
  d.entries = [food];
  assert.equal(weekStats(s, d.date).complete.length, 0);
  d.rides[1].result = { ...ride.result, deviceSource: undefined, activeKcal: null };
  assert.deepEqual(cyclingEnergy(d), { source: "incomplete", kcal: 320 });
  assert.equal(weekStats(s, d.date).complete.length, 0);
  d.activity.cycling = 600;
  assert.deepEqual(cyclingEnergy(d), { source: "manual", kcal: 480 });
  const w = weekStats(s, d.date).cycling.totals;
  assert.equal(w.count, 2);
  assert.equal(w.pending, 0);
  assert.deepEqual(w.ascentM, { total: 0, count: 2 });
});
test("daily reports depend on that day's sources and exclude saved reports", async () => {
  const s = defaultState(), day = "2026-11-02";
  s.days[day] = makeDay(s, day);
  const hash = await dailyHash(s, day);
  s.dailyReviews = [{ day, id: "rev", generatedAt: "", title: "日报", sections: [], sourceHash: hash }];
  s.days["2026-11-03"] = makeDay(s, "2026-11-03");
  assert.equal(await dailyHash(s, day), hash);
  s.days[day].note = "傍晚骑车";
  assert.notEqual(await dailyHash(s, day), hash);
});

test("locked dates survive browser saves and imports while rides remain editable", () => {
  const state = defaultState(), date = "2026-11-02";
  const day = state.days[date] = makeDay(state, date);
  day.complete = true;
  state.weights.push({ id: "w", date, kg: 100, note: "" });
  const next = structuredClone(state);
  next.days[date].rides = [{ id: crypto.randomUUID(), imageSet: crypto.randomUUID(),
    text: "通勤", imageCount: 0, result: null }];
  next.days[date].updatedAt = new Date().toISOString();
  assert.equal(changedLockedDay(state, next), undefined);
  next.days[date].complete = false;
  assert.equal(changedLockedDay(state, next), date);
  next.days[date].complete = true;
  next.weights = [];
  assert.equal(changedLockedDay(state, next), date);
  next.weights = state.weights;
  next.days[date].entries = [food];
  assert.equal(changedLockedDay(state, next), date);
});

test("analysis compares prior ride dates and preserves incomplete nutrition", async () => {
  const { dailyInputs } = await import("../lib/daily-report");
  const { weekAnalysis } = await import("../lib/report-analysis");
  const s = defaultState(), date = "2026-11-09";
  for (const day of ["2026-11-02", date, "2026-11-10"]) {
    const d = s.days[day] = makeDay(s, day);
    d.rides = [{ id: crypto.randomUUID(), imageCount: 0, imageSet: crypto.randomUUID(), text: "通勤",
      result: { distanceKm: 20, minutes: 60, activeKcal: 330, deviceSource: "verified-device", ascentM: null, description: "同路段" } }];
    d.entries = [{ ...food, protein: 20, fat: 10, carbs: 30 }];
    d.complete = day !== "2026-11-10";
  }
  const daily = dailyInputs(s, date);
  assert.deepEqual(daily.ridingHistory.map(d => d.date), ["2026-11-02"]);
  assert.equal(daily.nutrition.energyPercent!.protein, 8000 / 290);
  assert.equal(daily.fatEquivalentKg, daily.deficit! / 7700);
  const hash = await dailyHash(s, date);
  s.days["2026-11-02"].rides![0].result!.minutes = 65;
  assert.notEqual(await dailyHash(s, date), hash);
  s.days[date].entries[0].fat = null;
  const w = weekAnalysis(s, date);
  assert.equal(w.completeIntake.days, 1);
  assert.deepEqual(w.completeIntake.nutrition.fat, { knownGrams: null, missing: 1 });
  assert.equal(w.completeIntake.nutrition.energyPercent, null);
  assert.equal(w.deficit, daily.deficit);
});

test("whole-ride descent changes the net estimate while raw vendor kcal and HR do not", async () => {
  const { refreshRideEstimates } = await import("../lib/ride-energy");
  const s = defaultState(), d = makeDay(s, "2026-12-08");
  const ride = { id: "r", imageSet: "i", imageCount: 0, text: "第 1 圈：6.41 km｜坡度 -2.9%",
    result: { distanceKm: 6.41, minutes: 15, ascentM: 9, activeKcal: 900, description: "" } };
  d.rides = [ride]; d.entries = [food]; d.complete = true; d.mode = "cycle";
  refreshRideEstimates(d);
  const downhill = cyclingEnergy(d);
  assert.equal(downhill.source, "estimate");
  assert.equal(weekStats({ ...s, days: { [d.date]: d } }, "2026-12-07").complete.length, 1);
  ride.result.activeKcal = 1234;
  Object.assign(ride.result, { training: { averageHr: 185 } });
  refreshRideEstimates(d);
  assert.deepEqual(cyclingEnergy(d), downhill);
  ride.text = ""; Object.assign(ride.result, { startElevationM: 20, endElevationM: 29 });
  refreshRideEstimates(d);
  assert.ok(cyclingEnergy(d).kcal > downhill.kcal);
  assert.equal(ride.result.activeKcal, 1234);
  const expected = (riderKg: number) => Math.round((6410 * (.007*(riderKg+15)*9.81 + .5*1.2*.55*(6410/900)**2) +
    (riderKg+15)*9.81*9) / (4184*.97*.21) - (10*d.snapshot.weight + 6.25*d.snapshot.height - 5*d.snapshot.age + 5)*15/1440);
  assert.equal(cyclingEnergy(d).kcal, expected(d.snapshot.weight));
  refreshRideEstimates(d, 95);
  assert.equal(cyclingEnergy(d).kcal, expected(95));
  assert.ok(expected(95) < expected(d.snapshot.weight));
});

test("first calibration skips the early weigh-ins and fits later raw weights", () => {
  const s = defaultState();
  const start = "2026-12-01";
  for (let i = 0; i <= 28; i++) {
    const date = addDays(start, i), d = makeDay(s, date);
    d.entries = [{ ...food, kcal: expenditure(d, d.snapshot.weight, 0) - 770 }];
    d.complete = true; s.days[date] = d;
    s.weights.push({ date, id: date, note: "", kg: i < 7 ? 105-i*.5 : 102-(i-7)*.1 });
  }
  assert.match(calibration(s, "2026-12-28").reason, /需要/);
  const fitted = calibration(s, "2026-12-29");
  assert.ok(Math.abs(fitted.value) < 1e-8);
  assert.match(fitted.reason, /保守校准/);
});

test("meal time defaults use the journal date and Tokyo mealtime", async () => {
  const { recordedMealTime } = await import("../lib/meal-time");
  const time = new Date("2026-12-10T03:04:00Z");
  assert.equal(recordedMealTime("2026-12-10", "lunch", time)?.time, "12:04");
  assert.equal(recordedMealTime("2026-12-09", "lunch", time), undefined);
  assert.equal(recordedMealTime("2026-12-10", "dinner", time), undefined);
});

test("a downhill section cannot pay for later flat kilometres; grouped input sums independent rides", async () => {
  const { estimateRide } = await import("../lib/ride-energy");
  const day = makeDay(defaultState(), "2026-12-09");
  const result = { distanceKm: 30, minutes: 90, ascentM: 60, descentM: 245, downhillKm: 8, activeKcal: null, description: "" };
  const ride = { id: "a", imageSet: "i", imageCount: 0, text: "", result };
  const kcal = estimateRide(ride, day.snapshot)!.kcal!;
  const spread = estimateRide({ ...ride, result: { ...result, downhillKm: 30 } }, day.snapshot)!.kcal!;
  assert.ok(kcal > spread);
  const grouped = { ...ride, result: { ...result, distanceKm: 60, minutes: 180, ascentM: 120, legs: [result, result] } };
  assert.equal(estimateRide(grouped, day.snapshot)!.kcal, 2 * kcal);
});

test("calibration closes the remaining gap at most once every seven days", () => {
  const s = defaultState(), start = "2026-12-01";
  for (let i = 0; i <= 36; i++) {
    const date = addDays(start, i), d = makeDay(s, date);
    d.complete = true;
    // Observed loss corresponds to 770 kcal/day; baseline underestimates by 100.
    d.entries = [{ ...food, kcal: expenditure(d, d.snapshot.weight, 0) - 670 }];
    s.days[date] = d;
    s.weights.push({ date, id: date, note: "", kg: 105 - i * 0.1 });
  }
  const value = (date: string) => Math.round(calibration(s, date).value * 100) / 100;
  assert.equal(value("2026-12-29"), 35);
  assert.equal(value("2027-01-04"), 35);
  assert.equal(value("2027-01-05"), 57.75);
  s.weights = s.weights.filter(w => w.date !== "2027-01-05");
  assert.equal(value("2027-01-05"), 35);
  assert.equal(value("2027-01-06"), 57.75);
});
