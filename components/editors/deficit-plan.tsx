"use client";
import { useState } from "react";
import type { State } from "@/lib/types";
import type { SettingsOp } from "@/lib/journal-ops";
import { weekdays, weekday, weeklyPlan } from "@/lib/energy-plan";
import { today } from "@/lib/model";
import { Button, Field } from "@/components/ui-kit/primitives";
import { toast } from "sonner";

type Props = { state: State; save: (op: SettingsOp) => void };
const valueOf = (value: FormDataEntryValue | null) =>
  value === "" || value === null ? null : Number(value);

export function DatePlanEditor({
  state,
  save,
  date,
  close,
}: Props & { date: string; close?: () => void }) {
  const before = state.plans?.dates[date] ?? null;
  const inherited = weeklyPlan(state, date)?.[weekday(date)] ?? null;
  return (
    <form
      key={date + ":" + before}
      className="plan-form"
      onSubmit={(event) => {
        event.preventDefault();
        const after = valueOf(new FormData(event.currentTarget).get("amount"));
        if (before !== after) save({ type: "plan.date", date, before, after });
        toast("单日计划已更新");
        close?.();
      }}
    >
      <Field label={date + " · 临时缺口（kcal）"}>
        <input
          name="amount"
          type="number"
          inputMode="numeric"
          min="0"
          max="100000"
          step="1"
          placeholder={
            inherited === null ? "未设置周计划" : "周计划 " + inherited
          }
          defaultValue={before ?? ""}
        />
      </Field>
      <p className="quiet">留空恢复周计划。0 表示当天维持体重。</p>
      <Button primary>保存这一天</Button>
    </form>
  );
}

export function PlanSettings({ state, save }: Props) {
  const now = today(),
    [date, setDate] = useState(now);
  const week = weeklyPlan(state, now) ?? Array<number | null>(7).fill(null);
  return (
    <section className="card deficit-settings">
      <h2>计划热量缺口</h2>
      <p>
        设置一周七天的默认缺口，每周重复。从今天起生效。留空表示未设置，0
        表示维持。
      </p>
      <form
        key={now + JSON.stringify(week)}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const after = weekdays.map((_, i) => valueOf(data.get("day" + i)));
          if (after.some((v, i) => v !== week[i]))
            save({
              type: "plan.week",
              date: now,
              before: state.plans?.weeks[now] ?? null,
              after,
            });
          toast("周计划已保存");
        }}
      >
        <div className="weekday-goals">
          {weekdays.map((name, i) => (
            <Field key={name} label={"周" + name + "（kcal）"}>
              <input
                name={"day" + i}
                defaultValue={week[i] ?? ""}
                type="number"
                inputMode="numeric"
                min="0"
                max="100000"
                step="1"
                placeholder="未设置"
              />
            </Field>
          ))}
        </div>
        <Button primary>保存每周计划</Button>
      </form>
      <details className="date-override">
        <summary>临时调整特定日期</summary>
        <Field label="选择日期">
          <input
            type="date"
            min={now}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        {date >= now && (
          <DatePlanEditor state={state} save={save} date={date} />
        )}
      </details>
    </section>
  );
}
