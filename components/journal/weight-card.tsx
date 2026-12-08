"use client";
import { Plus, ArrowUpRight, Scale } from "lucide-react";
import { currentWeight, trend } from "@/lib/model";
import { type JournalProps } from "@/components/journal/journal-props";
export function WeightCard({
  s,
  d,
  weightModal,
  navigate,
}: Pick<JournalProps, "s" | "d" | "weightModal" | "navigate">) {
  return (
    <section className="weight-card">
      <div className="section-heading">
        <div>
          <Scale size={19} />
          <h3>体重，一次次靠近</h3>
        </div>
      </div>
      <div className="weight-number">
        {(trend(s).at(-1)?.kg ?? s.profile.initialWeight).toFixed(1)}
        <span>kg</span>
        <button
          className="round-add"
          disabled={d.complete}
          aria-label="记录体重"
          onClick={() => weightModal()}
        >
          <Plus size={19} />
        </button>
      </div>
      <p>
        {trend(s).at(-1)
          ? `${trend(s).at(-1)!.date} · 最近一次实测`
          : `${s.profile.startDate} · PDF 起始参考，待称重`}
      </p>
      <div className="weight-track">
        <i
          style={{
            width: `${Math.max(0, Math.min(100, ((s.profile.initialWeight - currentWeight(s)) / (s.profile.initialWeight - s.profile.target)) * 100))}%`,
          }}
        />
      </div>
      <div className="weight-labels">
        <span>起点 {s.profile.initialWeight} kg</span>
        <span>目标 &lt; {s.profile.target} kg</span>
      </div>
      <button className="text-button" onClick={() => navigate("progress")}>
        查看我的进度
        <ArrowUpRight size={15} />
      </button>
    </section>
  );
}
