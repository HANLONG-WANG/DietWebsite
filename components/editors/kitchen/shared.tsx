"use client";
import { useState, type InputHTMLAttributes } from "react";
import { Minus, Plus } from "lucide-react";
import type { Extra, Nutrition } from "@/lib/types";
import { EXTRA_NUTRIENTS, nutrientInfo, type ExtraKey } from "@/lib/nutrients";
import { r1, r2 } from "@/lib/kitchen";

export const ORIGINS = ["自制", "食堂", "餐厅", "便利店", "超市熟食", "其他"] as const;

/**
 * A number typed as text. What is being typed stays as typed until the field is left, so "1." or "0.0" can be
 * continued; showing the parsed number instead would drop the trailing point. Empty reports null.
 */
export function DecimalInput({
  value,
  onValue,
  format = String,
  ...rest
}: {
  value: number | null | undefined;
  onValue: (v: number | null) => void;
  format?: (v: number) => string | number;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur">) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      inputMode="decimal"
      {...rest}
      value={text ?? (value === null || value === undefined ? "" : format(value))}
      onChange={(e) => {
        setText(e.target.value);
        const t = e.target.value.trim();
        if (t === "") onValue(null);
        else if (Number.isFinite(Number(t))) onValue(Number(t));
      }}
      onBlur={() => setText(null)}
    />
  );
}

const show = (v: number | null, kcal = false) =>
  v === null ? "—" : kcal ? Math.round(v) : r1(v);

export function NutritionStats({ n }: { n: Nutrition }) {
  const part = (k: string) => n.incomplete?.includes(k);
  return (
    <div className="k-stats">
      {(
        [
          ["热量", n.kcal, "kcal", "kcal"],
          ["蛋白质", n.protein, "g", "protein"],
          ["脂肪", n.fat, "g", "fat"],
          ["碳水", n.carbs, "g", "carbs"],
        ] as const
      ).map(([label, v, unit, key]) => (
        <div key={label}>
          <small>{label}</small>
          <b>
            {part(key) && v !== null ? "≥" : ""}
            {show(v, key === "kcal")}
          </b>
          <em>{unit}</em>
        </div>
      ))}
      {n.extra && Object.keys(n.extra).length > 0 && (
        <p className="k-extra-line">
          {Object.entries(n.extra).map(([k, v]) => {
            const info = nutrientInfo(k);
            return (
              <span key={k}>
                {info?.label ?? k} {part(k) ? "≥" : ""}
                {r1(v)} {info?.unit}
              </span>
            );
          })}
        </p>
      )}
      {!!n.incomplete?.length && (
        <p className="k-note">≥ 表示部分食材缺少该项数据，只是已知小计。</p>
      )}
    </div>
  );
}

export function Stepper({
  value,
  step,
  onChange,
  label,
  min = 0,
}: {
  value: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
}) {
  // The buttons move to the neighbouring multiple of `step`, so an odd value (typed, or clamped) rejoins the grid
  // instead of carrying its fraction along: 2.5 → 2 / 3, never 0.1 → 1.1.
  const down = r2((Math.ceil(value / step - 1e-9) - 1) * step);
  const up = r2((Math.floor(value / step + 1e-9) + 1) * step);
  return (
    <span className="k-stepper">
      <button type="button" aria-label={"减少" + label} disabled={down < min} onClick={() => onChange(down)}>
        <Minus size={14} />
      </button>
      <DecimalInput aria-label={label} value={value} format={r1} onValue={(v) => v !== null && v >= min && onChange(v)} />
      <button type="button" aria-label={"增加" + label} onClick={() => onChange(up)}>
        <Plus size={14} />
      </button>
    </span>
  );
}

/** "＋ 添加其他营养素": only chosen nutrients get an input. Missing keys stay unrecorded. */
export function ExtraFields({
  value,
  onChange,
}: {
  value: Extra;
  onChange: (v: Extra) => void;
}) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<ExtraKey[]>(Object.keys(value) as ExtraKey[]);
  const groups = [...new Set(EXTRA_NUTRIENTS.map((n) => n.group))];
  return (
    <div className="k-extra">
      {shown.map((key) => {
        const info = nutrientInfo(key)!;
        return (
          <label key={key} className="k-extra-row">
            <span>{info.label}</span>
            <DecimalInput
              placeholder="未填"
              value={value[key]}
              onValue={(v) => {
                const next = { ...value };
                if (v === null) delete next[key];
                else next[key] = v;
                onChange(next);
              }}
            />
            <em>{info.unit}</em>
            <button
              type="button"
              className="k-link"
              onClick={() => {
                setShown(shown.filter((k) => k !== key));
                const next = { ...value };
                delete next[key];
                onChange(next);
              }}
            >
              移除
            </button>
          </label>
        );
      })}
      <button type="button" className="k-link green" onClick={() => setOpen(!open)}>
        {open ? "收起" : "＋ 添加其他营养素"}
      </button>
      {open && (
        <div className="k-extra-picker">
          {groups.map((g) => (
            <div key={g}>
              <small>{g}</small>
              <div className="k-chips">
                {EXTRA_NUTRIENTS.filter((n) => n.group === g).map((n) => (
                  <button
                    type="button"
                    key={n.key}
                    className={shown.includes(n.key) ? "on" : ""}
                    onClick={() =>
                      setShown(shown.includes(n.key) ? shown : [...shown, n.key])
                    }
                  >
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <p className="k-note">未填写的项目视为没有数据，不会当作 0。糖质、膳食纤维属于碳水化合物，不会重复相加。</p>
        </div>
      )}
    </div>
  );
}

export const TempTag = () => <span className="k-tag">临时</span>;
