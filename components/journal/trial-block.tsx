"use client";
import { Calculator, X } from "lucide-react";
import { EntryComponents } from "@/components/editors/kitchen/components-view";
import { FoodThumb, entryPicture } from "@/components/ui-kit/food-thumb";
import { MEALS } from "@/lib/data";
import { round, totals } from "@/lib/model";
import type { TrialItem } from "@/lib/trial";
import type { Meal, State } from "@/lib/types";
import type { Trials } from "./use-trials";
import "./trial.css";

/** One meal's trial foods: not recorded yet, and booked or cleared together. */
export function TrialBlock({
  s,
  meal,
  items,
  trials,
  complete,
  edit,
}: {
  s: State;
  meal: Meal;
  items: TrialItem[];
  trials: Trials;
  complete: boolean;
  edit: (item: TrialItem) => void;
}) {
  const state = trials.preview ?? s;
  const { short, waits } = trials.issues(meal);
  const busy = trials.booking !== null;
  const blocked = complete
    ? "当天已记全，解锁后才能入账"
    : waits.length
      ? `取用了${waits.map((m) => MEALS[m]).join("、")}试算里做的储备，请先把${waits.map((m) => MEALS[m]).join("、")}入账`
      : "";
  return (
    <div className="trial-block" role="group" aria-label={`${MEALS[meal]}试算`}>
      <div className="trial-head">
        <span>
          <Calculator size={14} /> 试算
        </span>
        <small>
          {items.length} 项 · +{round(totals(items.map((i) => i.entry)).kcal)} kcal
        </small>
      </div>
      {items.map((item) => {
        const e = item.entry;
        return (
          <div className="food-row" key={e.id} data-short={!!short[e.id]}>
            <FoodThumb name={e.name} picture={entryPicture(e, state, [])} />
            <div className="food-info">
              <button className="food-name" disabled={complete || busy} onClick={() => edit(item)}>
                {e.name}
              </button>
              <small>
                {Math.round(e.quantity * 100) / 100} {e.unit}
                {e.basis && ` · ${e.basis}`}
              </small>
              {short[e.id] && <small className="trial-short">{short[e.id]}</small>}
            </div>
            <span>
              {round(e.kcal)} <small>kcal</small>
            </span>
            <button className="icon-button" aria-label={`从试算删除${e.name}`} disabled={busy} onClick={() => void trials.remove(item)}>
              <X size={15} />
            </button>
            <EntryComponents entry={e} state={state} />
          </div>
        );
      })}
      <div className="trial-foot">
        {blocked && <small>{blocked}</small>}
        <button className="button" disabled={busy} onClick={() => void trials.clear(meal)}>
          清空
        </button>
        <button className="primary" disabled={busy || !!blocked} onClick={() => void trials.book(meal)}>
          {trials.booking === meal ? "入账中…" : "入账"}
        </button>
      </div>
    </div>
  );
}
