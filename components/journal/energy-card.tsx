"use client";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { dayLabel } from "./display";
import { CheckCheck } from "lucide-react";
import { round } from "@/lib/model";
import { type JournalProps } from "@/components/journal/journal-props";
export function EnergyCard({
  d,
  sum,
  burn,
  planTotal,
  deletingPhoto,
  setDayComplete,
}: Pick<
  JournalProps,
  "d" | "sum" | "burn" | "planTotal" | "deletingPhoto" | "setDayComplete"
>) {
  const { confirm } = useDialogs();
  const reference = planTotal || burn,
    excess = round(sum.kcal - reference);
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
              "--excess": `${Math.min(100, Math.max(0, (sum.kcal / reference - 1) * 100))}%`,
              "--progress": `${Math.min(100, planTotal ? (sum.kcal / planTotal) * 100 : (sum.kcal / burn) * 100)}%`,
            } as React.CSSProperties
          }
        >
          <div>
            <span>已记录摄入</span>
            <strong>{round(sum.kcal).toLocaleString()}</strong>
            <small>kcal</small>
          </div>
        </div>
        {excess > 0 && (
          <p className="energy-excess">
            超出{planTotal ? "参考" : "消耗"} +{excess} kcal
          </p>
        )}
      </div>
      <div className="energy-legend">
        <i />
        实际摄入<span>／</span>
        {planTotal
          ? `食谱参考 ${round(planTotal)} kcal`
          : `对照总消耗 ${round(burn)} kcal`}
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
          <span>{d.complete ? "当天估计缺口" : "暂计差额"}</span>
          <strong className="green">
            {d.entries.length || d.complete
              ? round(burn - sum.kcal).toLocaleString()
              : "—"}{" "}
            <small>kcal</small>
          </strong>
        </div>
      </div>
      <p className="energy-note">
        {d.complete
          ? "消耗为估计值；缺口越大并不代表越好。"
          : "还没记完的一天，不用急着判断缺口。"}
      </p>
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
        {d.complete ? "已记全 · 点击重新编辑" : dayLabel(d.date) + "记全了"}
      </button>
      {d.complete && (
        <p className="quiet">
          {dayLabel(d.date)}记录已锁定。仍可记录骑行，AI 识别和报告会继续更新。
        </p>
      )}
    </section>
  );
}
