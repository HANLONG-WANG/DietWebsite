"use client";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { dayLabel } from "./display";
import { CheckCheck } from "lucide-react";
import { dayPlan } from "@/lib/energy-plan";
import { DatePlanEditor } from "@/components/editors/deficit-plan";
import { round, today, usableDay } from "@/lib/model";
import { type JournalProps } from "@/components/journal/journal-props";
export function EnergyCard({
  d,
  sum,
  burn,
  s,
  change,
  setModal,
  close,
  deletingPhoto,
  setDayComplete,
}: Pick<
  JournalProps,
  | "d"
  | "sum"
  | "burn"
  | "s"
  | "change"
  | "setModal"
  | "close"
  | "deletingPhoto"
  | "setDayComplete"
>) {
  const { confirm } = useDialogs();
  const plan = dayPlan(s, d, burn),
    reference = plan.intake;
  const final = usableDay(s, d);
  const remaining = reference === null ? null : round(reference - sum.kcal);
  const ratio = reference !== null && reference > 0 ? sum.kcal / reference : 0;
  return (
    <section className="energy-card">
      <div className="section-heading">
        <h2>{dayLabel(d.date)}能量账本</h2>
        <span className="tag">
          {d.complete ? "记录完成" : d.entries.length ? "部分记录" : "未记录"}
        </span>
      </div>
      <div className="energy-visual">
        <div
          className="energy-ring"
          style={
            {
              "--excess": `${Math.min(100, Math.max(0, (ratio - 1) * 100))}%`,
              "--progress": `${Math.min(100, ratio * 100)}%`,
            } as React.CSSProperties
          }
        >
          <div>
            <span>已记录摄入</span>
            <strong>{round(sum.kcal).toLocaleString()}</strong>
            <small>kcal</small>
          </div>
        </div>
      </div>
      <div className="energy-legend">
        {reference === null
          ? "尚未设置计划"
          : reference <= 0
            ? "计划缺口已达到或超过估计消耗"
            : (plan.source === "historical-burn"
                ? "当时对照总消耗 "
                : plan.source === "historical"
                  ? "当时参考摄入 "
                  : "计划摄入 ") +
              round(reference).toLocaleString() +
              " kcal"}
      </div>
      <div className="nutrients">
        {[
          ["蛋白质", sum.protein, "protein"],
          ["脂肪", sum.fat, "fat"],
          ["碳水", sum.carbs, "carbs"],
        ].map(([label, value, key]) => (
          <div key={String(key)}>
            <span>{label}</span>
            <strong>
              {!d.entries.length
                ? "—"
                : d.entries.every(
                      (e) => e[key as "protein" | "fat" | "carbs"] === null,
                    )
                  ? "未知"
                  : `${(value as number).toFixed(1)}`}
              <small>
                {d.entries.length &&
                d.entries.every(
                  (e) => e[key as "protein" | "fat" | "carbs"] === null,
                )
                  ? ""
                  : " g"}
              </small>
            </strong>
            <i className={String(key)} />
          </div>
        ))}
      </div>
      {sum.unknown && (
        <p className="quiet">含未知营养值，以上为已知部分合计。</p>
      )}
      <div className="energy-lines">
        <div>
          <span>估计总消耗</span>
          <strong>
            {round(burn).toLocaleString()} <small>kcal</small>
          </strong>
        </div>
        <div>
          <span>{final ? "当天估计缺口" : "计划缺口"}</span>
          <strong className="green">
            {final
              ? round(burn - sum.kcal).toLocaleString()
              : plan.deficit === null
                ? "—"
                : round(plan.deficit).toLocaleString()}{" "}
            <small>kcal</small>
          </strong>
        </div>
      </div>
      <div className="energy-plan-detail">
        <span>
          {plan.source === "historical-burn"
            ? "当时未设置缺口目标。"
            : remaining === null
              ? "设置活动缺口后可查看摄入差额。"
              : final
                ? `${plan.source === "historical" ? "当时参考缺口" : "计划缺口"} ${round(plan.deficit!)} kcal · ${remaining === 0 ? "与计划相符" : remaining > 0 ? "缺口高于计划 " + remaining + " kcal" : "缺口距计划还差 " + -remaining + " kcal"}`
                : remaining < 0
                  ? `已超出摄入计划 ${-remaining} kcal`
                  : `剩余计划摄入 ${remaining} kcal`}
        </span>
        {d.date === today() && (
          <button
            className="text-button"
            onClick={() =>
              setModal(
                <div className="modal-body">
                  <h2>仅调整这一天</h2>
                  <DatePlanEditor
                    state={s}
                    save={change}
                    date={d.date}
                    close={close}
                  />
                </div>,
              )
            }
          >
            仅调整这一天
          </button>
        )}
      </div>
      {d.complete && !final && (
        <p className="energy-note">
          摄入或活动资料尚未齐全，暂不评估当天缺口。
        </p>
      )}
      <button
        className={d.complete ? "complete-button done" : "complete-button"}
        disabled={deletingPhoto}
        onClick={async () => {
          if (
            !d.complete &&
            !d.entries.length &&
            !(await confirm({
              title: "标记为记全？",
              body: "当天还没有已入账的食物。",
              confirmLabel: "仍然记全",
            }))
          )
            return;
          void setDayComplete(!d.complete);
        }}
      >
        <CheckCheck size={17} />
        {d.complete ? "已记全 · 点击重新编辑" : "标记为已记全"}
      </button>
      {d.complete && (
        <p className="quiet">
          {dayLabel(d.date)}记录已锁定。仍可记录骑行，AI 识别和报告会继续更新。
        </p>
      )}
    </section>
  );
}
