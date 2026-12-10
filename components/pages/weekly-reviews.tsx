"use client";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import { NotebookPen, ChevronLeft, ChevronRight } from "lucide-react";
import { type State } from "@/lib/types";
import {
  today,
  addDays,
  monday,
  round,
  weekStats,
  sourceHash,
} from "@/lib/model";
import { Button, Metric } from "@/components/ui-kit/primitives";
import { ReportPaper } from "@/components/pages/report-paper";
export function Reviews({
  state: s,
  ready,
  onGenerated,
}: {
  state: State;
  ready: boolean;
  onGenerated: () => void;
}) {
  const [week, setWeek] = useState(monday(addDays(today(), -7))),
    [busy, setBusy] = useState(false),
    [hash, setHash] = useState(""),
    [version, setVersion] = useState("");
  const w = weekStats(s, week),
    reviews = s.reviews
      .filter((r) => r.week === week)
      .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)),
    selected = reviews.find((r) => r.id === version) ?? reviews[0];
  useEffect(() => {
    sourceHash(s, week).then(setHash);
  }, [s, week]);
  async function generate() {
    setBusy(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: crypto.randomUUID(), week }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw Error(body.error ?? "无法生成周报");
      onGenerated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "生成失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PAUSE. REFLECT. CONTINUE.</p>
          <h1>每周，给自己一点回望。</h1>
          <p>看清发生了什么，再决定下一小步。</p>
        </div>
        <div className="date-nav">
          <button
            aria-label="上一周"
            onClick={() => {
              setWeek(addDays(week, -7));
              setVersion("");
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <label>
            <span>
              {week} — {w.end.slice(5)}
            </span>
            <input
              aria-label="选择周报日期"
              type="date"
              value={week}
              max={today()}
              onChange={(e) =>
                e.target.value && setWeek(monday(e.target.value))
              }
            />
          </label>
          <button
            disabled={week >= monday(today())}
            aria-label="下一周"
            onClick={() => {
              setWeek(addDays(week, 7));
              setVersion("");
            }}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="metrics-grid three">
        <Metric label="完整记录" value={`${w.complete.length}/7`} unit="天" />
        <Metric
          label="完整日平均摄入"
          value={w.avg === null ? "—" : round(w.avg).toLocaleString("en-US")}
          unit="kcal"
        />
        <Metric label="本周称重" value={w.weights.length} unit="次" />
      </div>
      {w.planComparison && <p className="card">可比较的 {w.planComparison.days} 天 · 计划累计缺口 {round(w.planComparison.planned).toLocaleString("en-US")} kcal · 估计实际缺口 {round(w.planComparison.actual).toLocaleString("en-US")} kcal</p>}
      <div className="weekly-status">
        <NotebookPen size={22} />
        <div>
          <strong>每周一，回顾上周的生活</strong>
          <p>AI 复盘通过每周任务写入；你也可以随时生成基于记录的统计小结。</p>
        </div>
        <Button primary disabled={busy || !ready} onClick={generate}>
          {busy ? "生成中…" : selected ? "重新生成统计小结" : "生成统计小结"}
        </Button>
      </div>
      {selected ? (
        <ReportPaper
          selected={selected}
          reviews={reviews}
          hash={hash}
          period={`统计范围 ${week} — ${w.end}`}
          setVersion={setVersion}
        />
      ) : (
        <section className="card empty large">
          <NotebookPen size={40} />
          <h2>这一周，还没有写下总结。</h2>
          <p>
            先记录生活，再看饮食、活动和体重之间的联系。
            <br />
            每周一汇总上周的饮食、骑行和体重。
          </p>
        </section>
      )}
      {s.reviews.length > 0 && (
        <section className="card">
          <h3>往期回顾</h3>
          <div className="chips">
            {[...new Set(s.reviews.map((r) => r.week))]
              .sort()
              .reverse()
              .map((v) => (
                <Button key={v} onClick={() => setWeek(v)}>
                  {v} 当周
                </Button>
              ))}
          </div>
        </section>
      )}
    </>
  );
}
