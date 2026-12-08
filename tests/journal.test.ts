import test from "node:test";
import assert from "node:assert/strict";
import { defaultState, template } from "../lib/data";
import { makeDay } from "../lib/model";
import { applyDay, Locked } from "../lib/journal-ops";
import { storeDay, hydrateDay } from "../lib/day-storage";
const day = makeDay(defaultState(), "2026-10-19");
const [food] = template("cycle", "fish");
test("日操作按编号幂等，保留识别条目", () => {
  const photo = { ...food, id: "photo-test-0" };
  const added = applyDay({ ...day, entries: [photo] }, { add: [food] }).day;
  assert.deepEqual(applyDay(added, { add: [food] }).day.entries, [photo, food]);
  const removed = applyDay(added, { remove: [food.id] }).day;
  assert.deepEqual(applyDay(removed, { remove: [food.id] }).day.entries, [
    photo,
  ]);
});
test("字段合并、条目冲突与记全锁定", () => {
  const op = {
    fields: {
      note: { before: "", after: "本地" },
      feeling: { before: "", after: "好" },
    },
  };
  const first = applyDay(day, op);
  assert.equal(first.day.note, "本地");
  assert.deepEqual(applyDay(first.day, op).conflicts, []);
  const conflict = applyDay({ ...day, note: "另一设备" }, op);
  assert.equal(conflict.day.feeling, "好");
  assert.equal(conflict.day.note, "另一设备");
  assert.equal(conflict.conflicts.length, 1);
  assert.equal(
    applyDay(day, {
      update: [{ before: food, after: { ...food, name: "修改" } }],
    }).conflicts.length,
    1,
  );
  assert.throws(() => applyDay({ ...day, complete: true }, op), Locked);
});
test("骑行长文按天分块，重复存取保持原文", () => {
  const ride = {
    id: "ride",
    imageSet: "set",
    imageCount: 0,
    text: "骑行🚲".repeat(9000),
    result: null,
  };
  const current = { ...day, rides: [ride] };
  const first = storeDay(current),
    second = storeDay(hydrateDay(first.data, first.chunks));
  assert.ok(first.chunks.length > 1);
  assert.equal(JSON.parse(first.data).rides[0].text, "");
  assert.deepEqual(hydrateDay(second.data, second.chunks), current);
});
import { append, replay, type Pending } from "../lib/client/journal-queue";
test("待同步字段保留首次 before，在最新确认日上重放", () => {
  const q: Pending[] = [];
  for (const [before, after] of [
    ["", "a"],
    ["a", "ab"],
  ])
    append(q, {
      opId: after,
      kind: "day",
      date: day.date,
      op: { fields: { note: { before, after } } },
    });
  assert.equal(q.length, 1);
  assert.deepEqual(q[0].kind === "day" && q[0].op, {
    fields: { note: { before: "", after: "ab" } },
  });
  const state = defaultState();
  state.days[day.date] = { ...day, entries: [food] };
  const result = replay(state, q);
  assert.equal(result.days[day.date].note, "ab");
  assert.deepEqual(result.days[day.date].entries, [food]);
});
