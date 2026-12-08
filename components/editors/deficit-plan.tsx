"use client";
import { useState } from "react";
import type { ActivityGoals, State } from "@/lib/types";
import type { SettingsOp } from "@/lib/journal-ops";
import { MODES } from "@/lib/data";
import {
  activityModes,
  activityOn,
  activityPlan,
  defaultDeficit,
  initialActivityGoals,
} from "@/lib/energy-plan";
import { today } from "@/lib/model";
import { Button, Field } from "@/components/ui-kit/primitives";
import { toast } from "sonner";

type Props = { state: State; save: (op: SettingsOp) => void };
const valueOf = (value: FormDataEntryValue | null) =>
  value === "" || value === null ? null : Number(value);

export function DatePlanEditor(props: Props & { date: string; close?: () => void; burn?: number }) {
  return <DatePlanForm key={props.date + ":" + props.state.plans?.dates[props.date]} {...props} />;
}

function DatePlanForm({
  state,
  save,
  date,
  close,
  burn,
}: Props & { date: string; close?: () => void; burn?: number }) {
  const before = state.plans?.dates[date] ?? null;
  const mode = activityOn(state, date);
  const inherited = defaultDeficit(state, date, mode);
  const [draft, setDraft] = useState(String(before ?? ""));
  const effective = draft === "" ? inherited : Number(draft);
  return (
    <form
      className="plan-form"
      onSubmit={(event) => {
        event.preventDefault();
        const after = valueOf(new FormData(event.currentTarget).get("amount"));
        if (before !== after) save({ type: "plan.date", date, before, after });
        toast("单日计划已更新");
        close?.();
      }}
    >
      {burn !== undefined && <div className="ledger-plan-preview">
        <span>计划缺口<strong>{effective ?? "—"} <small>kcal</small></strong></span>
        <span>对应计划摄入<strong>{effective === null ? "—" : Math.round(burn - effective).toLocaleString()} <small>kcal</small></strong></span>
      </div>}
      <Field label={date + " · 临时缺口（kcal）"}>
        <input
          name="amount"
          type="number"
          inputMode="numeric"
          min="0"
          max="100000"
          step="1"
          placeholder={
            inherited === null ? "未设置默认缺口" : "当天默认 " + inherited
          }
          value={draft}
          onChange={e => setDraft(e.target.value)}
        />
      </Field>
      {burn !== undefined && <div className="ledger-plan-controls">
        <input type="range" aria-label="快速调整计划缺口" min="0" max={Math.max(1200, effective ?? 0)}
          step="1" value={effective ?? 0} onChange={e => setDraft(e.target.value)} />
        <div>{[400, 600, 800].map((value, i) => <button type="button" key={value}
          aria-pressed={effective === value} onClick={() => setDraft(String(value))}>
          {["温和", "常规", "积极"][i]} {value}</button>)}</div>
      </div>}
      <p className="quiet">
        当天活动：{MODES[mode].name}。留空使用当天默认缺口。
      </p>
      <Button primary>保存这一天</Button>
    </form>
  );
}

export function PlanSettings({ state, save }: Props) {
  const now = today(),
    [date, setDate] = useState(now);
  const current = activityPlan(state, now);
  const goals = initialActivityGoals(state, now);
  return (
    <section className="card deficit-settings">
      <h2>计划热量缺口</h2>
      <p>
        从保存当天起生效。在日记里更换当天活动，默认缺口也会随之切换。留空表示未设置。低于 200 kcal 使用保持期营养参考，其余使用减脂期参考。
      </p>
      {!current && Object.keys(state.plans?.weeks ?? {}).length > 0 && (
        <p className="quiet">
          首次保存前沿用原星期计划。能从原日程确定的数值已预填，请核对后保存。
        </p>
      )}
      <form
        key={now + JSON.stringify(goals)}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const after = Object.fromEntries(
            activityModes.map((mode) => [mode, valueOf(data.get(mode))]),
          ) as ActivityGoals;
          if (
            !current ||
            activityModes.some((mode) => after[mode] !== goals[mode])
          )
            save({
              type: "plan.activity",
              date: now,
              before: state.plans?.activities?.[now] ?? null,
              after,
            });
          toast("活动缺口计划已保存");
        }}
      >
        <div className="activity-goals">
          {activityModes.map((mode) => (
            <Field key={mode} label={MODES[mode].name + "（kcal）"}>
              <input
                name={mode}
                defaultValue={goals[mode] ?? ""}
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
        <Button primary>保存活动缺口</Button>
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
