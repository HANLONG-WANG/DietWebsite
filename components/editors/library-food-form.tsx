"use client";
import { useRef, useState } from "react";
import { ImagePlus, Images, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Extra, Food, Origin, UnitConversion } from "@/lib/types";
import { COOKING, PROCESSING } from "@/lib/food-attributes";
import { convert, normalizeUnit } from "@/lib/kitchen";
import { Button, Field } from "@/components/ui-kit/primitives";
import { ExtraFields, ORIGINS } from "./kitchen/shared";
import { FoodComponents } from "./kitchen/components-view";
import { FoodThumb, coverUrl } from "@/components/ui-kit/food-thumb";
import { coverFile, uploadCovers } from "@/lib/client/covers";
import { preparePhoto } from "@/lib/prepare-photo";

type Draft = {
  kind: "ingredient" | "dish";
  name: string;
  brand: string;
  quantity: string;
  unit: string;
  kcal: string;
  protein: string;
  fat: string;
  carbs: string;
  extra: Extra;
  units: { unit: string; amount: string; of: string }[];
  rawState: "" | "生" | "熟";
  prep: string;
  cooking: string;
  processing: string;
  origin: "" | Origin;
  rawMaterials: string;
  source: string;
  basis: string;
  note: string;
  cover: string;
};
const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function draftOf(f: Partial<Food> | undefined, kind: Draft["kind"]): Draft {
  return {
    kind: f?.kind ?? kind,
    name: f?.name ?? "",
    brand: f?.brand ?? "",
    quantity: str(f?.quantity ?? 100),
    unit: f?.unit ?? "克",
    kcal: str(f?.kcal),
    protein: str(f?.protein),
    fat: str(f?.fat),
    carbs: str(f?.carbs),
    extra: f?.extra ?? {},
    units: (f?.units ?? []).map((u) => ({ unit: u.unit, amount: String(u.amount), of: u.of })),
    rawState: f?.rawState ?? "",
    prep: f?.prep ?? "",
    cooking: f?.cooking ?? "",
    processing: f?.processing ?? "",
    origin: f?.origin ?? "",
    rawMaterials: f?.rawMaterials ?? "",
    source: f?.source ?? "包装标示",
    basis: f?.basis ?? "",
    note: f?.note ?? "",
    cover: f?.cover ?? "",
  };
}

