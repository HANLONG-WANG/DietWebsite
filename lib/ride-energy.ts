import type { Day, Ride, Snapshot } from "./types";

// These constants and terrain rules are versioned together. Work is in joules.
export const rideModelVersion = "still-air-v1";
const totalMassKg = 117, gravity = 9.81, rolling = 0.005;
const airDensity = 1.2, dragArea = 0.4, drivetrain = 0.97, grossEfficiency = 0.24;
// Both directions of the school commute show ~187 m of endpoint difference
// in full-distance lap grades. Only apply it to an identified direction.
const schoolRiseM = 187;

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

export function estimateRide(ride: Ride, snapshot: Snapshot): Ride["estimate"] {
  const r = ride.result;
  if (!r?.minutes || !r.distanceKm || r.ascentM == null) return;
  const metres = r.distanceKm * 1000, speed = metres / (r.minutes * 60);
  if (speed > 120 / 3.6) return;
  const terrain = elevation(ride);
  if (!terrain || !Number.isFinite(terrain.delta) || terrain.delta > r.ascentM + 5) return;
  const resistance = metres * (rolling * totalMassKg * gravity + 0.5 * airDensity * dragArea * speed ** 2);
  // Summary approximation: gravity can supply resistance downhill. The work
  // to lift the bike on actual climbs is still required on a rolling route.
  const wheelJ = Math.max(totalMassKg * gravity * r.ascentM, resistance + totalMassKg * gravity * terrain.delta);
  const grossKcal = wheelJ / (4184 * drivetrain * grossEfficiency);
  const kcal = Math.max(0, Math.round(grossKcal - resting(snapshot) * r.minutes / 1440));
  return { version: rideModelVersion, kcal, elevationSource: terrain.source };
}

export function refreshRideEstimates(day: Day) {
  for (const ride of day.rides ?? []) {
    const estimate = estimateRide(ride, day.snapshot);
    if (ride.result) ride.estimate = estimate ?? { version: rideModelVersion, kcal: null, elevationSource: "insufficient-input" };
    else delete ride.estimate;
  }
}

export function rideEnergy(ride: Ride) {
  const r = ride.result;
  if (r?.activeKcal != null && r.deviceSource)
    return { source: "device" as const, kcal: r.activeKcal };
  if (ride.estimate?.version === rideModelVersion && ride.estimate.kcal !== null)
    return { source: "estimate" as const, kcal: ride.estimate.kcal };
  return null;
}
