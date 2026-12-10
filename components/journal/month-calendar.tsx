"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Scale } from "lucide-react";
import type { State, Day } from "@/lib/types";
import { addDays, monday, today, expenditure, totals, usableDay } from "@/lib/model";
export function recordStatus(day?: Day) {
  return day?.complete ? "已记全" : day ? "部分记录" : "未记录";
}
function deficit(day: Day) {
  return Math.round(expenditure(day) - totals(day.entries).kcal);
}
function shift(month: string, n: number) {
  const d = new Date(month + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
export function MonthCalendar({
  state,
  date,
  pendingDays,
  onSelect,
}: {
  state: State;
  date: string;
  pendingDays: string[];
  onSelect: (date: string) => void;
}) {
  const [month, setMonth] = useState(date.slice(0, 7));
  const start = month + "-01",
    last = addDays(shift(month, 1) + "-01", -1);
  const complete = Object.values(state.days).filter(
    (d) => d.date.startsWith(month) && d.complete,
  );
  const pending = new Set(pendingDays),
    weights = new Set(state.weights.map((w) => w.date));
  const cells = [];
  for (let d = monday(start); d <= last; d = addDays(d, 1)) {
    if (d < start) {
      cells.push(<span key={d} />);
      continue;
    }
    const day = state.days[d],
      status = recordStatus(day);
    const number =
      day && (day.complete || day.entries.length) ? deficit(day) : null;
    const approximate = !pending.has(d) && number !== null && !day?.complete;
    const value = pending.has(d)
      ? "待识别"
      : number !== null
        ? number.toLocaleString("en-US")
        : day
          ? "—"
          : "";
    cells.push(
      <button
        key={d}
        disabled={d > today()}
        aria-pressed={date === d}
        aria-label={`${d}，${status}${weights.has(d) ? "，有称重" : ""}，${approximate ? "约 " : ""}${value}`}
        onClick={() => onSelect(d)}
      >
        <span className="month-day-heading">
          {Number(d.slice(-2))}
          {day && <i className={day.complete ? "solid" : ""} aria-hidden="true" />}
          {weights.has(d) && <Scale size={12} aria-hidden="true" />}
        </span>
        <small data-approximate={approximate || undefined}
          className={
            number !== null && number < 0
              ? "surplus"
              : day?.complete
                ? ""
                : "quiet"
          }
        >
          {value}
        </small>
      </button>,
    );
  }
  return (
    <section className="card month-calendar">
      {date !== today() && <button className="text-button" onClick={() => onSelect(today())}>回到今天</button>}
      <header>
        <button aria-label="上个月" onClick={() => setMonth(shift(month, -1))}>
          <ChevronLeft />
        </button>
        <strong>
          {month.slice(0, 4)}年{Number(month.slice(5))}月
        </strong>
        <button
          aria-label="下个月"
          disabled={month >= today().slice(0, 7)}
          onClick={() => setMonth(shift(month, 1))}
        >
          <ChevronRight />
        </button>
      </header>
      <div className="month-grid">
        {["一", "二", "三", "四", "五", "六", "日"].map((n) => (
          <span key={n}>{n}</span>
        ))}
        {cells}
      </div>
      <p>
        已记全 {complete.length} 天 · 已记全日累计缺口{" "}
        {complete
          .filter((d) => !pending.has(d.date) && usableDay(state,d))
          .reduce((n, d) => n + deficit(d), 0).toLocaleString("en-US")}{" "}
        kcal · 称重{" "}
        {state.weights.filter((w) => w.date.startsWith(month)).length} 次
      </p>
      <small>
        ● 已记全　○ 部分记录　<span className="month-weight-key"><Scale size={12} aria-hidden="true" /> 有称重记录</span>。数字为缺口（kcal），负数为盈余，虚线下划线表示暂估。累计缺口仅含有食品入账且食品识别已完成的记全日。
      </small>
    </section>
  );
}
