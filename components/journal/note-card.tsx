"use client";
import { dayLabel } from "./display";
import { useState } from "react";
import { NotebookPen } from "lucide-react";
import { type JournalProps } from "@/components/journal/journal-props";
export function NoteCard({
  d,
  date,
  updateDay,
}: Pick<JournalProps, "d" | "date" | "updateDay">) {
  const [draft, setDraft] = useState(d.note),
    [focused, setFocused] = useState(false);
  return (
    <section className="card note-card">
      <div className="section-heading">
        <div>
          <NotebookPen size={19} />
          <h3>也照顾一下{dayLabel(date)}的感受</h3>
        </div>
      </div>
      <textarea
        key={date}
        readOnly={d.complete}
        placeholder={`饿不饿、累不累，或是${dayLabel(date)}值得记住的小事…`}
        maxLength={3000}
        value={focused && !d.complete ? draft : d.note}
        onFocus={() => {
          setDraft(d.note);
          setFocused(true);
        }}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const note = e.target.value;
          setDraft(note);
          updateDay((x) => ({ ...x, note }), {
            ...d,
            note: focused ? draft : d.note,
          });
        }}
      />
      <div className="feeling-row">
        <label>
          昨晚睡眠{" "}
          <input
            readOnly={d.complete}
            aria-label="昨晚睡眠小时"
            type="number"
            min="0"
            max="24"
            step="0.5"
            value={d.sleep ?? ""}
            placeholder="—"
            onChange={(e) =>
              updateDay((x) => ({
                ...x,
                sleep: e.target.value ? Number(e.target.value) : null,
              }))
            }
          />{" "}
          小时
        </label>
        <select
          disabled={d.complete}
          aria-label="身体感受"
          value={d.feeling}
          onChange={(e) =>
            updateDay((x) => ({ ...x, feeling: e.target.value }))
          }
        >
          <option value="">身体感受</option>
          {[
            "状态不错",
            "有点饿",
            "很饿",
            "有些疲劳",
            "恢复良好",
            "身体不适",
          ].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
    </section>
  );
}
