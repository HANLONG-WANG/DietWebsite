import type { Day, Ride, Snapshot } from "./types";

// These constants and terrain rules are versioned together. Work is in joules.
export const rideModelVersion = "still-air-v3";
const bikeMassKg = 15, gravity = 9.81, rolling = 0.007;
const airDensity = 1.2, dragArea = 0.55, drivetrain = 0.97, grossEfficiency = 0.21;
// Both directions of the school commute show ~187 m of endpoint difference
// in full-distance lap grades. Only apply it to an identified direction.
const schoolRiseM = 187;
// Reference downhill grade for summaries without a measured descending distance.
const descentGrade = 0.03;

export const resting = (s: Snapshot) =>
  10 * s.weight + 6.25 * s.height - 5 * s.age + (s.sex === "male" ? 5 : -161);

function elevation(ride: Ride) {
  const r = ride.result!;
  if (r.descentM != null)
    return { delta: r.ascentM! - r.descentM, source: "descent" };
  if (r.startElevationM != null && r.endElevationM != null)
    return { delta: r.endElevationM - r.startElevationM, source: "endpoints" };
  // Lap grades are usable only when the lap covers the whole ride. Named
  // Strava segments can overlap and commonly cover only a fraction of a ride.
  for (const line of ride.text.split("\n")) {
    const lap = line.match(/^\s*(?:第?\s*\d+\s*圈|圈\s*\d+)[｜|：:]\s*(?:距离\s*)?([\d.]+)\s*km\b/i);
    const grade = line.match(/(?:平均)?坡度\s*[:：]?\s*([+−-]?[\d.]+)\s*%/);
    if (lap && grade && Math.abs(Number(lap[1]) - r.distanceKm!) <= 0.025)
      return { delta: Number(lap[1]) * 10 * Number(grade[1].replace("−", "-")), source: "whole-lap-grade" };
  }
  if (r.route) return { delta: r.route === "home-school" ? schoolRiseM : -schoolRiseM, source: r.route };
  // The uphill test segment identifies the short ride to school. Its own
  // grade must never be extrapolated to the entire trip.
  if (r.distanceKm! >= 5.5 && r.distanceKm! <= 7 && r.ascentM! >= 175 &&
      (r.training?.segment || ride.text.includes("バーミヤンから関大前")))
    return { delta: schoolRiseM, source: "home-school" };
  return null;
}

function netKcal(distanceKm: number, minutes: number, ascentM: number, delta: number, snapshot: Snapshot, riderKg: number, downhillKm?: number) {
  const metres = distanceKm * 1000, speed = metres / (minutes * 60);
  if (!Number.isFinite(delta) || delta > ascentM + 5 || speed > 120 / 3.6) return;
  if (downhillKm != null && downhillKm > distanceKm) return;
  const totalMassKg = riderKg + bikeMassKg;
  const resistanceN = rolling * totalMassKg * gravity + 0.5 * airDensity * dragArea * speed ** 2;
  const descentM = Math.max(0, ascentM - delta);
  const downhillM = downhillKm == null ? Math.min(metres, descentM / descentGrade) : downhillKm * 1000;
  // Gravity offsets resistance only while descending. Surplus potential
  // energy dissipated by braking cannot propel the flat part of the ride.
  const downhillWork = Math.max(0, resistanceN * downhillM - totalMassKg * gravity * descentM);
  const wheelJ = totalMassKg * gravity * ascentM + resistanceN * (metres - downhillM) + downhillWork;
  const grossKcal = wheelJ / (4184 * drivetrain * grossEfficiency);
  return Math.max(0, Math.round(grossKcal - resting(snapshot) * minutes / 1440));
}

export function estimateRide(ride: Ride, snapshot: Snapshot, riderKg = snapshot.weight): Ride["estimate"] {
  const r = ride.result;
  if (!r?.minutes || !r.distanceKm || r.ascentM == null) return;
  if (r.legs) {
    // Only complete, non-overlapping activity summaries belong here, never
    // segments or personal bests. Check against the retained original total.
    const sum = (key: "distanceKm" | "minutes" | "ascentM") => r.legs!.reduce((n, leg) => n + leg[key], 0);
    if (Math.abs(sum("distanceKm") - r.distanceKm) > 0.1 ||
        Math.abs(sum("minutes") - r.minutes) > 1 ||
        Math.abs(sum("ascentM") - r.ascentM) > 2) return;
    let kcal = 0;
    for (const leg of r.legs) {
      const value = netKcal(leg.distanceKm, leg.minutes, leg.ascentM, leg.ascentM - leg.descentM, snapshot, riderKg, leg.downhillKm);
      if (value == null) return;
      kcal += value;
    }
    return { version: rideModelVersion, kcal, elevationSource: "individual-activities" };
  }
  const terrain = elevation(ride);
  if (!terrain) return;
  const kcal = netKcal(r.distanceKm, r.minutes, r.ascentM, terrain.delta, snapshot, riderKg, r.downhillKm);
  if (kcal == null) return;
  return { version: rideModelVersion, kcal, elevationSource: terrain.source };
}

export function refreshRideEstimates(day: Day, measuredKg?: number) {
  for (const ride of day.rides ?? []) {
    const estimate = estimateRide(ride, day.snapshot, measuredKg);
    if (ride.result) ride.estimate = estimate ?? { version: rideModelVersion, kcal: null, elevationSource: "insufficient-input" };
    else delete ride.estimate;
  }
}

export function rideEnergy(ride: Ride) {
  const r = ride.result;
  if (r?.activeKcal != null && r.deviceSource)
    return { source: "device" as const, kcal: r.activeKcal };
  if (ride.estimate?.kcal != null)
    return { source: "estimate" as const, kcal: ride.estimate.kcal };
  return null;
}
