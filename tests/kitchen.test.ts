import test from "node:test";
import assert from "node:assert/strict";
import { batchStatus, componentsNutrition, convert, libraryLines, parseAmount, scaleNutrition, shareFor, sumNutrition, type Movement } from "../lib/kitchen";
import { EXTRA_KEYS } from "../lib/nutrients";
import type { Batch, Food } from "../lib/types";
import { food } from "../lib/validation";

const batch: Batch = {
  id: "rice", name: "米饭", date: "2026-12-14", createdAt: "2026-12-14T00:00:00Z",
  components: [], portions: 4, weight: 660, events: [],
  kcal: 1026, protein: null, fat: null, carbs: null,
};
const eat = (share: number, at: string): Movement => ({
  owner: at, kind: "eat", take: { batch: "rice", mode: "gram", value: 0, share, at },
});

test("校准只改剩余重量，不改剩余营养和既往摄入", () => {
  const first = eat(220 / 660, "2026-12-14T01:00:00Z");
  const calibrated = { ...batch, events: [{ id: "c", at: "2026-12-14T02:00:00Z", kind: "calibrate" as const, weight: 420 }] };
  const s = batchStatus(calibrated, [first]);
  assert.equal(Math.round(s.remainingWeight!), 420);
  assert.ok(Math.abs(s.remaining - 2 / 3) < 1e-9);
  // 210 g after calibration is half of what is left: 342 kcal.
  const share = shareFor(calibrated, s, "gram", 210)!;
  assert.equal(Math.round(share * batch.kcal), 342);
});

test("份数、整锅比例和剩余比例的基准不同", () => {
  const s = batchStatus(batch, [eat(0.5, "2026-12-14T01:00:00Z")]);
  assert.equal(shareFor(batch, s, "portion", 1), 0.25);
  assert.equal(shareFor(batch, s, "whole", 0.25), 0.25);
  assert.equal(shareFor(batch, s, "remain", 0.25), 0.125);
  assert.equal(shareFor(batch, s, "all", 0), 0.5);
  assert.equal(parseAmount("1/3", true)! * 3, 1);
  assert.equal(parseAmount("0.25", true), 0.25);
  assert.equal(parseAmount("25", true), null);
});

test("缺项只给已知小计；钠与食盐相当量不重复累计；单位按食材换算", () => {
  const sum = sumNutrition([
    { kcal: 100, protein: 12, fat: null, carbs: 1, extra: { sodium: 1000 } },
    { kcal: 50, protein: null, fat: 2, carbs: 3, extra: { salt: 1 } },
  ]);
  assert.equal(sum.protein, 12);
  assert.deepEqual(sum.incomplete?.sort(), ["fat", "protein"]);
  assert.equal(Math.round(sum.extra!.salt! * 100) / 100, 3.54);
  assert.equal(convert(2, "个", "克", [{ unit: "个", amount: 50, of: "克" }]), 100);
  assert.equal(convert(15, "毫升", "克"), null);
});

test("氨基酸随份量换算，含多项已知小计的食品可以保存", () => {
  const base = {
    kcal: 116, protein: 21, fat: 1.9, carbs: 4.4,
    extra: { ...Object.fromEntries(EXTRA_KEYS.map((key) => [key, 1])), leucine: 2244, glycine: 440 },
  };
  const half = scaleNutrition(base, 0.5);
  assert.equal(half.extra?.leucine, 1122);
  assert.equal(half.extra?.glycine, 220);
  const sum = sumNutrition([half, { kcal: 20, protein: null, fat: 0, carbs: 5 }]);
  const saved = food.parse({ ...sum, id: "mix", name: "混合饮品", quantity: 1, unit: "份", basis: "", source: "" });
  assert.equal(saved.extra?.leucine, 1122);
  assert.equal(saved.incomplete?.length, EXTRA_KEYS.length + 1);
});

import { correctBatch } from "../lib/kitchen";
import { defaultState } from "../lib/data";
import { makeDay } from "../lib/model";
import type { Component, Entry } from "../lib/types";

const line = (id: string, name: string, quantity: number, kcal: number): Component => ({
  id, name, quantity, unit: "克", base: { quantity: 100, unit: "克", kcal, protein: null, fat: null, carbs: null },
});
function journal(batch: Batch, entries: Entry[]) {
  const s = defaultState();
  const day = { ...makeDay(s, "2026-12-14"), entries, complete: true };
  return { ...s, batches: [batch], days: { [day.date]: day } };
}
const eaten = (id: string, take: Entry["take"]): Entry => ({
  id, name: "米饭", quantity: 0, unit: "克", basis: "", source: "", kcal: 0, protein: null, fat: null, carbs: null, meal: "lunch", take,
});

