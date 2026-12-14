"use client";
import type { Batch, Component, Entry, Food, Recognition, State } from "@/lib/types";
import { AMOUNT_SOURCES, componentNutrition, componentsNutrition, r1, r2, scaledComponents } from "@/lib/kitchen";
import { TempTag } from "./shared";

function Lines({ components, note }: { components: Component[]; note?: string }) {
  return (
    <div className="k-lines">
      {components.map((c) => {
        const n = componentNutrition(c);
        const used = c.used ?? 1;
        return (
          <div className="k-lines-row" key={c.id}>
            <span className="k-lines-name">
              {c.name}
              {c.temp && <TempTag />}
              {c.inferred && <span className="k-tag plain after">推测</span>}
              {c.edited && <span className="k-tag soft after">已修正</span>}
              {c.take && <span className="k-tag soft after">储备</span>}
            </span>
            <span className="k-lines-qty">
              {r1(c.quantity * used)} {c.unit}
              {used !== 1 && <em>投入 {r2(c.quantity)}</em>}
              {c.amountSource && c.amountSource !== "entered" && c.amountSource !== "ai" && <em>{AMOUNT_SOURCES[c.amountSource]}</em>}
            </span>
            <span className="k-lines-kcal">{n ? `${Math.round(n.kcal)} kcal` : "—"}</span>
          </div>
        );
      })}
      {note && <p className="k-note">{note}</p>}
    </div>
  );
}

export function ScaledComponents({ batch, share }: { batch: Batch; share: number }) {
  if (!batch.components.length) return null;
  return (
    <details className="k-details">
      <summary>展开食材 · {batch.components.length} 项</summary>
      <Lines components={scaledComponents(batch, share)} note="按占整锅的份额分摊，默认各部分组成近似均匀。" />
    </details>
  );
}

/** How far the lines' own sum is from recorded totals that come from a label, a lookup or an estimate. */
function gapNote(lines: Component[], kcal: number, method: Recognition["method"]) {
  const sum = componentsNutrition(lines);
  const gap = sum ? Math.round(sum.kcal - kcal) : 0;
  if (!sum || Math.abs(gap) < 1) return undefined;
  const from = method === "label" ? "来自标签" : method === "lookup" ? "来自查到的资料" : "为估算";
  return `食材推算合计 ${Math.round(sum.kcal)} kcal，比入账值${gap > 0 ? "多" : "少"} ${Math.abs(gap)} kcal。入账值${from}，食材用量为推算。`;
}

/** The ingredient lines behind a journal entry, cooked directly or taken from a batch. */
export function EntryComponents({ entry, state }: { entry: Entry; state: State }) {
  const batch = entry.take && state.batches?.find((b) => b.id === entry.take!.batch);
  const lines = entry.components ?? (batch ? scaledComponents(batch, entry.take!.share) : null);
  if (!lines?.length) return null;
  return (
    <details className="k-details k-entry-lines">
      <summary>食材 · {lines.length} 项</summary>
      {/* Recognized food: the recorded total can come from a label while the lines are estimates. */}
      <Lines components={lines} note={entry.recognition && gapNote(lines, entry.kcal, entry.recognition.method)} />
    </details>
  );
}

/** A bought or canteen dish's lines for one basis amount; journal entries get them scaled. */
export function FoodComponents({ food }: { food: Food }) {
  if (!food.components?.length) return null;
  return <Lines components={food.components} note={gapNote(food.components, food.kcal, food.method ?? "estimate")} />;
}
