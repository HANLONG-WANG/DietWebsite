import type { Day } from "./types";

import { refreshRideEstimates } from "./ride-energy";

type Chunk = { id: string; body: string };
export function storeDay(day: Day, measuredKg?: number) {
  refreshRideEstimates(day, measuredKg);
  const chunks: Chunk[] = [];
  const rides = day.rides?.map((ride) => {
    let index = 0;
    for (const [body] of ride.text.matchAll(/[\s\S]{1,16000}/gu)) {
      chunks.push({
        id: `${day.date}/${ride.id}/${String(index++).padStart(8, "0")}`,
        body,
      });
    }
    return { ...ride, text: "" };
  });
  return { data: JSON.stringify(rides ? { ...day, rides } : day), chunks };
}

export function hydrateDay(data: string, chunks: Chunk[]) {
  const day: Day = JSON.parse(data);
  for (const chunk of chunks) {
    const ride = day.rides?.find((r) => r.id === chunk.id.split("/")[1]);
    if (!ride) throw Error("骑行长文缺少关联记录");
    ride.text += chunk.body;
  }
  return day;
}
