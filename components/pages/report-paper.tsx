"use client";
import { type Review, type DailyReview } from "@/lib/types";
export function ReportPaper({
  selected,
  reviews,
  hash,
  period,
  setVersion,
  daily = false,
}: {
  selected: DailyReview | Review;
  reviews: (DailyReview | Review)[];
  hash: string;
  period: string;
  setVersion: (id: string) => void;
  daily?: boolean;
}) {
  return (
    <article className="review-paper">
      <div className="review-meta">
        <span className="eyebrow">
          {daily ? "DAILY REFLECTION" : "WEEKLY REFLECTION"}
        </span>
        <span className="tag">
          {daily
            ? "AI 日报"
            : "kind" in selected && selected.kind === "summary"
              ? "统计小结 · 非 AI 评价"
              : "AI 周报"}
        </span>
      </div>
      <h2>{selected.title}</h2>
      <p className="quiet">
        {period} · 日本时间
        <br />
        生成于{" "}
        {new Date(selected.generatedAt).toLocaleString("zh-CN", {
          timeZone: "Asia/Tokyo",
        })}
      </p>
      {selected.sourceHash !== hash && hash && (
        <p className="report-source-note">
          {daily && !reviews.some(r => r.sourceHash === hash) ? "记录已更新，等待新日报。" : "这份报告对应较早的记录版本。"}
        </p>
      )}
      {selected.sections.map((sec, i) => (
        <section key={i}>
          <span className="review-index">0{i + 1}</span>
          <div>
            <h3>{sec.title}</h3>
            <p>{sec.text}</p>
          </div>
        </section>
      ))}
      <div className="version">
        <label>
          历史版本{" "}
          <select
            aria-label={daily ? "日报版本" : "周报版本"}
            value={selected.id}
            onChange={(e) => setVersion(e.target.value)}
          >
            {reviews.map((r, i) => (
              <option value={r.id} key={r.id}>
                第 {reviews.length - i} 版 ·{" "}
                {new Date(r.generatedAt).toLocaleString("zh-CN", {
                  timeZone: "Asia/Tokyo",
                })}
              </option>
            ))}
          </select>
        </label>
      </div>
    </article>
  );
}
