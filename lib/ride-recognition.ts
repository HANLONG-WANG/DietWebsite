import type { z } from "zod";
import { rideResult } from "./validation";
import { HttpError, load, readDay, mutateDay } from "./storage";
import { readImage } from "./uploaded-images";
import type { Ride } from "./types";

export function describe(day: string, ride: Ride) {
  return {
    day,
    id: ride.id,
    text: ride.text,
    result: ride.result,
    estimate: ride.estimate,
    status: ride.result ? "done" : "pending",
    images: Array.from(
      { length: ride.imageCount },
      (_, i) => `/api/rides?day=${day}&id=${ride.id}&image=${i}`,
    ),
  };
}

export async function listRides(owner: string | null, day: string | null) {
  const { state } = await load(owner);
  const days = day
    ? [state.days[day]].filter(Boolean)
    : Object.values(state.days);
  return {
    jobs: days.flatMap((d) =>
      (d.rides ?? [])
        .filter((r) => !r.deleting && (day || !r.result))
        .map((r) => describe(d.date, r)),
    ),
  };
}

export async function getRide(
  owner: string | null,
  day: string | null,
  id: string,
) {
  const ride =
    day && (await readDay(owner, day)).day?.rides?.find((r) => r.id === id);
  if (!ride || ride.deleting || !day)
    throw new HttpError(404, "未找到骑行记录");
  return ride;
}

export function rideImage(ride: Ride, index: number) {
  let offset = index;
  for (const batch of ride.imageBatches ?? [
    { set: ride.imageSet, count: ride.imageCount },
  ]) {
    if (offset < batch.count)
      return readImage(`rides/${batch.set}/${offset}.jpg`);
    offset -= batch.count;
  }
  throw new HttpError(404, "未找到截图");
}

export async function completeRide(
  owner: string | null,
  day: string,
  id: string,
  result: z.infer<typeof rideResult>,
) {
  const record = await mutateDay(owner, day, (d) => {
    const ride = d.rides?.find((r) => r.id === id);
    if (!ride || ride.deleting) throw new HttpError(404, "未找到骑行记录");
    if (!ride.result) ride.result = result;
    else {
      // A second pass can supply previously missing terrain or verified
      // provenance. Keep original readings, training and description.
      for (const key of ["legs", "descentM", "downhillKm", "startElevationM", "endElevationM", "route"] as const) {
        if (ride.result[key] == null && result[key] != null)
          Object.assign(ride.result, { [key]: result[key] });
      }
      if (result.deviceSource && result.activeKcal != null &&
          (ride.result.activeKcal == null || ride.result.activeKcal === result.activeKcal)) {
        ride.result.deviceSource ??= result.deviceSource;
        ride.result.activeKcal ??= result.activeKcal;
      }
    }
  });
  return describe(
    day,
    record.rides!.find((r) => r.id === id)!,
  );
}
