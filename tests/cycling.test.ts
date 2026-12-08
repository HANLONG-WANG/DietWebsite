import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compareTest,
  segmentMetrics,
  weeklyLoad,
} from "../lib/cycling-evidence";
import { defaultState } from "../lib/data";
import { makeDay } from "../lib/model";
import type { RideTraining } from "../lib/types";

test("same test segment respects comparison boundaries, intent and missing readings", () => {
  const segment = {
    name: "バーミヤンから関大前" as const,
    movingSeconds: 500,
    averageHr: 150,
  };
  const training: RideTraining = {
    departure: "07:00",
    temperatureC: 12,
    segment,
  };
  const prior = { training, recovery: true, massKg: 112 };
  const current = {
    training: {
      ...training,
      departure: "10:00",
      temperatureC: 20,
      segment: { ...segment, movingSeconds: 470 },
    },
    recovery: true,
    massKg: 110,
  };
  const result = compareTest(current, prior);
  assert.equal(result.conclusion, "进步");
  assert.ok(
    "weightSeconds" in result &&
      Math.abs(result.weightSeconds! - 500 * (1 - 110 / 112)) < 0.00001,
  );
  assert.equal(
    compareTest(
      { ...current, training: { ...current.training, intent: "pushed" } },
      prior,
    ).conclusion,
    "更用力",
  );
  assert.equal(
    compareTest(
      { ...current, training: { ...current.training, temperatureC: 21 } },
      prior,
    ).conclusion,
    "不可比",
  );
  assert.equal(
    compareTest({ ...current, recovery: null }, prior).conclusion,
    "不可比",
  );
  assert.equal(compareTest(prior, prior).conclusion, "持平");
  const p = segmentMetrics(segment, 112);
  assert.ok(Math.abs(p.power! - 204.283) < 0.001);
  assert.equal(p.ef, p.power! / 150);
  assert.equal(segmentMetrics(segment, null).power, null);
});

test("weekly load uses prior calendar weeks and never fills a missing effort with zero", () => {
  const s = defaultState();
  for (const [date, points] of [
    ["2026-11-09", 80],
    ["2026-11-23", 120],
    ["2026-12-07", 131],
  ] as const) {
    const d = (s.days[date] = makeDay(s, date));
    d.rides = [
      {
        id: date,
        text: "",
        imageSet: "",
        imageCount: 0,
        result: {
          minutes: null,
          ascentM: null,
          activeKcal: null,
          description: "",
          distanceKm: null,
          training: { relativeEffort: points },
        },
      },
    ];
  }
  const w = weeklyLoad(s, "2026-12-07");
  assert.equal(w.baseline, 100);
  assert.equal(w.change, 0.31);
  assert.equal(w.largestShare, 1);
  delete s.days["2026-12-07"].rides![0].result!.training;
  const missing = weeklyLoad(s, "2026-12-07");
  assert.equal(missing.current.total, null);
  assert.equal(missing.change, null);
  assert.equal(missing.largestShare, null);
});