test("更正成品初始重量：按克取用的克数保留，营养重算；已记全日一并更正", () => {
  const rice: Batch = { ...batch, components: [line("r", "生米", 300, 342)], weight: 600, kcal: 1026 };
  const s = journal(rice, [eaten("e1", { batch: "rice", mode: "gram", value: 200, share: 200 / 600, at: "2026-12-14T03:00:00Z" })]);
  const out = correctBatch(s, { ...rice, weight: 660 });
  const e = out.days["2026-12-14"].entries[0];
  assert.equal(e.quantity, 200);
  assert.equal(Math.round(e.kcal), 311);
  assert.deepEqual(out.problems, []);
});

test("更正投料：沿取用关系更新日记和用它做成的下游批次", () => {
  const curry: Batch = { ...batch, id: "curry", components: [line("oil", "油", 10, 900)], weight: null, portions: 5, kcal: 90 };
  const pie: Batch = {
    ...batch, id: "pie", weight: null, portions: 2, kcal: 18,
    components: [{ ...line("c1", "咖喱", 1, 0), unit: "份", base: { quantity: 1, unit: "份", kcal: 18, protein: null, fat: null, carbs: null }, take: { batch: "curry", mode: "portion", value: 1, share: 0.2, at: "2026-12-14T02:00:00Z" } }],
  };
  const s = { ...journal(curry, [eaten("e1", { batch: "curry", mode: "portion", value: 1, share: 0.2, at: "2026-12-14T01:00:00Z" }), eaten("e2", { batch: "pie", mode: "portion", value: 1, share: 0.5, at: "2026-12-14T04:00:00Z" })]) };
  s.batches = [curry, pie];
  const out = correctBatch(s, { ...curry, components: [line("oil", "油", 50, 900)] });
  const entries = out.days["2026-12-14"].entries;
  assert.equal(Math.round(entries[0].kcal), 90); // 450 / 5
  assert.equal(Math.round(out.batches.find((b) => b.id === "pie")!.kcal), 90);
  assert.equal(Math.round(entries[1].kcal), 45); // half of the downstream pie
});

test("更正后按克取用超过余量时报告问题", () => {
  const rice: Batch = { ...batch, components: [line("r", "生米", 300, 342)], weight: 660, kcal: 1026 };
  const s = journal(rice, [eaten("e1", { batch: "rice", mode: "gram", value: 650, share: 650 / 660, at: "2026-12-14T03:00:00Z" })]);
  assert.equal(correctBatch(s, { ...rice, weight: 600 }).problems.length, 1);
});

import { recognizedLines } from "../lib/recognition-lines";
import { agentComponent } from "../lib/validation";

test("识别食材：库内营养一致才不算临时；重新识别保留用户修正的食材及位置", () => {
  const rice = { id: "rice", name: "熟米饭", quantity: 100, unit: "克", basis: "", source: "", kcal: 156, protein: 2.5, fat: 0.3, carbs: 37.1 };
  const line = (name: string, kcal: number, foodId?: string) =>
    agentComponent.parse({ name, quantity: 200, unit: "克", base: { quantity: 100, unit: "克", kcal, protein: 2.5, fat: 0.3, carbs: 37.1 }, ...(foodId ? { foodId } : {}) });
  const first = recognizedLines([line("米饭", 156, "rice"), line("米饭B", 145, "rice"), line("鸡肉", 190)], [rice], "e");
  assert.deepEqual(first.map((c) => [c.temp ?? false, c.nutritionSource]), [[false, "library"], [true, "ai"], [true, "ai"]]);
  const corrected = first.map((c) => (c.name === "米饭B" ? { ...c, quantity: 150, edited: true } : c));
  const again = recognizedLines([line("米饭", 156, "rice"), line("米饭B", 145, "rice"), line("鸡肉", 190)], [rice], "e", corrected);
  assert.deepEqual(again.map((c) => `${c.name}:${c.quantity}`), ["米饭:200", "米饭B:150", "鸡肉:200"]);
  assert.equal(agentComponent.safeParse({ ...line("x", 1), name: "热量补差" }).success, false);
});

