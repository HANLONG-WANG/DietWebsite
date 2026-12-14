import {
  addDays,
  cyclingEnergy,
  expenditure,
  rideTotals,
  totals,
  usableDay,
  weekStats,
  trend,
} from "./model";
import {
  activeRides,
  segmentMetrics,
  weeklyLoad,
  recordedRecovery,
  compareTest,
} from "./cycling-evidence";
import { dayPlan } from "./energy-plan";
import type { Day, Entry, State } from "./types";

// Older backups retain whole-ride estimates. Report inputs contain only the recorded evidence.
export function reportDay(day: Day): Day {
  if (!day.rides?.some(ride => ride.estimate)) return day;
  return { ...day, rides: day.rides.map(ride => {
    const recorded = { ...ride };
    delete recorded.estimate;
    return recorded;
  }) };
}

export function nutrition(entries: Entry[]) {
  const total = totals(entries);
  function macro(key: "protein" | "fat" | "carbs") {
    // A known subtotal from partly known lines still counts as missing for this nutrient.
    const missing = entries.filter((e) => e[key] === null || e.incomplete?.includes(key)).length;
    return {
      knownGrams: missing === entries.length ? null : total[key],
      missing,
    };
  }
  const energy = total.protein * 4 + total.fat * 9 + total.carbs * 4;
  return {
    entries: entries.length,
    kcal: entries.length ? total.kcal : null,
    protein: macro("protein"),
    fat: macro("fat"),
    carbs: macro("carbs"),
    // Percent of energy from the three macros. Label calories may have a different total.
    energyPercent:
      !energy || total.unknown
        ? null
        : {
            protein: (400 * total.protein) / energy,
            fat: (900 * total.fat) / energy,
            carbs: (400 * total.carbs) / energy,
          },
  };
}

export function ridingDay(s: State, d: Day, weights = trend(s, d.date), textLimit = 1000) {
  const rides = activeRides(d);
  if (!rides.length)
    return {
      date: d.date,
      mode: d.mode,
      sleep: d.sleep,
      feeling: d.feeling,
      note: d.note,
      rides: [],
      totals: rideTotals([]),
    };
  const prior = s.days[addDays(d.date, -1)];
  const last = weights.findLast((w) => w.date <= d.date);
  const riderKg = last ? (last.date === d.date ? last.kg : last.trend) : null;
  const massKg = riderKg === null ? null : riderKg + 12;
  return {
    date: d.date,
    mode: d.mode,
    sleep: d.sleep,
    feeling: d.feeling,
    note: d.note,
    recoveryFromFields: recordedRecovery(d, prior),
    massKg,
    weightDate: last?.date ?? null,
    weightSource: last
      ? last.date === d.date
        ? "measured"
        : "smoothed"
      : null,
    previousDay: prior
      ? {
          date: prior.date,
          complete: prior.complete,
          feeling: prior.feeling,
          note: prior.note,
          rides: rideTotals(activeRides(prior)),
        }
      : null,
    rides: rides.map((r) => ({
      id: r.id,
      result: r.result,
      imageCount: r.imageCount,
      text: r.text.slice(0, textLimit),
      textContinues: r.text.length > textLimit,
      segmentMetrics: r.result?.training?.segment
        ? segmentMetrics(r.result.training.segment, massKg)
        : null,
      averageKmh:
        r.result?.minutes && r.result.distanceKm != null
          ? (60 * r.result.distanceKm) / r.result.minutes
          : null,
    })),
    totals: rideTotals(rides),
  };
}

