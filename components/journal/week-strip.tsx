"use client";
import { recordStatus } from "./month-calendar";
import { type State } from "@/lib/types";
import { today, addDays, monday } from "@/lib/model";
export function HistoryStrip({
  state,
  date,
  onSelect,
}: {
  state: State;
  date: string;
  onSelect: (d: string) => void;
}) {
  const start = monday(date);
  return (
    <section className="history-strip">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((dt) => (
        <button
          disabled={dt > today()}
          data-record={
            state.days[dt]?.complete
              ? "complete"
              : state.days[dt]
                ? "partial"
                : "empty"
          }
          aria-label={dt + "，" + recordStatus(state.days[dt])}
          aria-pressed={date === dt}
          className={date === dt ? "selected" : ""}
          key={dt}
          onClick={() => onSelect(dt)}
        >
          <span>
            {
              ["一", "二", "三", "四", "五", "六", "日"][
                (new Date(dt + "T12:00Z").getUTCDay() + 6) % 7
              ]
            }
          </span>
          <strong>{Number(dt.slice(-2))}</strong>
          <small className={state.days[dt]?.complete ? "green" : ""}>
            {recordStatus(state.days[dt])}
          </small>
        </button>
      ))}
    </section>
  );
}