/** Creates or edits a reusable food. Recipes keep their lines; the recipe itself is edited in「自己做」. */
export function LibraryFoodForm({
  food,
  kind = "ingredient",
  onSave,
  onEditRecipe,
  onEditLines,
  evidence,
}: {
  evidence?: React.ReactNode;
  food?: Food;
  kind?: Draft["kind"];
  onSave: (food: Food) => void;
  onEditRecipe?: () => void;
  /** Opens the editor for a dish's ingredient lines. */
  onEditLines?: () => void;
}) {
  const [d, setD] = useState(() => draftOf(food, kind));
  // An existing entry opens read-only; fields unlock only after「编辑」.
  const [editing, setEditing] = useState(!food);
  const [error, setError] = useState("");
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD({ ...d, [k]: v });
  const text = (k: keyof Draft) => ({
    value: d[k] as string,
    onChange: (e: { target: { value: string } }) => set(k, e.target.value as never),
  });
  const recipe = food?.recipe;

  function submit() {
    setError("");
    const num = (s: string) => (s.trim() === "" ? null : Number(s));
    const quantity = Number(d.quantity),
      kcal = Number(d.kcal);
    if (!d.name.trim()) return setError("请填写名称");
    if (!(quantity > 0) || !d.unit.trim()) return setError("请填写营养基准的数量和单位");
    if (d.kcal.trim() === "" || !(kcal >= 0)) return setError("请填写热量");
    const pfc = [num(d.protein), num(d.fat), num(d.carbs)];
    if (pfc.some((v) => v !== null && !(v >= 0))) return setError("蛋白质、脂肪、碳水需为非负数");
    const units: UnitConversion[] = [];
    for (const u of d.units) {
      if (!u.unit.trim() && !u.amount.trim()) continue;
      const amount = Number(u.amount);
      if (!u.unit.trim() || !u.of.trim() || !(amount > 0)) return setError("换算单位需要填写完整，例如 1 个 = 50 克");
      units.push({ unit: normalizeUnit(u.unit.trim()), amount, of: normalizeUnit(u.of.trim()) });
    }
    const unit = normalizeUnit(d.unit.trim());
    const opt = <T,>(k: string, v: T | "" | undefined) => (v === "" || v === undefined ? {} : { [k]: v });
    const after: Food = {
      ...(food?.recipe ? { recipe: food.recipe } : {}),
      ...(food?.sourcePhotos ? { sourcePhotos: food.sourcePhotos } : {}),
      ...(food?.evidence ? { evidence: food.evidence } : {}),
      ...(food?.components ? { components: food.components } : {}),
      ...(food?.method ? { method: food.method } : {}),
      ...(food?.starred ? { starred: true } : {}),
      id: food?.id ?? crypto.randomUUID(),
      kind: d.kind,
      name: d.name.trim(),
      quantity,
      unit,
      kcal,
      protein: pfc[0],
      fat: pfc[1],
      carbs: pfc[2],
      basis: d.basis.trim() || `每 ${quantity} ${unit}`,
      source: d.source,
      ...(Object.keys(d.extra).length ? { extra: d.extra } : {}),
      ...(units.length ? { units } : {}),
      ...opt("brand", d.brand.trim()),
      ...opt("rawState", d.rawState),
      ...opt("prep", d.prep.trim()),
      ...opt("cooking", d.cooking.trim()),
      ...opt("processing", d.processing.trim()),
      ...opt("origin", d.origin),
      ...opt("rawMaterials", d.rawMaterials.trim()),
      ...opt("note", d.note.trim()),
      ...opt("cover", d.cover),
    } as Food;
    onSave(after);
  }

  // Lines are stated for one basis amount, so the basis cannot change under them.
  const lockBasis = !!food?.components?.length;
  const baseUnits = [...new Set([d.unit, ...d.units.flatMap((u) => [u.unit, u.of])].filter(Boolean))];
  return (
    <div className={editing ? "k-lib-form" : "k-lib-form k-readonly"}>
      <CoverPicker name={d.name || food?.name || "食"} value={d.cover} jobId={food?.sourcePhotos} editing={editing} onChange={(cover) => set("cover", cover)} />
      <fieldset className="k-lib-fields" disabled={!editing}>
      <div className="k-chips">
        {(
          [
            ["ingredient", "食材", "可单独入账，也可作为其他食物的组成"],
            ["dish", "食物", "成品或料理，可以有食谱"],
          ] as const
        ).map(([k, label, hint]) => (
          <button key={k} type="button" className={d.kind === k ? "on" : ""} title={hint} onClick={() => set("kind", k)}>
            {label}
          </button>
        ))}
      </div>
      <div className="form-grid">
        <Field label="名称">
          <input maxLength={120} placeholder="例如：鸡胸肉（生）" {...text("name")} />
        </Field>
        <Field label="品牌或具体商品（选填）">
          <input maxLength={120} placeholder="例如：キッコーマン" {...text("brand")} />
        </Field>
      </div>
      <h3 className="k-form-h">营养数据</h3>
      <div className="k-basis">
        <span>每</span>
        <input aria-label="基准数量" inputMode="decimal" className="k-num" disabled={lockBasis} {...text("quantity")} />
        <input aria-label="基准单位" className="k-unit-input" disabled={lockBasis} {...text("unit")} />
        <span className="quiet">
          {lockBasis ? "食材明细按这个基准量记录，基准不能修改" : "按包装标注的基准填写，例如每 100 克、每 15 毫升、每 1 袋"}
        </span>
      </div>
      <div className="form-grid four">
        <Field label="热量 kcal">
          <input inputMode="decimal" {...text("kcal")} />
        </Field>
        <Field label="蛋白质 g">
          <input inputMode="decimal" placeholder="未知" {...text("protein")} />
        </Field>
        <Field label="脂肪 g">
          <input inputMode="decimal" placeholder="未知" {...text("fat")} />
        </Field>
        <Field label="碳水 g">
          <input inputMode="decimal" placeholder="未知" {...text("carbs")} />
        </Field>
      </div>
      <ExtraFields value={d.extra} onChange={(extra) => set("extra", extra)} />
      <div className="form-grid">
        <Field label="数据来源">
          <select {...text("source")}>
            {[...new Set(["包装标示", "官方公开数据", "食品成分数据库", "食堂标示", "自己估算", "自制计算", d.source])].filter(Boolean).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </Field>
        <Field label="基准说明（选填）">
          <input placeholder="例如：可食部、去皮后净重" {...text("basis")} />
        </Field>
      </div>

      <h3 className="k-form-h">单位换算</h3>
      <p className="k-note">记录时可以按这些单位填写。质量和体积之间需要按这种食材的依据换算，例如酱油 1 毫升 ≈ 1.15 克。</p>
      {d.units.map((u, i) => {
        const ok = Number(u.amount) > 0 && convert(1, u.unit, d.unit, d.units.map((x) => ({ ...x, amount: Number(x.amount) || 1 }))) !== null;
        return (
          <div className="k-unit-row" key={i}>
            <span>1</span>
            <input aria-label="单位" placeholder="个" value={u.unit} onChange={(e) => set("units", d.units.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} />
            <span>=</span>
            <input aria-label="换算数量" inputMode="decimal" className="k-num" value={u.amount} onChange={(e) => set("units", d.units.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            <input aria-label="换算到的单位" list="k-base-units" value={u.of} onChange={(e) => set("units", d.units.map((x, j) => (j === i ? { ...x, of: e.target.value } : x)))} />
            <button type="button" className="icon-button" aria-label="删除这条换算" onClick={() => set("units", d.units.filter((_, j) => j !== i))}>
              <Trash2 size={15} />
            </button>
            {u.unit && u.amount && !ok && <small className="k-alert">无法换算到 {d.unit}</small>}
          </div>
        );
      })}
      <datalist id="k-base-units">
        {baseUnits.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      <button type="button" className="k-link green" onClick={() => set("units", [...d.units, { unit: "", amount: "", of: d.unit }])}>
        ＋ 添加换算单位
      </button>

      <h3 className="k-form-h">状态与来源</h3>
      <div className="form-grid four">
        <Field label="生熟">
          <select {...text("rawState")}>
            <option value="">未填写</option>
            <option>生</option>
            <option>熟</option>
          </select>
        </Field>
        <Field label="预处理">
          <input list="k-prep" placeholder="去皮、带皮…" {...text("prep")} />
        </Field>
        <Field label="烹饪方式">
          <input list="k-cooking" placeholder="未填写" {...text("cooking")} />
        </Field>
        <Field label="加工状态">
          <input list="k-processing" placeholder="未填写" {...text("processing")} />
        </Field>
      </div>
      <datalist id="k-prep">
        {["去皮", "带皮", "去骨", "带骨", "可食部"].map((v) => <option key={v} value={v} />)}
      </datalist>
      <datalist id="k-cooking">
        {COOKING.map((v) => <option key={v} value={v} />)}
      </datalist>
      <datalist id="k-processing">
        {PROCESSING.map((v) => <option key={v} value={v} />)}
      </datalist>
      <Field label="食物来源（选填）">
        <select {...text("origin")}>
          <option value="">未填写</option>
          {ORIGINS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </Field>
      <Field label="配料表（复合食材，选填）">
        <textarea rows={3} placeholder="照抄包装上的原材料名，例如：小麦粉、食用油脂、砂糖、食盐、咖喱粉…" {...text("rawMaterials")} />
      </Field>
      <p className="k-note">只保存配料名称；名称本身不代表各原料的用量，统计时不会和这项食材的营养重复相加。</p>
      <Field label="备注（选填）">
        <input maxLength={1000} {...text("note")} />
      </Field>
      </fieldset>
      {!!food?.components?.length && (
        <div className="k-panel">
          <div className="k-line">
            <h3>食材明细</h3>
            <small>
              每 {food.quantity} {food.unit} · {food.components.length} 种食材
            </small>
          </div>
          <FoodComponents food={food} />
          <p className="k-note">从食品库记录这份食品时，食材会按食用量分摊进日记。修改明细不会改动过去的记录。</p>
          {onEditLines && (
            <button type="button" className="button" onClick={onEditLines}>
              编辑食材
            </button>
          )}
        </div>
      )}
      {recipe && (
        <div className="k-panel">
          <div className="k-line">
            <h3>食谱</h3>
            <small>
              {recipe.components.length} 种食材 · {recipe.portions ?? 1} 份{recipe.weight ? ` · ${recipe.weight} 克` : ""}
            </small>
          </div>
          <p className="k-note">上面的营养是每份的值，由食谱计算。修改食谱后会重新计算。</p>
          {onEditRecipe && (
            <button type="button" className="button" onClick={onEditRecipe}>
              编辑食谱
            </button>
          )}
        </div>
      )}
      {evidence}
      {error && <p className="k-alert">{error}</p>}
      <div className="food-save">
        {!editing ? (
          <Button primary onClick={() => setEditing(true)}>
            编辑
          </Button>
        ) : (
          <div className="k-save-row">
            {food && (
              <Button
                onClick={() => {
                  setD(draftOf(food, kind));
                  setError("");
                  setEditing(false);
                }}
              >
                取消
              </Button>
            )}
            <Button primary onClick={submit}>
              {food ? "保存修改" : "加入食品库"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The cover shown in lists and the journal: upload one, or take one of the photos the entry was built from. */
function CoverPicker({
  name,
  value,
  jobId,
  editing,
  onChange,
}: {
  name: string;
  value: string;
  jobId?: string;
  editing: boolean;
  onChange: (cover: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<string[] | null>(null);
  const picture = value ? { src: coverUrl(value), images: [coverUrl(value)] } : null;
  async function use(source: () => Promise<Blob>) {
    setBusy(true);
    try {
      const [id] = await uploadCovers([await coverFile(await source())]);
      onChange(id);
      setPhotos(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "封面上传失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  async function showPhotos() {
    if (photos) return setPhotos(null);
    const res = await fetch(`/api/food-photos?id=${jobId}`, { cache: "no-store" });
    if (!res.ok) return toast.error("建档照片读取失败");
    setPhotos(((await res.json()) as { images: string[] }).images);
  }
  return (
    <div className="k-cover">
      <FoodThumb name={name} picture={picture} />
      <div className="k-cover-side">
        <b>封面</b>
        {editing ? (
          <div className="k-cover-actions">
            <button type="button" className="k-link green" disabled={busy} onClick={() => input.current?.click()}>
              <ImagePlus size={14} /> {busy ? "处理中…" : value ? "换一张" : "上传照片"}
            </button>
            {jobId && (
              <button type="button" className="k-link green" disabled={busy} onClick={() => void showPhotos()}>
                <Images size={14} /> 从建档照片选
              </button>
            )}
            {value && (
              <button type="button" className="k-link" disabled={busy} onClick={() => onChange("")}>
                移除
              </button>
            )}
          </div>
        ) : (
          <small className="quiet">{value ? "点图片可放大查看" : "还没有封面，点「编辑」后可以添加"}</small>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void use(() => preparePhoto(file));
          }}
        />
      </div>
      {editing && photos && (
        <div className="k-cover-photos">
          {photos.map((src, i) => (
            <button
              type="button"
              key={src}
              disabled={busy}
              aria-label={`用第 ${i + 1} 张作封面`}
              onClick={() => void use(() => fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject(Error("照片读取失败")))))}
            >
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