export function structuredComparisons(s: State, record: Day) {
  const rides = activeRides(record).filter((r) => r.result?.training?.segment);
  if (!rides.length) return undefined;
  const weights = trend(s, record.date);
  const current = ridingDay(s, record, weights);
  const earlier = Object.values(s.days)
    .filter(
      (d) =>
        d.date <= record.date &&
        activeRides(d).some((r) => r.result?.training?.segment),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return rides.map((r) => {
    const training = r.result!.training!;
    const matches = [];
    let firstExclusion;
    for (const day of earlier) {
      const prior = ridingDay(s, day, weights);
      const candidates = prior.rides
        .filter((p) => p.result?.training?.segment && p.id !== r.id)
        .sort((a, b) =>
          (b.result?.training?.departure ?? "").localeCompare(
            a.result?.training?.departure ?? "",
          ),
        );
      for (const candidate of candidates) {
        const other = candidate.result!.training!;
        if (
          day.date === record.date &&
          (!other.departure ||
            !training.departure ||
            other.departure >= training.departure)
        )
          continue;
        const result = compareTest(
          {
            training,
            massKg: current.massKg ?? null,
            recovery: current.recoveryFromFields ?? null,
          },
          {
            training: other,
            massKg: prior.massKg ?? null,
            recovery: prior.recoveryFromFields ?? null,
          },
        );
        if ("reason" in result) {
          firstExclusion ??= {
            date: day.date,
            id: candidate.id,
            reason: result.reason,
          };
        } else
          matches.push({
            date: day.date,
            id: candidate.id,
            ...result,
            ef: candidate.segmentMetrics?.ef ?? null,
          });
        if (matches.length >= 3) break;
      }
      if (matches.length >= 3) break;
    }
    const baselineEF =
      matches.length === 3 && matches.every((m) => m.ef !== null)
        ? matches.reduce((sum, m) => sum + m.ef!, 0) / 3
        : null;
    return { id: r.id, matches, firstExclusion, baselineEF };
  });
}

export function ridingHistory(s: State, day: string) {
  const weights = trend(s, day);
  return Object.values(s.days)
    .filter((d) => d.date < day && activeRides(d).length)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5)
    .map((d) => ridingDay(s, d, weights));
}

// Older matching segments may sit outside the latest five ride days. Keep the index
// small; read the original ride and that day's recovery context only when needed.
export function rideIndex(s: State, before: string) {
  return Object.values(s.days)
    .filter((d) => d.date < before && activeRides(d).length)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((d) => ({
      date: d.date,
      updatedAt: d.updatedAt,
      previousDayUpdatedAt: s.days[addDays(d.date, -1)]?.updatedAt,
      rides: activeRides(d).map((r) => ({
        id: r.id,
        segment: r.result?.training?.segment?.name ?? null,
      })),
    }));
}

export function weekAnalysis(s: State, week: string) {
  const end = addDays(week, 6);
  const days = Object.values(s.days)
    .filter((d) => d.date >= week && d.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const complete = days.filter((d) => usableDay(s, d));
  const rides = days.flatMap(activeRides);
  const weights = trend(s, end);
  function intakeGroup(group: Day[]) {
    const nutrients = nutrition(group.flatMap((d) => d.entries));
    return {
      dates: group.map((d) => d.date),
      days: group.length,
      nutrition: nutrients,
      averageKcal:
        nutrients.kcal === null ? null : nutrients.kcal / group.length,
    };
  }
  const deficit = complete.length
    ? complete.reduce(
        (sum, d) => sum + expenditure(d) - totals(d.entries).kcal,
        0,
      )
    : null;
  return {
    week,
    end,
    cyclingLoad: weeklyLoad(s, week),
    planComparison: weekStats(s, week).planComparison,
    recordedDays: days.length,
    completeIntake: intakeGroup(complete),
    withRecordedRides: intakeGroup(
      complete.filter((d) => activeRides(d).length),
    ),
    withoutRecordedRides: intakeGroup(
      complete.filter((d) => !activeRides(d).length),
    ),
    ridingDays: days
      .filter((d) => activeRides(d).length)
      .map((d) => ridingDay(s, d, weights)),
    cycling: rideTotals(rides),
    daily: days.map((d) => ({
      date: d.date,
      complete: d.complete,
      usable: usableDay(s, d),
      plan: dayPlan(s, d, expenditure(d)),
      nutrition: nutrition(d.entries),
      expenditure: expenditure(d),
      cyclingEnergy: cyclingEnergy(d),
      feeling: d.feeling,
      sleep: d.sleep,
    })),
    deficit,
    fatEquivalentKg: deficit === null ? null : deficit / 7700,
  };
}
