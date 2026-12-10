"use client";
import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { type Food, type Entry, type Meal } from "@/lib/types";
import { MEALS, scaleFood } from "@/lib/data";
import { round } from "@/lib/model";
import { Button, Field } from "@/components/ui-kit/primitives";
export function FoodEditor({
  foods,
  meal,
  entry,
  onSave,
}: {
  foods: Food[];
  meal: Meal;
  entry?: Entry;
  onSave: (f: Food, favorite: boolean) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState(
      entry?.id.startsWith("photo-") ? "manual" : "library",
    ),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState<Food | undefined>(entry),
    [quantity, setQuantity] = useState(String(entry?.quantity ?? 1));
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (name: string) =>
      f.get(name) === "" ? null : Number(f.get(name));
    const food: Food = {
      id: entry?.id ?? crypto.randomUUID(),
      name: String(f.get("name")),
      quantity: Number(f.get("quantity")),
      unit: String(f.get("unit")),
      kcal: Number(f.get("kcal")),
      protein: value("protein"),
      fat: value("fat"),
      carbs: value("carbs"),
      basis: String(f.get("basis")),
      source: String(f.get("source")),
    };
    onSave(food, f.get("favorite") === "on");
  }
  return (
    <div className="modal-body food-editor">
      <p className="eyebrow">FOOD JOURNAL</p>
      <h2>{entry ? "编辑食物" : "给" + MEALS[meal] + "添一笔"}</h2>
      <div className="tabs">
        <button
          className={tab === "library" ? "selected" : ""}
          onClick={() => setTab("library")}
        >
          食物库
        </button>
        <button
          className={tab === "manual" ? "selected" : ""}
          onClick={() => setTab("manual")}
        >
          手动热量
        </button>
      </div>
      {tab === "library" ? (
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
            <div className="library-list">
              {!foods.length && !entry && (
                <p className="quiet">
                  食物库还是空的。在「手动热量」中添加食物时，勾选「另存为常用食品」即可保存。
                </p>
              )}
              {foods
                .filter((f) => f.name.toLowerCase().includes(query.toLowerCase())).reverse()
                .map((f) => (
                  <button
                    key={f.id}
                    className={selected?.id === f.id ? "selected" : ""}
                    onClick={() => {
                      setSelected(f);
                      setQuantity(String(f.quantity));
                    }}
                  >
                    <span>
                      {f.name}
                      <small>
                        {f.quantity} {f.unit} · {f.basis}
                      </small>
                    </span>
                    <strong>
                      {round(f.kcal)}
                      <small> kcal</small>
                    </strong>
                  </button>
                ))}
            </div>
            {selected && (
              <div className="portion">
                <h3>{selected.name}</h3>
                <Field label={`食用份量（${selected.unit}）`}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.1"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </Field>
                <div className="chips">
                  {[0.5, 1, 1.5, 2].map((v) => (
                    <button
                      key={v}
                      onClick={() => setQuantity(String(selected.quantity * v))}
                    >
                      {v} 份
                    </button>
                  ))}
                </div>
                <p>
                  {selected.basis} · {selected.source}
                </p>
                <strong>
                  {round((selected.kcal * Number(quantity)) / selected.quantity)}{" "}
                  kcal
                </strong>
              </div>
            )}
          </div>
          <div className="food-save"><Button
            primary
            disabled={!selected || !Number(quantity) || Number(quantity) < 0}
            onClick={() =>
              selected && onSave(scaleFood(selected, Number(quantity)), false)
            }
          >
            {entry ? "保存修改" : "加入" + MEALS[meal]}
          </Button></div>
        </>
      ) : (
        <form onSubmit={submit} key={entry?.id ?? "new"}>
          <div className="food-editor-scroll">
            <Field label="食物名称">
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={entry?.name}
                placeholder="例如：便利店鸡肉便当"
              />
            </Field>
            <div className="form-grid">
              <Field label="份量">
                <input
                  name="quantity"
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="any"
                  required
                  defaultValue={entry?.quantity ?? 1}
                />
              </Field>
              <Field label="单位">
                <input name="unit" required defaultValue={entry?.unit ?? "份"} />
              </Field>
              <Field label="这份食物的总热量（kcal）">
                <input
                  name="kcal"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100000"
                  step="any"
                  required
                  defaultValue={entry?.kcal}
                />
              </Field>
              <Field label="蛋白质（g，可留空）">
                <input
                  name="protein"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  defaultValue={entry?.protein ?? ""}
                />
              </Field>
              <Field label="脂肪（g，可留空）">
                <input
                  name="fat"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  defaultValue={entry?.fat ?? ""}
                />
              </Field>
              <Field label="碳水（g，可留空）">
                <input
                  name="carbs"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  defaultValue={entry?.carbs ?? ""}
                />
              </Field>
            </div>
            <Field label="称量方式">
              <input
                name="basis"
                defaultValue={entry?.basis ?? "按食用份量"}
                placeholder="熟重／生重／去皮后净重"
              />
            </Field>
            <Field label="热量来源">
              <select name="source" defaultValue={entry?.source ?? "包装标示"}>
                {[
                  ...new Set([
                    "包装标示",
                    "食堂标示",
                    "自己估算",
                    entry?.source ?? "",
                  ]),
                ]
                  .filter(Boolean)
                  .map((v) => (
                    <option key={v}>{v}</option>
                  ))}
              </select>
            </Field>
            <label className="checkbox">
              <input type="checkbox" name="favorite" />
              另存为常用食品
            </label>
            <p className="quiet">
              留空的营养值会显示未知。修改份量时请同时填写对应的总热量；自动换算可在「食物库」中完成。
            </p>
          </div>
          <div className="food-save"><Button primary>{entry ? "保存修改" : "加入" + MEALS[meal]}</Button></div>
        </form>
      )}
    </div>
  );
}
