"use client";
import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import type { AmountSource, Batch, Component, Entry, Extra, Food, Meal, Nutrition, NutritionSource, Origin, State } from "@/lib/types";
import { MEALS } from "@/lib/data";
import {
  batchList,
  batchNutrition,
  batchStatus,
  componentNutrition,
  componentsNutrition,
  convert,
  entryFromTake,
  exceeds,
  movements,
  newId,
  normalizeUnit,
  nutritionOnly,
  r1,
  r2,
  scaleNutrition,
  shareFor,
  AMOUNT_SOURCES,
  NUTRITION_SOURCES,
} from "@/lib/kitchen";
import { DecimalInput, ExtraFields, NutritionStats, ORIGINS, Stepper, TempTag } from "./shared";
import { CoverPicker } from "../cover-picker";
import { localCover } from "@/lib/client/covers";
import type { Draft, KitchenActions } from "./types";

const stepFor = (unit: string) => (unit === "克" || unit === "毫升" ? 10 : 1);

export function componentFromFood(f: Food): Component {
  const base = { ...nutritionOnly(f), quantity: f.quantity, unit: f.unit };
  return {
    id: newId(),
    name: f.name,
    foodId: f.id,
    quantity: f.quantity,
    unit: f.unit,
    base,
    ...(f.units?.length ? { units: f.units } : {}),
    amountSource: "entered",
    nutritionSource: "library",
  };
}

function unitOptions(c: Component) {
  const all = [c.unit, c.base.unit, ...(c.units ?? []).flatMap((u) => [u.unit, u.of])];
  return [...new Set(all)].filter((u) => convert(1, u, c.base.unit, c.units) !== null);
}

/** Recipe lines never keep pantry links: a recipe describes how to cook, not what is in stock. */
const recipeLine = (c: Component): Component => {
  if (!c.take) return c;
  const { take: _take, ...rest } = c;
  void _take;
  return { ...rest, temp: true };
};

