"use client";
import { useState, type FormEvent } from "react";
import { ChevronDown, Search } from "lucide-react";
import type { Entry, Extra, Food, Meal, Origin, State, Take } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { convert, libraryLines, normalizeUnit, nutritionOnly, r2, scaleNutrition } from "@/lib/kitchen";
import { FoodThumb, foodPicture } from "@/components/ui-kit/food-thumb";
import { FoodGroups, groupNames } from "@/components/ui-kit/food-groups";
import { round } from "@/lib/model";
import { Button, Dots, Field, StarButton } from "@/components/ui-kit/primitives";
import { CookPanel } from "./kitchen/cook-panel";
import { PantryPanel } from "./kitchen/pantry-panel";
import { ExtraFields, ORIGINS } from "./kitchen/shared";
import type { Draft, KitchenActions } from "./kitchen/types";
import "./kitchen/kitchen.css";

type Tab = "library" | "cook" | "pantry" | "manual";
const RECIPES_KEY = "daily-balance:recipes-open";
const GROUPS_KEY = "daily-balance:entry-groups";

/** Entry fields of a library food, without library-only metadata. */
export function toDraft(f: Food): Draft {
  return {
    name: f.name,
    quantity: f.quantity,
    unit: f.unit,
    basis: f.basis,
    source: f.source,
    kcal: f.kcal,
    protein: f.protein,
    fat: f.fat,
    carbs: f.carbs,
    ...(f.extra && Object.keys(f.extra).length ? { extra: f.extra } : {}),
    ...(f.incomplete?.length ? { incomplete: f.incomplete } : {}),
    ...(f.origin ? { origin: f.origin } : {}),
  };
}

export function FoodEditor({
  state,
  date,
  meal,
  entry,
  initialTake,
  actions,
  onSupplement,
  onStar,
}: {
  state: State;
  date: string;
  meal: Meal;
  entry?: Entry;
  /** Opens the pantry tab prefilled, e.g. to redo a take the server rejected. */
  initialTake?: Take;
  actions: KitchenActions;
  /** Opens the form that adds evidence to a recognized photo entry and recognizes it again. */
  onSupplement?: (jobId: string) => void;
  /** Stars or unstars a library food; starred foods are listed first. */
  onStar?: (id: string, on: boolean) => void;
}) {
  const initial: Tab = !entry
    ? initialTake ? "pantry" : "library"
    : entry.take
      ? "pantry"
      : entry.components
        ? "cook"
        : entry.id.startsWith("photo-")
          ? "manual"
          : "library";
  const [tab, setTab] = useState<Tab>(initial);
  const [recipe, setRecipe] = useState<Food>();
  // Editing keeps the entry's own kind of record; switching tabs while editing would change what it is.
  const tabs: [Tab, string][] = entry
    ? [
        [initial, { library: "食品库", cook: entry.recognition ? "食材明细" : "自己做", pantry: "食品储备", manual: "手动热量" }[initial]],
        ...(initial === "library" || (initial === "cook" && entry.recognition) ? [["manual", "手动热量"] as [Tab, string]] : []),
      ]
    : [
        ["library", "食品库"],
        ["cook", "自己做"],
        ["pantry", "食品储备"],
        ["manual", "手动热量"],
      ];
  const submitLabel = entry ? "保存修改" : actions.trial ? "加入试算" : "加入" + MEALS[meal];
  return (
    <div className="modal-body food-editor food-entry-editor">
      <p className="eyebrow">FOOD JOURNAL</p>
      <h2>{actions.trial ? (entry ? "编辑试算" : `试算 · 给${MEALS[meal]}添一笔`) : entry ? "编辑食物" : "给" + MEALS[meal] + "添一笔"}</h2>
      {actions.trial && <p className="trial-hint">只在这台设备上试算，入账时才会写入日记、储备和食品库。</p>}
      {entry?.id.startsWith("photo-") && (
        <RecognitionNote entry={entry} onSupplement={onSupplement && (() => onSupplement(entry.id.match(/^photo-(.+)-\d+$/)![1]))} />
      )}
      <div className="tabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? "selected" : ""} onClick={() => { setRecipe(undefined); setTab(id); }}>
            {label}
          </button>
        ))}
      </div>
      {tab === "library" && (
        <LibraryPanel
          foods={state.foods}
          entry={entry}
          submitLabel={submitLabel}
          onStar={onStar}
          onCook={(r) => {
            setRecipe(r);
            setTab("cook");
          }}
          onSave={(draft) => {
            actions.record(draft);
            actions.done();
          }}
        />
      )}
      {tab === "cook" && (
        <CookPanel key={recipe?.id ?? "new"} state={state} date={date} meal={meal} recipe={recipe} entry={entry} actions={actions} />
      )}
      {tab === "pantry" && <PantryPanel state={state} meal={meal} entry={entry} initial={initialTake} actions={actions} />}
      {tab === "manual" && (
        <ManualForm
          entry={entry}
          submitLabel={submitLabel}
          allowFavorite
          onSubmit={(food, favorite) => {
            // A recognized entry keeps its lines; values typed here are the user's and survive re-recognition.
            const draft: Draft = entry?.recognition
              ? {
                  ...toDraft(food),
                  ...(entry.components ? { components: entry.components } : {}),
                  recognition: { ...entry.recognition, userEdited: true },
                }
              : toDraft(food);
            actions.record(draft, favorite ? { ...food, id: crypto.randomUUID() } : undefined);
            actions.done();
          }}
        />
      )}
    </div>
  );
}

