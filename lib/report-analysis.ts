import { addDays, cyclingEnergy, expenditure, rideTotals, totals, usableDay, weekStats } from "./model";
import { dayPlan } from "./energy-plan";
import type { Day, Entry, State } from "./types";

export function nutrition(entries: Entry[]) {
  const total = totals(entries);
  function macro(key: "protein" | "fat" | "carbs") {
    const missing = entries.filter(e => e[key] === null).length;
    return { knownGrams: missing === entries.length ? null : total[key], missing };
  }
  const energy = total.protein * 4 + total.fat * 9 + total.carbs * 4;
  return { entries: entries.length, kcal: entries.length ? total.kcal : null,
    protein: macro("protein"), fat: macro("fat"), carbs: macro("carbs"),
    // Percent of energy from the three macros. Label calories may have a different total.
    energyPercent: !energy || total.unknown ? null : {
      protein: 400 * total.protein / energy, fat: 900 * total.fat / energy, carbs: 400 * total.carbs / energy,
    },
  };
}

function activeRides(d: Day) { return (d.rides ?? []).filter(r => !r.deleting); }

export function ridingDay(d: Day) {
  const rides = activeRides(d);
  return { date: d.date, mode: d.mode, sleep: d.sleep, feeling: d.feeling, note: d.note,
    rides: rides.map(r => ({ id: r.id, result: r.result,
      text: r.text.slice(0, 1000), textContinues: r.text.length > 1000,
      averageKmh: r.result?.minutes && r.result.distanceKm != null ? 60 * r.result.distanceKm / r.result.minutes : null,
    })), totals: rideTotals(rides) };
}

export function ridingHistory(s: State, day: string) {
  return Object.values(s.days).filter(d => d.date < day && activeRides(d).length)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(ridingDay);
}

export function weekAnalysis(s: State, week: string) {
  const end = addDays(week, 6);
  const days = Object.values(s.days).filter(d => d.date >= week && d.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const complete = days.filter(d => usableDay(s,d));
  const rides = days.flatMap(activeRides);
  function intakeGroup(group: Day[]) {
    const nutrients = nutrition(group.flatMap(d => d.entries));
    return { dates: group.map(d => d.date), days: group.length, nutrition: nutrients,
      averageKcal: nutrients.kcal === null ? null : nutrients.kcal / group.length };
  }
  const deficit = complete.length ? complete.reduce((sum, d) => sum + expenditure(d) - totals(d.entries).kcal, 0) : null;
  return { week, end, planComparison: weekStats(s,week).planComparison, recordedDays: days.length, completeIntake: intakeGroup(complete),
    withRecordedRides: intakeGroup(complete.filter(d => activeRides(d).length)),
    withoutRecordedRides: intakeGroup(complete.filter(d => !activeRides(d).length)),
    ridingDays: days.filter(d => activeRides(d).length).map(ridingDay), cycling: rideTotals(rides),
    daily: days.map(d => ({ date: d.date, complete: d.complete, usable: usableDay(s,d), plan: dayPlan(s,d,expenditure(d)), nutrition: nutrition(d.entries),
      expenditure: expenditure(d), cyclingEnergy: cyclingEnergy(d), feeling: d.feeling, sleep: d.sleep })),
    deficit, fatEquivalentKg: deficit === null ? null : deficit / 7700,
  };
}