export function CookPanel({
  state,
  date,
  meal,
  recipe,
  entry,
  editRecipe,
  editBatch,
  onBatchEdited,
  libraryDish,
  actions,
}: {
  state: State;
  date: string;
  meal: Meal;
  recipe?: Food;
  entry?: Entry;
  /** Edits a library recipe without cooking: no eating, no pantry. */
  editRecipe?: Food;
  /** Corrects a stored batch's cooking record; the caller previews and confirms the cascade. */
  editBatch?: Batch;
  onBatchEdited?: (after: Batch) => void;
  /** `entry` stands for a bought or canteen dish in the library: its lines are edited, nothing is saved as a recipe. */
  libraryDish?: boolean;
  actions: KitchenActions;
}) {
  const batchMode = !!editBatch;
  const recipeMode = !!editRecipe || batchMode;
  recipe = editRecipe ?? recipe;
  const recipes = state.foods.filter((f) => f.recipe);
  const [recipeId, setRecipeId] = useState(recipe?.id ?? "");
  const loaded = recipes.find((r) => r.id === recipeId);
  const [name, setName] = useState(editBatch?.name ?? entry?.name ?? recipe?.name ?? "");
  const [origin, setOrigin] = useState<Origin>(editBatch?.origin ?? entry?.origin ?? recipe?.origin ?? (entry?.recognition ? "其他" : "自制"));
  const [rows, setRows] = useState<Component[]>(
    editBatch?.components ??
    entry?.components ??
      recipe?.recipe?.components.map((c) => ({ ...c, id: newId() })) ??
      [],
  );
  const [initialOrigin] = useState(origin);
  const [scale, setScale] = useState(1);
  const [portions, setPortions] = useState(editBatch ? (editBatch.portions ?? 1) : entry ? 1 : (recipe?.recipe?.portions ?? 1));
  const [weight, setWeight] = useState<number | null>(
    editBatch ? editBatch.weight : entry ? null : (recipe?.recipe?.weight ?? null),
  );
  const [eat, setEat] = useState(entry ? 1 : 1);
  // This meal's own photo; a recipe shows its cover until one is chosen.
  const [cover, setCover] = useState(editBatch?.cover ?? entry?.cover ?? editRecipe?.cover ?? "");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saveRecipe, setSaveRecipe] = useState<"none" | "update" | "new">("none");
  const [error, setError] = useState("");

  const moves = useMemo(() => movements(state), [state]);
  const total = componentsNutrition(rows);
  const eatAll = !!entry || eat >= portions;
  const part: Nutrition | null =
    total && scaleNutrition(total, recipeMode ? 1 / portions : Math.min(eat, portions) / portions);

  function load(id: string) {
    const r = recipes.find((x) => x.id === id);
    setRecipeId(id);
    setScale(1);
    setName(r?.name ?? "");
    setRows(r?.recipe?.components.map((c) => ({ ...c, id: newId() })) ?? []);
    setPortions(r?.recipe?.portions ?? 1);
    setWeight(r?.recipe?.weight ?? null);
    setEat(1);
    setSaveRecipe("none");
  }
  function resize(x: number) {
    const f = x / scale;
    setRows(rows.map((c) => (c.take ? c : { ...c, quantity: r2(c.quantity * f) })));
    setPortions(r2(portions * f));
    if (weight) setWeight(r1(weight * f));
    setScale(x);
  }
  const patch = (id: string, change: Partial<Component>) =>
    setRows(rows.map((c) => (c.id === id ? { ...c, ...change } : c)));

  function stockQuantity(c: Component, quantity: number) {
    const batch = state.batches?.find((b) => b.id === c.take!.batch);
    if (!batch) return;
    const status = batchStatus(batch, moves.get(batch.id), { exclude: c.id });
    const share = shareFor(batch, status, c.take!.mode, quantity) ?? 0;
    patch(c.id, { quantity, take: { ...c.take!, value: quantity, share } });
  }

  function addBatch(batch: Batch) {
    const status = batchStatus(batch, moves.get(batch.id));
    const mode = status.gramsPerShare ? "gram" : batch.portions ? "portion" : "whole";
    const unit = mode === "gram" ? "克" : mode === "portion" ? "份" : "整锅";
    const one = shareFor(batch, status, mode, 1)!;
    const quantity = mode === "gram" ? Math.min(100, r1(status.remainingWeight!)) : mode === "portion" ? 1 : r2(status.remaining);
    setRows([
      ...rows,
      {
        id: newId(),
        name: batch.name,
        quantity,
        unit,
        base: { ...batchNutrition(batch, one), quantity: 1, unit },
        amountSource: "entered",
        take: { batch: batch.id, mode, value: quantity, share: quantity * one, at: "" },
      },
    ]);
    setAdding(false);
  }

  function submit() {
    setError("");
    if (!name.trim()) return setError("请填写食物名称");
    if (!rows.length) return setError("请至少添加一种食材");
    if (!total) return setError("有食材的单位无法换算，请检查标红的食材");
    if (editRecipe) {
      const before = state.foods.find((f) => f.id === editRecipe.id) ?? null;
      actions.putFood(before, {
        ...editRecipe,
        ...scaleNutrition(total, 1 / portions),
        name: name.trim(),
        quantity: 1,
        unit: "份",
        basis: "按食谱 · 每份",
        source: "自制计算",
        kind: "dish",
        origin,
        cover: cover || undefined,
        recipe: { components: rows.map(recipeLine), portions, weight },
      });
      actions.done(`已保存食谱「${name.trim()}」`);
      return;
    }
    if (!entry && !editBatch && eat > portions) return setError("本次食用份数超过制作份数");
    if (actions.trial && !entry && !(eat > 0)) return setError("试算需要填写本餐吃多少");
    // A line keeps the time it was first taken; a new line in a corrected record dates from the cooking.
    const at = editBatch?.createdAt ?? new Date().toISOString();
    const components = rows.map((c) => (c.take ? { ...c, take: { ...c.take, at: c.take.at || at } } : c));
    for (const c of components.filter((c) => c.take)) {
      const batch = state.batches?.find((b) => b.id === c.take!.batch);
      const status = batch && batchStatus(batch, moves.get(batch.id), { exclude: c.id });
      if (!status || !(c.take!.share > 0) || exceeds(c.take!.share, status))
        return setError(`「${c.name}」的储备余量不足`);
    }
    if (editBatch) {
      onBatchEdited?.({ ...editBatch, ...nutritionOnly(total), name: name.trim(), origin, components, portions, weight, cover: cover || undefined });
      return;
    }
    if (saveRecipe !== "none") {
      const lines = components.map(recipeLine);
      const per = scaleNutrition(total, 1 / portions);
      const after: Food = {
        ...(saveRecipe === "update" && loaded ? loaded : {}),
        ...per,
        id: saveRecipe === "update" && loaded ? loaded.id : newId(),
        name: name.trim(),
        quantity: 1,
        unit: "份",
        basis: "按食谱 · 每份",
        source: "自制计算",
        kind: "dish",
        origin,
        recipe: { components: lines, portions, weight },
      };
      // The meal's photo becomes the cover of a new recipe, or of an updated one that has none yet.
      if (cover && !after.cover) after.cover = cover;
      actions.putFood(saveRecipe === "update" ? (loaded ?? null) : null, after);
    }
    const n = rows.length;
    if (entry?.recognition) {
      // A recognized entry: lines the user touched are kept on re-recognition; label totals stay.
      const original = entry.components ?? [];
      const marked = components.map((c) => {
        const was = original.find((o) => o.id === c.id);
        return !was || JSON.stringify(was) !== JSON.stringify(c) ? { ...c, edited: true } : c;
      });
      const r = entry.recognition;
      const keepTotals = r.method !== "estimate";
      const renamed = name.trim() !== entry.name || origin !== initialOrigin;
      actions.record({
        ...(keepTotals ? { kcal: entry.kcal, protein: entry.protein, fat: entry.fat, carbs: entry.carbs, ...(entry.extra ? { extra: entry.extra } : {}) } : nutritionOnly(total)),
        name: name.trim(),
        quantity: entry.quantity,
        unit: entry.unit,
        basis: entry.basis,
        source: entry.source,
        ...(entry.origin || renamed ? { origin } : {}),
        components: marked,
        ...(cover ? { cover } : {}),
        recognition: { ...r, ...(renamed || r.userEdited ? { userEdited: true } : {}) },
      });
      actions.done();
      return;
    }
    if (entry || eatAll) {
      const draft: Draft = {
        ...total,
        name: name.trim(),
        quantity: weight ?? (entry ? entry.quantity : portions),
        unit: weight ? "克" : entry ? entry.unit : "份",
        basis: `自制 · ${n} 种食材`,
        source: "自制计算",
        origin,
        components,
        ...(cover ? { cover } : {}),
        // Cooked from a recipe: without a photo of its own, the journal shows the recipe's cover.
        ...(!entry && loaded ? { foodId: loaded.id } : {}),
      };
      actions.record(draft);
      actions.done(entry ? undefined : `已记录${MEALS[meal]}「${name.trim()}」`);
      return;
    }
    const batch: Batch = {
      ...total,
      id: newId(),
      name: name.trim(),
      date,
      createdAt: at,
      origin,
      ...(recipeId ? { recipeId } : {}),
      ...(cover ? { cover } : {}),
      components,
      portions,
      weight,
      events: [],
    };
    actions.putBatch(null, batch);
    if (eat > 0) {
      const take = { batch: batch.id, mode: "portion" as const, value: eat, share: eat / portions, at };
      const status = batchStatus(batch, []);
      actions.record(entryFromTake(batch, take, status, meal));
    }
    actions.done(
      (eat > 0 ? `${MEALS[meal]}已记录 ${r2(eat)} 份，` : "") +
        `${r2(portions - eat)} 份已存入食品储备`,
    );
  }

  const stock = batchList(state).filter((x) => x.status.remaining > 1e-6);
  // The library recipe this cooking comes from; its cover stands in until the meal has a photo of its own.
  const sourceId = editBatch ? editBatch.recipeId : entry ? entry.foodId : editRecipe ? undefined : recipeId;
  const sourceCover = sourceId ? state.foods.find((f) => f.id === sourceId)?.cover : undefined;
  return (
    <div className="k-cook">
      {!entry && !recipeMode && (
        <div className="k-hero">
          <select aria-label="选择食谱" value={recipeId} onChange={(e) => load(e.target.value)}>
            <option value="">新建自制食物</option>
            {recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {loaded && (
            <div className="k-chips">
              {[0.5, 1, 1.5, 2].map((x) => (
                <button key={x} type="button" className={scale === x ? "on" : ""} onClick={() => resize(x)}>
                  {x} 倍
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="k-name-line">
        <input aria-label="食物名称" placeholder="食物名称，例如：牛肉咖喱" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        <select aria-label="食物来源" value={origin} onChange={(e) => setOrigin(e.target.value as Origin)}>
          {ORIGINS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>
      {!libraryDish && !entry?.recognition && (
        <CoverPicker
          name={name || "食"}
          value={cover}
          label={editRecipe ? "封面" : "照片"}
          fallback={sourceCover}
          fallbackNote="未上传时显示食谱封面"
          store={actions.trial && localCover}
          onChange={setCover}
        />
      )}
      <div className="k-panel">
        <div className="k-line">
          <h3>{entry?.recognition && entry.recognition.method !== "estimate" ? "食材推算合计" : entry ? "这份的营养" : batchMode ? "更正后的整锅营养" : recipeMode ? "按食谱做一锅" : "整锅营养"}</h3>
          <small>{rows.length} 种食材</small>
        </div>
        {total ? <NutritionStats n={total} /> : <p className="k-alert">有食材无法换算单位</p>}
      </div>
      <div className="k-line k-section">
        <h3>食材明细</h3>
        <small>点食材名调整计入量或本次营养</small>
      </div>
      {rows.map((c) => (
        <ComponentRow
          key={c.id}
          c={c}
          open={open === c.id}
          toggle={() => setOpen(open === c.id ? null : c.id)}
          patch={(change) => patch(c.id, change)}
          setQuantity={(q) => (c.take ? stockQuantity(c, q) : patch(c.id, { quantity: q }))}
          remove={() => setRows(rows.filter((x) => x.id !== c.id))}
          library={c.foodId ? state.foods.find((f) => f.id === c.foodId) : undefined}
          actions={actions}
        />
      ))}
      {!rows.length && <p className="k-note">从食品库、食品储备中选择，或直接新建临时食材。</p>}
      <button type="button" className="k-link green" onClick={() => setAdding(!adding)}>
        {adding ? "收起" : "＋ 添加食材"}
      </button>
      {adding && (
        <IngredientPicker
          foods={state.foods}
          pots={actions.trial?.pots}
          stock={recipeMode && !batchMode ? [] : stock.map((x) => x.batch).filter((b) => b.id !== editBatch?.id)}
          onFood={(f) => {
            setRows([...rows, componentFromFood(f)]);
            setAdding(false);
          }}
          onBatch={addBatch}
          onTemp={(c) => {
            setRows([...rows, c]);
            setAdding(false);
          }}
        />
      )}
      {!entry && (
        <>
          <div className="k-pair">
            <b>平均分成</b>
            <span className="k-qty">
              <Stepper value={portions} step={1} min={1} label="平均份数" onChange={(v) => { setPortions(v); setEat(Math.min(eat, v)); }} />
              份
            </span>
          </div>
          <details className="k-details" open={weight !== null}>
            <summary>成品净重 · {weight ? weight + " g" : "选填"}</summary>
            <div className="k-pair">
              <span>称重后可以按克取用</span>
              <span className="k-qty">
                <DecimalInput
                  aria-label="成品净重"
                  className="k-num"
                  value={weight}
                  onValue={(v) => setWeight(v !== null && v > 0 ? v : null)}
                />
                g
              </span>
            </div>
          </details>
          {!recipeMode && (<>
          <div className="k-pair">
            <b>{MEALS[meal]}吃多少</b>
            <span className="k-chips">
              {[...new Set([...(actions.trial ? [] : [0]), Math.min(1, portions), portions])].map((x) => (
                <button key={x} type="button" className={x === eat ? "on" : ""} onClick={() => setEat(x)}>
                  {x === 0 ? "只入库" : x === portions ? "全吃" : "1 份"}
                </button>
              ))}
              <DecimalInput aria-label={MEALS[meal] + "份数"} className="k-num" value={eat} onValue={(v) => setEat(Math.max(0, v ?? 0))} />
              份
            </span>
          </div>
          <div className="k-pair">
            <span>{loaded ? "食谱" : "常用食谱"}</span>
            <select aria-label="保存食谱" value={saveRecipe} onChange={(e) => setSaveRecipe(e.target.value as typeof saveRecipe)}>
              <option value="none">仅本次使用</option>
              {loaded ? (
                <>
                  <option value="update">更新原食谱</option>
                  <option value="new">另存为新食谱</option>
                </>
              ) : (
                <option value="new">保存为常用食谱</option>
              )}
            </select>
          </div>
          </>)}
        </>
      )}
      {entry && !recipeMode && !libraryDish && (
        <div className="k-pair">
          <span>常用食谱</span>
          <select aria-label="保存食谱" value={saveRecipe} onChange={(e) => setSaveRecipe(e.target.value as typeof saveRecipe)}>
            <option value="none">不保存</option>
            <option value="new">另存为常用食谱</option>
          </select>
        </div>
      )}
      <div className="k-foot">
        <div>
          {entry?.recognition && entry.recognition.method !== "estimate" ? (
            <>
              <strong>这份 {Math.round(entry.kcal)} kcal</strong>
              <small>
                按{entry.recognition.method === "label" ? "标签" : "查到的资料"}入账 · 食材推算合计 {part ? Math.round(part.kcal) : "—"} kcal
              </small>
            </>
          ) : (
          <strong>
            {entry ? "这份" : recipeMode ? "每份" : "本餐"} {part ? Math.round(part.kcal) : "—"} kcal
          </strong>
          )}
          {part && !(entry?.recognition && entry.recognition.method !== "estimate") && (
            <small>
              蛋白质 {part.protein === null ? "—" : r1(part.protein)} g · 脂肪 {part.fat === null ? "—" : r1(part.fat)} g · 碳水{" "}
              {part.carbs === null ? "—" : r1(part.carbs)} g
            </small>
          )}
          {!entry && !recipeMode && (
            <small>
              {eat > portions ? "超出制作份数，请调整" : eat < portions ? `${actions.trial ? "入账后" : ""}剩余 ${r2(portions - eat)} 份存入食品储备` : "本次全部吃完"}
            </small>
          )}
        </div>
        <button type="button" className="primary" onClick={submit}>
          {entry ? "保存修改" : batchMode ? "预览更正影响" : recipeMode ? "保存食谱" : actions.trial ? "加入试算" : eat === 0 ? "存入食品储备" : eat < portions ? `记录${MEALS[meal]}并入库` : `记录${MEALS[meal]}`}
        </button>
      </div>
      {error && <p className="k-alert">{error}</p>}
    </div>
  );
}

function ComponentRow({
  c,
  open,
  toggle,
  patch,
  setQuantity,
  remove,
  library,
  actions,
}: {
  actions: KitchenActions;
  c: Component;
  open: boolean;
  toggle: () => void;
  patch: (change: Partial<Component>) => void;
  setQuantity: (q: number) => void;
  remove: () => void;
  library?: Food;
}) {
  const n = componentNutrition(c);
  const used = c.used ?? 1;
  const counted = r2(c.quantity * used);
  const units = unitOptions(c);
  return (
    <div className="k-row-wrap">
      <div className="k-row">
        <div className="k-name">
          <button type="button" className="k-name-button" onClick={toggle}>
            {c.name} <ChevronDown size={13} />
          </button>
          {c.temp && <TempTag />}
          {c.take && <span className="k-tag soft">储备</span>}
          {used !== 1 && (
            <small>
              计入 {counted} {c.unit} · {Math.round(used * 100)}%
            </small>
          )}
        </div>
        <span className="k-qty">
          <Stepper value={c.quantity} step={stepFor(c.unit)} min={0.01} label={c.name + "用量"} onChange={(v) => v > 0 && setQuantity(v)} />
          {units.length > 1 && !c.take ? (
            <select
              aria-label={c.name + "单位"}
              className="k-unit-select"
              value={c.unit}
              onChange={(e) => {
                const q = convert(c.quantity, c.unit, e.target.value, c.units);
                if (q !== null) patch({ unit: e.target.value, quantity: r2(q) });
              }}
            >
              {units.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          ) : (
            <span className="k-unit">{c.unit}</span>
          )}
        </span>
        <span className={n ? "k-kcal" : "k-kcal k-alert"}>{n ? Math.round(n.kcal) + " kcal" : "无法换算"}</span>
      </div>
      {open && (
        <div className="k-detail">
          {!c.take && (
            <div className="k-detail-line">
              <span>计入</span>
              <DecimalInput
                aria-label="计入比例"
                className="k-num"
                value={used * 100}
                format={r1}
                onValue={(v) => patch({ used: Math.min(1, Math.max(0, (v ?? 0) / 100)) })}
              />
              <span>% ，或剩余</span>
              <DecimalInput
                aria-label="剩余量"
                className="k-num"
                value={c.quantity - counted}
                format={r2}
                onValue={(v) => patch({ used: Math.max(0, Math.min(1, 1 - (v ?? 0) / c.quantity)) })}
              />
              <span>{c.unit}</span>
            </div>
          )}
          {!c.take && (
            <BaseEditor
              c={c}
              onChange={(base) => patch({ base, temp: true, ...(c.nutritionSource === "library" ? { nutritionSource: undefined } : {}) })}
              onReset={
                library && c.temp
                  ? () => patch({ base: { ...nutritionOnly(library), quantity: library.quantity, unit: library.unit }, temp: false, nutritionSource: "library" })
                  : undefined
              }
            />
          )}
          {c.take && <p className="k-note">从食品储备取用，{actions.trial ? "入账" : "保存"}时扣减余量。</p>}
          <div className="k-sources">
            <label>
              用量来源
              <select
                value={c.amountSource ?? "entered"}
                onChange={(e) => patch({ amountSource: e.target.value as AmountSource })}
              >
                {Object.entries(AMOUNT_SOURCES)
                  .filter(([k]) => k !== "ai" || c.amountSource === "ai")
                  .map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            {!c.take && (
              <label>
                营养来源
                <select
                  value={c.nutritionSource ?? ""}
                  onChange={(e) => patch({ nutritionSource: (e.target.value || undefined) as NutritionSource | undefined })}
                >
                  <option value="">未填写</option>
                  {Object.entries(NUTRITION_SOURCES)
                    .filter(([k]) => (k !== "ai" || c.nutritionSource === "ai") && (k !== "library" || c.foodId))
                    .map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          {c.temp && !c.foodId && !c.take && (
            <button
              type="button"
              className="k-link green"
              onClick={() => {
                const food: Food = {
                  ...nutritionOnly(c.base),
                  id: newId(),
                  kind: "ingredient",
                  name: c.name,
                  quantity: c.base.quantity,
                  unit: c.base.unit,
                  basis: `每 ${c.base.quantity} ${c.base.unit}`,
                  source: "自己估算",
                  ...(c.units?.length ? { units: c.units } : {}),
                };
                actions.putFood(null, food);
                patch({ foodId: food.id, temp: false, nutritionSource: "library" });
              }}
            >
              保存到食品库
            </button>
          )}
          <button type="button" className="k-link danger" onClick={remove}>
            移除这项食材
          </button>
        </div>
      )}
    </div>
  );
}

/** Per-unit nutrition used this time. Changing it marks the line as 临时 without touching the library. */
function BaseEditor({
  c,
  onChange,
  onReset,
}: {
  c: Component;
  onChange: (base: Component["base"]) => void;
  onReset?: () => void;
}) {
  const b = c.base;
  return (
    <div className="k-base">
      <small>
        本次营养（每 {b.quantity} {b.unit}）{c.foodId && !c.temp && "· 来自食品库"}
      </small>
      <div className="k-base-grid">
        {(
          [
            ["kcal", "热量"],
            ["protein", "蛋白质"],
            ["fat", "脂肪"],
            ["carbs", "碳水"],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            {label}
            <DecimalInput
              value={b[k]}
              placeholder="未知"
              onValue={(v) => {
                if (k === "kcal" ? v !== null && v >= 0 : v === null || v >= 0)
                  onChange({ ...b, [k]: v } as Component["base"]);
              }}
            />
          </label>
        ))}
      </div>
      <ExtraFields value={b.extra ?? {}} onChange={(extra) => onChange({ ...b, extra: Object.keys(extra).length ? extra : undefined })} />
      {onReset && (
        <button type="button" className="k-link" onClick={onReset}>
          恢复食品库数据
        </button>
      )}
    </div>
  );
}

function IngredientPicker({
  foods,
  stock,
  pots = {},
  onFood,
  onBatch,
  onTemp,
}: {
  foods: Food[];
  stock: Batch[];
  /** Batches that only exist in a trial, with the meal that cooks them. */
  pots?: Record<string, string>;
  onFood: (f: Food) => void;
  onBatch: (b: Batch) => void;
  onTemp: (c: Component) => void;
}) {
  const [query, setQuery] = useState("");
  const [temp, setTemp] = useState(false);
  const q = query.trim().toLowerCase();
  const matches = foods.filter((f) => !q || f.name.toLowerCase().includes(q) || f.brand?.toLowerCase().includes(q)).reverse();
  return (
    <div className="k-picker">
      <div className="search">
        <Search size={16} />
        <input placeholder="搜索食品库或储备…" aria-label="搜索食材" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="k-picker-list">
        {stock
          .filter((b) => !q || b.name.toLowerCase().includes(q))
          .map((b) => (
            <button type="button" key={b.id} className="k-stock-chip" onClick={() => onBatch(b)}>
              ＋ {b.name}
              <small>{pots[b.id] ? `${pots[b.id]}试算` : `储备 · ${b.date.slice(5).replace("-", "/")} 制作`}</small>
            </button>
          ))}
        {matches.map((f) => (
          <button type="button" key={f.id} onClick={() => onFood(f)}>
            ＋ {f.name}
            <small>
              {f.recipe ? "食谱 · " : ""}
              {f.quantity} {f.unit} · {Math.round(f.kcal)} kcal
            </small>
          </button>
        ))}
        <button type="button" className="k-temp-button" onClick={() => setTemp(!temp)}>
          {temp ? "收起" : "新建临时食材"}
        </button>
      </div>
      {temp && <TempIngredient initialName={query} onAdd={onTemp} />}
    </div>
  );
}

function TempIngredient({ initialName, onAdd }: { initialName: string; onAdd: (c: Component) => void }) {
  const [v, setV] = useState({ name: initialName, quantity: "", unit: "克", per: "100", kcal: "", protein: "", fat: "", carbs: "" });
  const [extra, setExtra] = useState<Extra>({});
  const [error, setError] = useState("");
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const opt = (s: string) => (s === "" ? null : Number(s));
  return (
    <div className="k-temp">
      <div className="k-base-grid two">
        <label>
          名称
          <input value={v.name} onChange={set("name")} maxLength={120} />
        </label>
        <label>
          本次用量
          <span className="k-inline">
            <input inputMode="decimal" value={v.quantity} onChange={set("quantity")} />
            <input aria-label="单位" value={v.unit} onChange={set("unit")} className="k-unit-input" />
          </span>
        </label>
      </div>
      <small>营养数据（每 <input aria-label="营养基准数量" inputMode="decimal" className="k-num tiny" value={v.per} onChange={set("per")} /> {v.unit}）</small>
      <div className="k-base-grid">
        {(["kcal", "protein", "fat", "carbs"] as const).map((k) => (
          <label key={k}>
            {{ kcal: "热量", protein: "蛋白质", fat: "脂肪", carbs: "碳水" }[k]}
            <input inputMode="decimal" placeholder={k === "kcal" ? "必填" : "未知"} value={v[k]} onChange={set(k)} />
          </label>
        ))}
      </div>
      <ExtraFields value={extra} onChange={setExtra} />
      <button
        type="button"
        className="button"
        onClick={() => {
          const quantity = Number(v.quantity),
            per = Number(v.per),
            kcal = Number(v.kcal);
          if (!v.name.trim() || !(quantity > 0) || !(per > 0) || v.kcal === "" || !(kcal >= 0) || !v.unit.trim())
            return setError("请填写名称、用量、单位、营养基准和热量");
          const unit = normalizeUnit(v.unit.trim());
          onAdd({
            id: newId(),
            name: v.name.trim(),
            temp: true,
            quantity,
            unit,
            base: { quantity: per, unit, kcal, protein: opt(v.protein), fat: opt(v.fat), carbs: opt(v.carbs), ...(Object.keys(extra).length ? { extra } : {}) },
            amountSource: "entered",
          });
        }}
      >
        加入配方
      </button>
      {error && <p className="k-alert">{error}</p>}
    </div>
  );
}