function LibraryPanel({
  foods,
  entry,
  submitLabel,
  onStar,
  onCook,
  onSave,
}: {
  foods: Food[];
  entry?: Entry;
  submitLabel: string;
  onStar?: (id: string, on: boolean) => void;
  onCook: (recipe: Food) => void;
  onSave: (draft: Draft) => void;
}) {
  const [query, setQuery] = useState(""),
    [selected, setSelected] = useState<Food | undefined>(entry),
    [quantity, setQuantity] = useState(String(entry?.quantity ?? 1)),
    [unit, setUnit] = useState(entry?.unit ?? ""),
    // Kept here as well: the dialog was opened with a snapshot of the library, so a toggle must show at once.
    [stars, setStars] = useState(() => new Set(foods.filter((f) => f.starred).map((f) => f.id))),
    // Remembered per browser; the section starts open until it is folded once.
    [recipesOpen, setRecipesOpen] = useState(() => {
      try {
        return localStorage.getItem(RECIPES_KEY) !== "0";
      } catch {
        return true;
      }
    });
  // Units the chosen food can be measured in, through its own conversions.
  const units = selected
    ? [...new Set([selected.unit, ...(selected.units ?? []).flatMap((u) => [u.unit, u.of])])].filter(
        (u) => convert(1, u, selected.unit, selected.units) !== null,
      )
    : [];
  const chosenUnit = selected && units.includes(unit) ? unit : (selected?.unit ?? "");
  const converted = selected ? convert(Number(quantity), chosenUnit, selected.unit, selected.units) : null;
  const ratio = selected && converted !== null ? converted / selected.quantity : null;
  const q = query.toLowerCase();
  const match = (f: Food) => f.name.toLowerCase().includes(q) || !!f.brand?.toLowerCase().includes(q);
  const recipes = foods.filter((f) => f.recipe && match(f));
  // Recipes are listed once, above, and open in「自己做」.
  const items = foods.filter((f) => match(f) && (entry || !f.recipe)).reverse();
  // Starred foods are listed once, on top; the rest by the user's groups.
  const starred = items.filter((f) => stars.has(f.id)),
    others = items.filter((f) => !stars.has(f.id)),
    groups = groupNames(foods);
  const row = (f: Food) => (
    <div key={f.id} className={"library-row" + (selected?.id === f.id ? " selected" : "")}>
      <button
        type="button"
        className="library-pick"
        onClick={() => {
          setSelected(f);
          setQuantity(String(f.quantity));
          setUnit(f.unit);
        }}
      >
        <FoodThumb name={f.name} picture={foodPicture(f)} zoom={false} />
        <span>
          {f.name}
          <small>
            <Dots items={[`${f.quantity} ${f.unit}`, f.basis, !!f.components?.length && `${f.components.length} 种食材`]} />
          </small>
        </span>
        <strong>
          {round(f.kcal)}
          <small> kcal</small>
        </strong>
      </button>
      {onStar && (
        <StarButton
          name={f.name}
          on={stars.has(f.id)}
          onToggle={() => {
            const on = !stars.has(f.id);
            setStars((prev) => {
              const next = new Set(prev);
              if (on) next.add(f.id);
              else next.delete(f.id);
              return next;
            });
            onStar(f.id, on);
          }}
        />
      )}
    </div>
  );
  return (
    <>
      <div className="food-editor-scroll">
        <div className="search">
          <Search size={17} />
          <input
            autoFocus={typeof window !== "undefined" && !window.matchMedia("(max-width: 700px)").matches}
            placeholder="搜索食物、品牌…"
            aria-label="搜索食物"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {!entry && recipes.length > 0 && (
          <details
            className="k-recipes"
            open={recipesOpen}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setRecipesOpen(open);
              try {
                localStorage.setItem(RECIPES_KEY, open ? "1" : "0");
              } catch {}
            }}
          >
            <summary>
              常用食谱 <span>· {recipes.length} 个</span>
              <ChevronDown size={14} />
            </summary>
            {recipes.map((r) => (
              <button key={r.id} type="button" onClick={() => onCook(r)}>
                <FoodThumb name={r.name} picture={foodPicture(r)} zoom={false} />
                <span>
                  {r.name}
                  <small>
                    {r.recipe!.components.length} 种食材 · {r.recipe!.portions ?? 1} 份
                  </small>
                </span>
                <em>按食谱制作 ›</em>
              </button>
            ))}
          </details>
        )}
        <div className="library-list">
          {!foods.length && !entry && (
            <p className="quiet">
              食物库还是空的。在「手动热量」中添加食物时，勾选「另存为常用食品」即可保存；在「自己做」中可以保存常用食谱。
            </p>
          )}
          {starred.length > 0 && <p className="library-group">收藏</p>}
          {starred.map(row)}
          {groups.length ? (
            <FoodGroups foods={others} groups={groups} row={row} storageKey={GROUPS_KEY} defaultOpen={false} expanded={!!q} />
          ) : (
            <>
              {starred.length > 0 && others.length > 0 && <p className="library-group">其他</p>}
              {others.map(row)}
            </>
          )}
        </div>
      </div>
      {/* Outside the scrolling list, so the chosen food's portion stays in view however long the list is. */}
      {selected && (
        <div className="portion">
          <h3>{selected.name}</h3>
          <Field label="食用份量">
            <span className="k-inline">
              <input type="number" inputMode="decimal" min="0.1" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              {units.length > 1 ? (
                <select aria-label="单位" className="k-portion-unit" value={chosenUnit} onChange={(e) => {
                  const q = convert(Number(quantity), chosenUnit, e.target.value, selected.units);
                  setUnit(e.target.value);
                  if (q !== null) setQuantity(String(r2(q)));
                }}>
                  {units.map((u) => <option key={u}>{u}</option>)}
                </select>
              ) : (
                <span className="k-portion-unit">{selected.unit}</span>
              )}
            </span>
          </Field>
          <div className="chips">
            {[0.5, 1, 1.5, 2].map((v) => (
              <button key={v} onClick={() => { setUnit(selected.unit); setQuantity(String(selected.quantity * v)); }}>
                {v} 份
              </button>
            ))}
          </div>
          <p>
            {[selected.basis, selected.source].filter(Boolean).join(" · ")}
          </p>
          <strong>{ratio === null ? "无法换算" : round(selected.kcal * ratio) + " kcal"}</strong>
        </div>
      )}
      <div className="food-save">
        <Button
          primary
          disabled={!selected || !Number(quantity) || Number(quantity) < 0 || ratio === null}
          onClick={() =>
            selected &&
            ratio !== null &&
            onSave({
              ...toDraft(selected),
              ...scaleNutrition(nutritionOnly(selected), ratio),
              quantity: Number(quantity),
              unit: chosenUnit,
              // The entry being edited is listed as itself; any other choice is a library food.
              ...(entry && selected === entry ? (entry.foodId ? { foodId: entry.foodId } : {}) : { foodId: selected.id }),
              // A dish's lines come along, scaled to what was eaten; its totals keep their own source.
              ...(selected !== entry && selected.components?.length
                ? {
                    components: libraryLines(selected, ratio),
                    recognition: { method: selected.method ?? "estimate", ...(selected.evidence ? { evidence: selected.evidence } : {}) },
                  }
                : {}),
            })
          }
        >
          {submitLabel}
        </Button>
      </div>
    </>
  );
}

