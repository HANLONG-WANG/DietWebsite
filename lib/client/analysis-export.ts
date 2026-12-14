/// <reference types="vite/client" />
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import guide from "../../docs/analysis-export.md?raw";
import cyclingRules from "../../public/cycling-analysis.md?raw";
import { MEALS, MODEL, MODES } from "../data";
import { monday, today } from "../dates";
import { weeklyLoad } from "../cycling-evidence";
import { dayPlan } from "../energy-plan";
import { calibration, cyclingEnergy, expenditure, resting, trend, usableDay } from "../model";
import { nutrition, ridingDay } from "../report-analysis";
import type { AnalysisSnapshot } from "../types";
import { coverage, entryGap, entryLines } from "../ingredient-usage";
import { batchStatus, movements, r1, TAKE_MODES } from "../kitchen";

type ImageFile = { path: string; url: string };
type ImageOptions = { signal: AbortSignal; progress: (done: number, total: number) => void };

export async function analysisArchive(
  { state, photos, revision }: AnalysisSnapshot,
  images?: ImageOptions,
) {
  const exportedAt = new Date().toISOString();
  const asOf = today();
  const pending = new Set(state.pendingFoodDays);
  const dates = [...new Set([
    ...Object.keys(state.days),
    ...state.weights.map(w => w.date),
    ...photos.map(p => p.date),
    ...pending,
  ])].sort();
  const weights = trend(state, dates.at(-1) ?? asOf);
  const measured = new Map(weights.map(w => [w.date, w]));
  const files: ImageFile[] = [];

  function attachments(kind: "rides" | "food-photos", date: string, id: string, count: number) {
    if (!images) return [];
    return Array.from({ length: count }, (_, i) => {
      const path = `images/${kind}/${date}/${id}-${i + 1}.jpg`;
      const params = new URLSearchParams({ day: date, id, image: String(i) });
      files.push({ path, url: `/api/${kind}?${params}` });
      return path;
    });
  }

  const days = [];
  const entries = [];
  const rides = [];
  const usage = [];
  // Only dates, numbers and booleans go into CSV. Preserve free text and nulls in JSONL.
  const columns = [
    "date", "kg", "trendKg", "complete", "pendingFood", "usable", "intakeKcal",
    "proteinG", "fatG", "carbsG", "expenditureKcal", "deficitKcal", "plannedDeficitKcal",
    "cyclingKcal", "rides", "pendingRides", "distanceKm", "minutes", "sleepHours",
    "itemizedKcal", "itemizedShare",
  ];
  const overview = [columns.join(",")];
  for (const date of dates) {
    const weight = measured.get(date);
    const day = state.days[date];
    const row = [date, weight?.kg, weight?.trend, day?.complete, pending.has(date)];
    if (!day) {
      row.length = columns.length;
      overview.push(row.join(","));
      continue;
    }
    const usable = usableDay(state, day);
    const intake = nutrition(day.entries);
    const burn = expenditure(day);
    const cycling = cyclingEnergy(day);
    const plan = dayPlan(state, day, burn);
    const deficit = usable && intake.kcal !== null ? burn - intake.kcal : null;
    const riding = ridingDay(state, day, weights, Infinity);
    const totals = riding.totals;
    const grams = (macro: typeof intake.protein) =>
      macro.missing ? null : macro.knownGrams;
    const itemized = coverage(state, [day]);
    overview.push([
      ...row, usable, intake.kcal, grams(intake.protein), grams(intake.fat),
      grams(intake.carbs), burn, deficit, plan.deficit, cycling.kcal,
      totals.count, totals.pending, totals.distanceKm.total, totals.minutes.total, day.sleep,
      itemized.itemizedKcal, itemized.itemizedShare === null ? null : r1(itemized.itemizedShare * 100) / 100,
    ].join(","));

    days.push({
      date, mode: day.mode, activity: day.activity, snapshot: day.snapshot,
      branch: day.branch, historicalIntake: day.historicalIntake,
      complete: day.complete, pendingFood: pending.has(date), usable,
      sleep: day.sleep, feeling: day.feeling, note: day.note, updatedAt: day.updatedAt,
      nutrition: intake, plan, restingKcal: resting(day.snapshot),
      expenditureKcal: burn, deficitKcal: deficit, cyclingEnergy: cycling,
      rideTotals: totals, recoveryFromFields: riding.recoveryFromFields,
      massKg: riding.massKg, weightDate: riding.weightDate, weightSource: riding.weightSource,
      ingredientCoverage: itemized,
    });
    for (const entry of day.entries) {
      const gap = entryGap(state, date, entry);
      entries.push({ date, ...entry, ...(gap ? { lineTotals: gap } : {}) });
      usage.push(...entryLines(state, date, entry));
    }
    for (const ride of riding.rides) {
      rides.push({
        date, ...ride,
        images: attachments("rides", date, ride.id, ride.imageCount),
      });
    }
  }
  const foodPhotos = photos.map(photo => ({
    ...photo,
    images: attachments("food-photos", photo.date, photo.id, photo.imageCount),
  }));
  const loads = [...new Set(dates.map(monday))].map(week => weeklyLoad(state, week));
  // Pantry: batches with their current state, and every movement out of them in time order.
  const moves = movements(state);
  const batches = (state.batches ?? []).map((b) => {
    const status = batchStatus(b, moves.get(b.id));
    return { ...b, remaining: status.remaining, remainingWeight: status.remainingWeight, gramsPerShare: status.gramsPerShare };
  });
  const stockMovements = (state.batches ?? []).flatMap((b) => [
    ...(moves.get(b.id) ?? []).map((m) => ({
      batch: b.id, batchName: b.name, at: m.take.at, kind: m.kind, date: m.date ?? null, owner: m.owner,
      mode: m.take.mode, modeLabel: TAKE_MODES[m.take.mode], value: m.take.value, share: m.take.share,
      kcal: r1(b.kcal * m.take.share),
    })),
    ...b.events.flatMap((e) => (e.kind === "calibrate" ? [{ batch: b.id, batchName: b.name, at: e.at, kind: "calibrate", weightG: e.weight }] : [])),
    ...(b.revisions ?? []).map((r) => ({ batch: b.id, batchName: b.name, at: r.at, kind: "correction", before: r.before, days: r.days })),
  ]).sort((a, b) => a.at.localeCompare(b.at));
  const tables = {
    "days.jsonl": days,
    "weights.jsonl": weights,
    "food_entries.jsonl": entries,
    "food_photos.jsonl": foodPhotos,
    "ingredient_usage.jsonl": usage,
    "food_library.jsonl": state.foods.filter((f) => !f.recipe),
    "recipes.jsonl": state.foods.filter((f) => f.recipe),
    "food_batches.jsonl": batches,
    "stock_movements.jsonl": stockMovements,
    "rides.jsonl": rides,
    "weekly_load.jsonl": loads,
    "daily_reviews.jsonl": state.dailyReviews ?? [],
    "weekly_reviews.jsonl": state.reviews,
  };
  const context = {
    profile: state.profile, plans: state.plans ?? null,
    calibration: calibration(state, asOf),
    modes: Object.fromEntries(Object.entries(MODES).map(([key, { name, activity, cycling }]) =>
      [key, { name, activity, cycling }])),
    meals: MEALS,
  };
  const manifest = {
    format: "daily-balance-analysis", version: 2, exportedAt, asOf,
    timezone: "Asia/Tokyo", revision, model: MODEL,
    firstDate: dates[0] ?? null, lastDate: dates.at(-1) ?? null,
    pendingFoodDays: [...pending].sort(), includesImages: !!images, imageCount: files.length,
    ingredientCoverage: coverage(state, Object.values(state.days)),
    rows: {
      "daily.csv": dates.length,
      ...Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length])),
    },
  };

  // Store JPEGs one at a time. Blob parts let the browser release the JS buffers.
  const parts: Blob[] = [];
  const zip = new Zip((error, data) => {
    if (error) throw error;
    parts.push(new Blob([data]));
  });
  function write(name: string, text: string) {
    const file = new ZipDeflate(name);
    zip.add(file);
    file.push(strToU8(text), true);
  }
  write("README.md", guide);
  write("manifest.json", JSON.stringify(manifest, null, 2));
  write("context.json", JSON.stringify(context, null, 2));
  write("cycling-analysis.md", cyclingRules);
  write("daily.csv", overview.join("\r\n") + "\r\n");
  for (const [name, rows] of Object.entries(tables)) {
    write(name, rows.map(row => JSON.stringify(row) + "\n").join(""));
  }
  if (images) {
    for (const [i, { path, url }] of files.entries()) {
      images.progress(i + 1, files.length);
      const response = await fetch(url, { signal: images.signal, cache: "no-store" });
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/jpeg"))
        throw Error(`无法读取 ${path}，请重试或取消勾选图片后导出。`);
      const file = new ZipPassThrough(path);
      zip.add(file);
      file.push(new Uint8Array(await response.arrayBuffer()), true);
    }
  }
  zip.end();
  return new Blob(parts, { type: "application/zip" });
}
