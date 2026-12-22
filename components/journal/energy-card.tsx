"use client";
import { Check, Circle, Pencil } from "lucide-react";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { dayLabel } from "./display";
import { dayPlan } from "@/lib/energy-plan";
import { DatePlanEditor } from "@/components/editors/deficit-plan";
import { MEALS } from "@/lib/data";
import { round, today, totals, usableDay } from "@/lib/model";
import type { JournalProps } from "./journal-props";
import { MacroBalance } from "./macro-balance";
import "./energy-card.css";

const format = (n: number) => round(n).toLocaleString("en-US");
function amount(n: number | null) {
  return n === null ? "—" : <>{format(n)} <small>kcal</small></>;
}

export function EnergyCard({ d, sum: recorded, trials, burn, s, change, setModal, close, deletingPhoto, pendingPhotos, setDayComplete }:
  Pick<JournalProps, "d" | "sum" | "trials" | "burn" | "s" | "change" | "setModal" | "close" | "deletingPhoto" | "setDayComplete"> & { pendingPhotos: number }) {
  const { confirm } = useDialogs();
  const plan = dayPlan(s, d, burn);
  // With foods being tried out, the ledger shows the day as it would be with all of them booked.
  const trial = d.complete ? [] : trials.items.map((i) => i.entry);
  const shown = trial.length ? { ...d, entries: [...d.entries, ...trial] } : d;
  const sum = trial.length ? totals(shown.entries) : recorded;
  const trialMeals = Object.entries(MEALS).filter(([meal]) => trial.some((e) => e.meal === meal)).map(([, name]) => name);
  const reference = plan.intake;
  const ratio = reference !== null && reference > 0 ? sum.kcal / reference : null;
  const recordedRatio = reference !== null && reference > 0 ? recorded.kcal / reference : 0;
  const remaining = ratio !== null && reference !== null && plan.deficit !== null ? round(reference - sum.kcal) : null;
  const over = remaining !== null && remaining < 0;
  const historical = plan.source === "historical";
  const targetLabel = historical ? "当时参考摄入" : plan.source === "historical-burn" ? "当时对照总消耗" : "计划摄入";
  const comparison = historical ? "当时参考" : "计划";
  const diffLabel = over ? "已超出" + comparison : remaining === 0 ? "与" + comparison + "持平" : "距" + comparison + "还差";
  const final = usableDay(s, d);
  const editable = d.date === today() && !d.complete;
  const goal = <><span>{historical ? "当时参考缺口" : "计划缺口"}</span>
    <strong>{amount(plan.deficit)} {editable && <Pencil size={12} />}</strong></>;

  async function toggleComplete() {
    if (!d.complete && !(await confirm({
      title: "全天餐食都录完了吗？",
      body: pendingPhotos ? `还有 ${pendingPhotos} 组照片待识别。请确认所有正餐和加餐均已提交。` :
        d.entries.length ? "请确认今天的正餐和加餐均已录入。" : "当天还没有已入账的食物。",
      confirmLabel: "确认已记全",
    }))) return;
    void setDayComplete(!d.complete);
  }

  return (
    <section className="ledger" aria-label={dayLabel(d.date) + "能量账本"}>
      <div className="ledger-heading">
        <h2>{dayLabel(d.date)}能量账本</h2>
        <button className="ledger-status" aria-pressed={d.complete} title={d.complete ? "点击重新编辑" : "标为记全"}
          disabled={deletingPhoto} onClick={toggleComplete}>
          {d.complete ? <Check size={14} /> : <Circle size={11} />}
          {d.complete ? "已记全" : (s.days[d.date] ? "部分记录" : "未记录") + " · 标为记全"}
        </button>
      </div>
      <div className="ledger-overview" data-over={over}>
        <div className="ledger-ring">
          <svg viewBox="0 0 112 112" aria-hidden="true">
            <circle cx="56" cy="56" r="47" stroke="#E3E8DD" />
            {ratio !== null && ratio > 0 && <circle className={trial.length ? "ledger-arc trial" : "ledger-arc"} cx="56" cy="56" r="47"
              pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - Math.min(1, ratio))} />}
            {trial.length > 0 && recordedRatio > 0 && <circle className="ledger-arc" cx="56" cy="56" r="47"
              pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - Math.min(1, recordedRatio))} />}
          </svg>
          <span>{trial.length ? "试算后摄入" : "已记录摄入"}</span><strong>{format(sum.kcal)}</strong><small>kcal</small>
        </div>
        <div className="ledger-summary">
          {remaining !== null ? <>
            <span>{trial.length ? "试算后" : ""}{diffLabel}</span>
            <div className="ledger-difference">{amount(Math.abs(remaining))}</div>
          </> : <b>{reference === null ? "尚未设置计划" : reference <= 0 ? "计划缺口已达到或超过估计消耗" : targetLabel}</b>}
          {reference !== null && reference > 0 && <div className="ledger-target">
            {remaining !== null && targetLabel} <strong>{format(reference)}</strong> kcal
            {ratio !== null && <b>{Math.round(ratio * 100)}%</b>}
          </div>}
          <p>{trial.length ? `已记录 ${format(recorded.kcal)} kcal，${trialMeals.join("、")}试算 +${format(sum.kcal - recorded.kcal)} kcal` : over ? "偶尔多吃一点没关系，明天恢复节奏就好" :
            d.complete ? "当日饮食已记全" : d.entries.length ? "当日饮食记录中" : "今天还没有已入账的食品"}</p>
        </div>
      </div>
      <MacroBalance key={d.date} d={shown} sum={sum} deficit={plan.source === "plan" ? plan.deficit : null} />
      <div className="ledger-formula">
        <div><span>总消耗</span><strong>{amount(burn)}</strong></div>
        <span>−</span>
        {editable ? <button aria-label="仅调整这一天的计划缺口" onClick={() => setModal(
          <div className="modal-body"><h2>调整今日计划缺口</h2>
            <DatePlanEditor state={s} save={change} date={d.date} burn={burn} close={close} /></div>,
        )}>{goal}</button> : <div>{goal}</div>}
        <span>=</span>
        <div><span>{targetLabel}</span><strong>{amount(reference)}</strong></div>
      </div>
      {d.complete && <p className="ledger-note">{final ? <>当天估计缺口 {amount(burn - sum.kcal)} · </> : null}
        饮食已锁定，点「已记全」可重新编辑。</p>}
    </section>
  );
}