/** Manual nutrition for a journal entry or a library food. */
export function ManualForm({
  entry,
  submitLabel,
  allowFavorite,
  onSubmit,
}: {
  entry?: Partial<Food>;
  submitLabel: string;
  allowFavorite?: boolean;
  onSubmit: (food: Food, favorite: boolean) => void;
}) {
  const [extra, setExtra] = useState<Extra>(entry?.extra ?? {});
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (name: string) => (f.get(name) === "" ? null : Number(f.get(name)));
    const origin = String(f.get("origin") ?? "");
    const food: Food = {
      id: entry?.id ?? crypto.randomUUID(),
      name: String(f.get("name")),
      quantity: Number(f.get("quantity")),
      unit: normalizeUnit(String(f.get("unit")).trim()),
      kcal: Number(f.get("kcal")),
      protein: value("protein"),
      fat: value("fat"),
      carbs: value("carbs"),
      // Not asked here: an edited entry keeps the basis its own entry path wrote.
      basis: entry?.basis ?? "",
      source: String(f.get("source")),
      ...(Object.keys(extra).length ? { extra } : {}),
      ...(origin ? { origin: origin as Origin } : {}),
    };
    onSubmit(food, f.get("favorite") === "on");
  }
  return (
    <form onSubmit={submit} key={entry?.id ?? "new"}>
      <div className="food-editor-scroll">
        <Field label="食物名称">
          <input name="name" required maxLength={120} defaultValue={entry?.name} placeholder="例如：便利店鸡肉便当" />
        </Field>
        <div className="form-grid">
          <Field label="份量">
            <input name="quantity" type="number" inputMode="decimal" min="0.1" step="any" required defaultValue={entry?.quantity ?? 1} />
          </Field>
          <Field label="单位">
            <input name="unit" required defaultValue={entry?.unit ?? "份"} />
          </Field>
          <Field label="这份食物的总热量（kcal）">
            <input name="kcal" type="number" inputMode="decimal" min="0" max="100000" step="any" required defaultValue={entry?.kcal} />
          </Field>
          <Field label="蛋白质（g，可留空）">
            <input name="protein" type="number" inputMode="decimal" min="0" step="any" defaultValue={entry?.protein ?? ""} />
          </Field>
          <Field label="脂肪（g，可留空）">
            <input name="fat" type="number" inputMode="decimal" min="0" step="any" defaultValue={entry?.fat ?? ""} />
          </Field>
          <Field label="碳水（g，可留空）">
            <input name="carbs" type="number" inputMode="decimal" min="0" step="any" defaultValue={entry?.carbs ?? ""} />
          </Field>
        </div>
        <ExtraFields value={extra} onChange={setExtra} />
        <div className="form-grid">
          <Field label="热量来源">
            <select name="source" defaultValue={entry?.source ?? "包装标示"}>
              {[...new Set(["包装标示", "食堂标示", "自己估算", entry?.source ?? ""])].filter(Boolean).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field label="食物来源（可留空）">
            <select name="origin" defaultValue={entry?.origin ?? ""}>
              <option value="">未填写</option>
              {ORIGINS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </Field>
        </div>
        {allowFavorite && (
          <label className="checkbox">
            <input type="checkbox" name="favorite" />
            另存为常用食品
          </label>
        )}
        <p className="quiet">留空的营养值会显示未知。修改份量时请同时填写对应的总热量；自动换算可在「食物库」中完成。</p>
      </div>
      <div className="food-save">
        <Button primary>{submitLabel}</Button>
      </div>
    </form>
  );
}

const METHOD = { label: "标签识别", lookup: "资料查算", estimate: "照片估算" };
function RecognitionNote({ entry, onSupplement }: { entry: Entry; onSupplement?: () => void }) {
  const r = entry.recognition;
  return (
    <div className="k-recognition">
      <span>
        AI 识别{r ? ` · ${METHOD[r.method]}` : ""}
        {r?.method === "label" && entry.components?.length ? " · 修改食材不改变按标签入账的营养" : ""}
      </span>
      {r?.evidence && (
        <details className="k-details">
          <summary>识别依据</summary>
          <p className="k-note">{r.evidence}</p>
        </details>
      )}
      {onSupplement && (
        <button type="button" className="k-link green" onClick={onSupplement}>
          补充资料并重新识别
        </button>
      )}
    </div>
  );
}
