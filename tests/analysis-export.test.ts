import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { analysisArchive } from "../lib/client/analysis-export";
import { dailyInputs } from "../lib/daily-report";
import { weekAnalysis } from "../lib/report-analysis";
import { defaultState } from "../lib/data";
import { makeDay } from "../lib/model";
import type { AnalysisSnapshot } from "../lib/types";
import { food } from "./sample-food";

const date = "2026-11-09";
function example(): AnalysisSnapshot {
  const state = defaultState();
  state.weights.push({ id: "w", date: "2026-11-08", kg: 98, note: "晨重" });
  const day = state.days[date] = makeDay(state, date);
  day.complete = true;
  day.activity.cycling = 0;
  day.entries.push({ ...food, fat: null, note: "饭后，补记\n第二行" });
  day.rides = [{
    id: "ride", text: "骑行".repeat(9000), imageSet: "private-storage-key", imageCount: 1,
    result: {
      minutes: 30, distanceKm: 9, ascentM: 100, activeKcal: 250,
      training: { relativeEffort: 15 }, description: "上学",
    },
  }];
  const next = state.days["2026-11-10"] = makeDay(state, "2026-11-10");
  next.complete = true;
  next.entries.push(food);
  state.pendingFoodDays = [next.date];
  return {
    state, revision: 12,
    photos: [{
      id: "photo", date: next.date, meal: "lunch", mealGroup: null,
      time: "12:30", timeSource: "upload", note: "未入账", grouping: "food",
      imageCount: 1, createdAt: "2026-11-10T03:30:00Z", completedAt: null,
    }],
  };
}

test("analysis ZIP keeps measurements, partial days and full ride evidence distinct", async () => {
  const snapshot = example();
  const feeling = snapshot.state.days[date].feeling = {
    精力: "有点累", 心情: "愉快", 其他感受: ["肌肉酸痛", "有干劲"],
  };
  assert.deepEqual(dailyInputs(snapshot.state, date).record?.feeling, feeling);
  assert.deepEqual(weekAnalysis(snapshot.state, date).daily[0].feeling, feeling);
  const archive = await analysisArchive(snapshot);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const read = (name: string) => strFromU8(files[name]);
  assert.equal(JSON.parse(read("manifest.json")).revision, 12);
  assert.match(read("README.md"), /daily.csv/);
  const [header, measured, complete, pending] = read("daily.csv").trimEnd().split("\r\n")
    .map(row => row.split(","));
  assert.equal(measured.length, header.length);
  assert.deepEqual(measured.slice(0, 4), ["2026-11-08", "98", "98", ""]);
  assert.equal(complete[header.indexOf("fatG")], "");
  assert.equal(complete[header.indexOf("cyclingKcal")], "0");
  assert.equal(pending[header.indexOf("usable")], "false");
  assert.equal(pending[header.indexOf("deficitKcal")], "");
  const day = JSON.parse(read("days.jsonl").split("\n")[0]);
  assert.deepEqual(day.feeling, feeling);
  assert.equal(day.recoveryFromFields, true);
  const ride = JSON.parse(read("rides.jsonl"));
  assert.equal(ride.text, snapshot.state.days[date].rides![0].text);
  assert.equal(ride.result.activeKcal, 250);
  assert.doesNotMatch(read("rides.jsonl"), /private-storage-key/);
  assert.ok(!Object.keys(files).some(name => name.startsWith("images/")));
});

test("opt-in images are linked to their corresponding ride and food photo group", async t => {
  t.mock.method(globalThis, "fetch", async (url: string) =>
    new Response(url.includes("/rides?") ? "ride" : "photo", {
      headers: { "Content-Type": "image/jpeg" },
    }));
  const archive = await analysisArchive(example(), {
    signal: new AbortController().signal, progress: () => {},
  });
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  for (const name of ["rides.jsonl", "food_photos.jsonl"]) {
    const record = JSON.parse(strFromU8(files[name]));
    assert.equal(strFromU8(files[record.images[0]]), record.id);
  }
});
