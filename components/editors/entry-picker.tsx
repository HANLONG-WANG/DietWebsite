"use client";
import { useMemo, useState } from "react";
import type { Entry, State, Take } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { round } from "@/lib/model";
import {
  batchStatus,
  entryFromTake,
  exceeds,
  movements,
  r1,
  r2,
  shareFor,
} from "@/lib/kitchen";
import { Button } from "@/components/ui-kit/primitives";
import { remainingText } from "./kitchen/pantry-panel";

/** An entry copied without its pantry link keeps only its food details. */
export function detailsOnly(e: Entry): Entry {
  if (!e.take) return e;
  const { take: _take, ...rest } = e;
  void _take;
  return { ...rest, basis: e.basis.replace(/^来自储备/, "储备食品明细（未扣减）") };
}

export function EntryPicker({
  state,
  entries,
  existing,
  onSave,
}: {
  state: State;
  entries: Entry[];
  existing: Entry[];
  onSave: (e: Entry[]) => void;
}) {
  const moves = useMemo(() => movements(state), [state]);
  const [chosen, setChosen] = useState<string[]>([]);
  // Entries chosen without deducting from their pantry batch; deducting is the default.
  const [kept, setKept] = useState<string[]>([]);
  // Copy what was actually eaten yesterday: the same grams or portions, never "half of what is left now".
  // Only chosen entries that deduct use up a batch, so leaving one out frees its share for the others.
  const plans = useMemo(() => {
    const used = new Map<string, number>();
    return new Map(
      entries.flatMap((e) => {
        const batch = e.take && state.batches?.find((b) => b.id === e.take!.batch);
        if (!e.take || !batch || !chosen.includes(e.id)) return [];
        const status = batchStatus(batch, moves.get(batch.id));
        const before = status.remaining - (used.get(batch.id) ?? 0);
        const keep = e.take.mode === "gram" || e.take.mode === "portion";
        const mode: Take["mode"] = keep ? e.take.mode : "whole";
        const value = keep ? e.take.value : e.take.share;
        const share = shareFor(batch, status, mode, value);
        const ok = share !== null && !exceeds(share, { ...status, remaining: before });
        if (ok && !kept.includes(e.id)) used.set(batch.id, (used.get(batch.id) ?? 0) + share);
        const take: Take | null = ok
          ? { batch: batch.id, mode, value, share, at: new Date().toISOString() }
          : null;
        return [[e.id, { batch, status, before, take }]] as const;
      }),
    );
  }, [entries, state, moves, chosen, kept]);
  const deducts = (id: string) => !kept.includes(id);
  function build(e: Entry): Entry {
    const plan = plans.get(e.id);
    if (!plan?.take || !deducts(e.id)) return detailsOnly(e);
    return {
      ...entryFromTake(plan.batch, plan.take, plan.status, e.meal),
      id: e.id,
      ...(e.note ? { note: e.note } : {}),
    };
  }
  return (
    <div className="modal-body">
      <h2>复制昨天的饮食</h2>
      <p className="quiet">将追加到当天，保留已有 {existing.length} 项。</p>
      <div className="template-checks">
        {(Object.keys(MEALS) as Entry["meal"][])
          .filter((m) => entries.some((e) => e.meal === m))
          .map((m) => {
            const ids = entries.filter((e) => e.meal === m).map((e) => e.id);
            const picked = ids.filter((id) => chosen.includes(id)).length;
            return (
            <div key={m}>
              <label className="checkbox template-meal">
                <input
                  type="checkbox"
                  checked={picked === ids.length}
                  ref={(el) => {
                    if (el) el.indeterminate = picked > 0 && picked < ids.length;
                  }}
                  onChange={(ev) =>
                    setChosen(ev.target.checked ? [...chosen.filter((id) => !ids.includes(id)), ...ids] : chosen.filter((id) => !ids.includes(id)))
                  }
                />
                <span>{MEALS[m]}</span>
              </label>
              {entries
                .filter((e) => e.meal === m)
                .map((e) => {
                  const plan = plans.get(e.id);
                  return (
                    <div key={e.id}>
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={chosen.includes(e.id)}
                          onChange={(ev) =>
                            setChosen(ev.target.checked ? [...chosen, e.id] : chosen.filter((id) => id !== e.id))
                          }
                        />
                        <span>
                          {e.name}
                          <small>
                            {e.quantity} {e.unit} · {round(e.kcal)} kcal{" "}
                          </small>
                        </span>
                      </label>
                      {plan && chosen.includes(e.id) && (
                        plan.take ? (
                          <label className="checkbox k-deduct">
                            <input
                              type="checkbox"
                              checked={deducts(e.id)}
                              onChange={(ev) =>
                                setKept(ev.target.checked ? kept.filter((id) => id !== e.id) : [...kept, e.id])
                              }
                            />
                            <span>
                              从原储备扣减
                              <small>
                                {remainingText(plan.batch, { ...plan.status, remaining: plan.before, remainingWeight: plan.status.gramsPerShare && plan.status.gramsPerShare * plan.before })}
                                {" → "}
                                {deducts(e.id)
                                  ? remainingText(plan.batch, {
                                      ...plan.status,
                                      remaining: plan.before - plan.take.share,
                                      remainingWeight: plan.status.gramsPerShare && plan.status.gramsPerShare * (plan.before - plan.take.share),
                                    })
                                  : "不变"}
                              </small>
                            </span>
                          </label>
                        ) : (
                          <p className="k-note k-deduct">
                            「{plan.batch.name}」{plan.before <= 1e-6 ? "已经吃完" : `余量不足（${plan.batch.portions ? r2(plan.before * plan.batch.portions) + " 份" : r1(plan.before * 100) + "%"}）`}，只复制食品明细，不扣减储备。
                          </p>
                        )
                      )}
                    </div>
                  );
                })}
            </div>
            );
          })}
      </div>
      <Button primary disabled={!chosen.length} onClick={() => onSave(entries.filter((e) => chosen.includes(e.id)).map(build))}>
        追加所选 {chosen.length} 项
      </Button>
    </div>
  );
}
