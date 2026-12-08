"use client";
import { useState } from "react";
import { type State } from "@/lib/types";
import { today, currentWeight } from "@/lib/model";
import { Button, Field } from "@/components/ui-kit/primitives";
export function WeightEditor({
  state,
  date,
  editing,
  onSave,
}: {
  state: State;
  date: string;
  editing: boolean;
  onClose: () => void;
  onSave: (w: State["weights"][number]) => void;
}) {
  const [targetDate, setTargetDate] = useState(date);
  const w = state.weights.find((x) => x.date === targetDate);
  const locked = !!state.days[targetDate]?.complete;
  return (
    <div className="modal-body">
      <p className="eyebrow">SMALL STEPS MATTER</p>
      <h2>
        {editing
          ? "修改称重记录"
          : targetDate === today()
            ? "记下今天的体重"
            : `记下 ${Number(targetDate.slice(5, 7))}月${Number(targetDate.slice(8))}日 的体重`}
      </h2>
      {!editing && w && <p className="quiet">该日已有 {w.kg} kg，保存将更新</p>}
      <p className="quiet">
        尽量在起床、如厕后、进食前称量。同一天再次保存会更新该日记录。
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (locked) return;
          const f = new FormData(e.currentTarget);
          onSave({
            id: w?.id ?? crypto.randomUUID(),
            date: targetDate,
            kg: Number(f.get("kg")),
            note: String(f.get("note")),
          });
        }}
      >
        <Field label="称重日期">
          <input
            name="date"
            type="date"
            required
            max={today()}
            value={targetDate}
            disabled={editing}
            onChange={(e) => setTargetDate(e.target.value)}
          />
        </Field>
        <Field label="体重（kg）">
          <input
            autoFocus
            key={targetDate + "kg"}
            name="kg"
            type="number"
            inputMode="decimal"
            required
            min="30"
            max="400"
            step="0.1"
            placeholder={currentWeight(state).toFixed(1)}
            defaultValue={w?.kg}
          />
        </Field>
        <Field label="备注（可选）">
          <input
            key={targetDate + "note"}
            name="note"
            defaultValue={w?.note}
            placeholder="晨重／饭后／经期等"
          />
        </Field>
        {locked && (
          <p className="quiet">该日期已记全，请先重新编辑当天记录。</p>
        )}
        <Button primary disabled={locked}>
          保存体重
        </Button>
      </form>
    </div>
  );
}
