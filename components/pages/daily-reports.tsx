"use client";
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { type State } from "@/lib/types";
import { dailyHash } from "@/lib/daily-report";
import { Button } from "@/components/ui-kit/primitives";
import { ReportPaper } from "@/components/pages/report-paper";
export function DailyReports({
  state,
  date,
  dateNav,
  onSelect,
  pending,
  loading,
  error,
  retry,
}: {
  state: State;
  date: string;
  dateNav: ReactNode;
  onSelect: (day: string) => void;
  pending: number;
  loading: boolean;
  error: boolean;
  retry: () => void;
}) {
  const [version, setVersion] = useState(""),
    [hash, setHash] = useState("");
  const all = state.dailyReviews ?? [];
  const reviews = all.filter((r) => r.day === date).reverse();
  const selected = reviews.find((r) => r.id === version) ?? reviews[0];
  useEffect(() => {
    let active = true;
    dailyHash(state, date).then((h) => {
      if (active) setHash(h);
    });
    return () => {
      active = false;
    };
  }, [state, date]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">DAILY REFLECTION</p>
          <h1>每日饮食与骑行</h1>
        </div>
        {dateNav}
      </div>
      {(!selected || error || loading || pending > 0) && <div className="weekly-status">
        <BookOpen size={22} />
        <div>
          <strong>
            {error
              ? "读取识别状态失败"
              : loading
                ? "正在读取记录…"
                : pending
                  ? `${pending} 项资料待识别`
                  : reviews.some((r) => r.sourceHash === hash)
                    ? "当天日报已生成"
                    : selected
                      ? "记录已更新，等待新日报"
                      : "等待当天日报"}
          </strong>
          {!selected && <p>每日任务完成识别后，报告会出现在这里。</p>}
        </div>
        {error && <Button onClick={retry}>重试</Button>}
      </div>}
      {selected && (
        <ReportPaper
          daily
          selected={selected}
          reviews={reviews}
          hash={hash}
          period={date}
          setVersion={setVersion}
        />
      )}
      {all.length > 0 && (
        <section className="card">
          <h3>往期日报</h3>
          <div className="chips">
            {[...new Set(all.map((r) => r.day))]
              .sort()
              .reverse()
              .map((day) => (
                <Button key={day} onClick={() => onSelect(day)}>
                  {day}
                </Button>
              ))}
          </div>
        </section>
      )}
    </>
  );
}
