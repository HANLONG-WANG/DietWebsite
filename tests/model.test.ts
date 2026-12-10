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
import { dailyHash, dailyInputs } from "../lib/daily-report";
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

test("historical and imported rides use the daily preset or explicit override", () => {
  const s = defaultState(), d = makeDay(s, "2026-11-02");
  d.mode = "cycle";
  d.snapshot.weight = 84;
  const ride = { id: crypto.randomUUID(), text: "", imageSet: crypto.randomUUID(), imageCount: 1,
    result: { distanceKm: 15, minutes: 40, activeKcal: 370, deviceSource: "verified-device" as const, ascentM: 0, description: "通勤" },
    estimate: { version: "still-air-v1", kcal: 260, elevationSource: "endpoints" } };
  d.rides = [ride, { ...ride, id: crypto.randomUUID(), result: null }];
  d.complete = true;
  d.entries = [food];
  s.days[d.date] = d;
  const imported = backupSchema.parse({ state: s, revision: 0 }).state;
  const report = dailyInputs(imported, d.date);
  assert.deepEqual(report.cyclingEnergy, { source: "model", kcal: 320 });
  assert.equal(report.deficit, expenditure(d) - food.kcal);
  assert.equal(report.record!.rides![0].estimate, undefined);
  assert.deepEqual(imported.days[d.date].rides![0].estimate, ride.estimate);
  assert.equal(report.cycling.pending, 1);
  assert.deepEqual(report.cycling.activeKcal, { total: 370, count: 1 });
  assert.deepEqual(report.cycling.ascentM, { total: 0, count: 1 });
  d.activity.cycling = 600;
  assert.deepEqual(cyclingEnergy(d), { source: "manual", kcal: 480 });
  d.activity.cycling = 0;
  assert.deepEqual(cyclingEnergy(d), { source: "manual", kcal: 0 });
  d.activity.cycling = null;
  d.mode = "rest";
  assert.deepEqual(cyclingEnergy(d), { source: "model", kcal: 0 });
});
test("daily reports depend on that day's sources and exclude saved reports", async () => {
  const s = defaultState(), day = "2026-11-02";
  s.days[day] = makeDay(s, day);
  s.days[day].updatedAt = "2026-11-02T10:00:00.000Z";
  const hash = await dailyHash(s, day);
  // An archived v26 report for this unchanged, ride-free day stays current.
  assert.equal(hash, "fa4d4ec224ba266627d5e07098be41fcc838da62aad80a78061c3825dfb1ee7b");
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

test("calibration waits for every ride even with a manual override; recognized rides need no kcal", () => {
  const s = defaultState(), start = "2026-12-01", asOf = addDays(start, 28);
  for (let i = 0; i <= 28; i++) {
    const date = addDays(start, i);
    s.weights.push({ date, id: date, note: "", kg: 105 });
    if (i < 7 || i === 28) continue;
    const d = makeDay(s, date);
    d.mode = "cycle";
    d.complete = true;
    d.entries = [{ ...food, kcal: expenditure(d, 105, 0) + 100 }];
    s.days[date] = d;
  }
  const d = s.days["2026-12-08"];
  assert.equal(calibration(s, asOf).value, 35);
  const result = { distanceKm: 5, minutes: 20, ascentM: null, activeKcal: null, description: "通勤" };
  d.rides = [
    { id: "first", imageSet: "first", imageCount: 0, text: "", result },
    { id: "second", imageSet: "second", imageCount: 0, text: "", result: null },
  ];
  assert.equal(calibration(s, asOf).value, 0);
  d.activity.cycling = 300;
  assert.equal(calibration(s, asOf).value, 0);
  assert.ok(weekStats(s, "2026-12-07").complete.includes(d));
  d.rides[1].result = result;
  assert.ok(Math.abs(calibration(s, asOf).value - 0.35 * (100 + 100 / 21)) < 1e-8);
  d.activity.cycling = null;
  assert.equal(calibration(s, asOf).value, 35);
  s.pendingFoodDays = [d.date];
  assert.equal(calibration(s, asOf).value, 0);
  assert.ok(!weekStats(s, "2026-12-07").complete.includes(d));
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

test("manual entries take the Tokyo clock at save time, including late meals and snacks", async () => {
  const { recordedMealTime } = await import("../lib/meal-time");
  assert.deepEqual(recordedMealTime(new Date("2026-12-10T14:45:00Z")), { time: "23:45", source: "recorded" });
});