import { coverage, entryLines } from "../lib/ingredient-usage";

test("食材展开沿储备追溯到原料，不同时计熟饭和生米；覆盖率按入账热量计算", () => {
  // 300 g raw rice → a rice batch; 1/3 of it into fried rice (2 portions); one portion eaten.
  const rice: Batch = { ...batch, id: "rice", name: "白米饭", components: [{ ...line("r", "生米", 300, 342), amountSource: "weighed" }], kcal: 1026 };
  const fried: Batch = {
    ...batch, id: "fried", name: "蛋炒饭", portions: 2, weight: null, kcal: 342 + 90,
    components: [
      { ...line("c1", "白米饭", 1, 0), take: { batch: "rice", mode: "whole", value: 1 / 3, share: 1 / 3, at: "2026-12-14T02:00:00Z" } },
      { ...line("oil", "油", 10, 900), amountSource: "entered" },
    ],
  };
  const eatenFried = { ...eaten("e", { batch: "fried", mode: "portion", value: 1, share: 0.5, at: "2026-12-14T03:00:00Z" }), name: "蛋炒饭", kcal: 216 };
  const manual = { ...eaten("m", undefined), name: "牛奶", kcal: 100 };
  const s = { batches: [rice, fried] };
  const lines = entryLines(s, "2026-12-14", eatenFried);
  assert.deepEqual(lines.map((l) => [l.name, Math.round(l.quantity), l.via]), [["生米", 50, ["蛋炒饭", "白米饭"]], ["油", 5, ["蛋炒饭"]]]);
  assert.equal(Math.round(lines[0].nutrition!.kcal), 171);
  const day = { ...makeDay(defaultState(), "2026-12-14"), entries: [eatenFried, manual] };
  const c = coverage(s, [day]);
  assert.equal(c.itemizedEntries, 1);
  assert.equal(Math.round(c.itemizedShare! * 100), 68); // 216 / 316
  assert.deepEqual(Object.keys(c.lineKcalBySource).sort(), ["entered", "weighed"]);
});

import { summary } from "../lib/model";

test("统计小结给出食材明细覆盖与用量来源", async () => {
  const s = defaultState();
  const cooked = { ...eaten("c", undefined), name: "蛋炒饭", kcal: 300, components: [{ ...line("r", "米饭", 200, 150), amountSource: "weighed" as const }] };
  const milk = { ...eaten("m", undefined), name: "牛奶", kcal: 100 };
  s.days["2026-12-14"] = { ...makeDay(s, "2026-12-14"), entries: [cooked, milk] };
  const section = (await summary(s, "2026-12-14")).sections.find((x) => x.title === "食材明细");
  assert.match(section!.text, /占入账热量 75%（1\/2 项）/);
  assert.match(section!.text, /本人称重 100%/);
});

test("从食品库记录成品时，食材按食用量与基准量的比例分摊", () => {
  const bento: Food = {
    id: "bento", name: "鸡肉便当", quantity: 1, unit: "盒", basis: "每 1 盒", source: "包装", kind: "dish",
    kcal: 620, protein: null, fat: null, carbs: null, method: "label",
    components: [
      { id: "a", name: "米饭", quantity: 220, unit: "克", base: { quantity: 100, unit: "克", kcal: 145, protein: null, fat: null, carbs: null } },
      { id: "b", name: "食用油", quantity: 5, unit: "克", base: { quantity: 100, unit: "克", kcal: 900, protein: null, fat: null, carbs: null } },
    ],
  };
  const half = libraryLines(bento, 0.5);
  assert.deepEqual(half.map((c) => c.quantity), [110, 2.5]);
  assert.ok(half.every((c, i) => c.id !== bento.components![i].id));
  assert.equal(Math.round(componentsNutrition(half)!.kcal), Math.round((319 + 45) / 2));
});

test("写入时把 g、ml 等写法统一成中文单位，换算照常", () => {
  const f = food.parse({
    id: "milk", name: "森永 北海道奶粉", quantity: 30, unit: "g", basis: "", source: "包装标示",
    kcal: 107, protein: null, fat: null, carbs: null, units: [{ unit: "袋", amount: 30, of: "G" }],
  });
  assert.equal(f.unit, "克");
  assert.deepEqual(f.units, [{ unit: "袋", amount: 30, of: "克" }]);
  assert.equal(convert(2, "袋", "千克", f.units), 0.06);
  assert.equal(convert(250, "mL", "升"), 0.25);
});
