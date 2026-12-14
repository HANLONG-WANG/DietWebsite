"use client";
import { useState } from "react";
import { HeartPulse, Moon, Zap, Utensils, History, Smile, Wind, Check } from "lucide-react";
import { feelingTags, readFeelings, scales, type Feelings } from "@/lib/feelings";
import { dayLabel } from "./display";
import type { JournalProps } from "./journal-props";

const icons = { 精力: Zap, 饥饿感: Utensils, 身体恢复: History, 心情: Smile, 压力: Wind };
const dimensions = Object.keys(scales) as (keyof typeof scales)[];

export function NoteCard({ d, date, updateDay }: Pick<JournalProps, "d" | "date" | "updateDay">) {
  const [draft, setDraft] = useState(d.note);
  const [focused, setFocused] = useState(false);
  const state = readFeelings(d.feeling);
  const tags = state.其他感受 ?? [];
  const label = dayLabel(date);
  function change(patch: Feelings) {
    updateDay(day => {
      const feeling = { ...readFeelings(day.feeling), ...patch };
      for (const key of Object.keys(feeling) as (keyof Feelings)[]) {
        if (feeling[key] === undefined) delete feeling[key];
      }
      return { ...day, feeling: Object.keys(feeling).length ? feeling : "" };
    });
  }
  const summary = [
    { name: "昨晚睡眠", Icon: Moon, value: d.sleep === null ? null : d.sleep + " 小时" },
    ...dimensions.map(name => ({ name, Icon: icons[name], value: state[name] })),
  ].filter(item => item.value);
  return (
    <section className="card note-card">
      <div className="section-heading">
        <div><HeartPulse size={19} /><h3>{label}的身心状态</h3></div>
      </div>
      {d.complete ? (
        <>
          {summary.length > 0 && <dl className="state-summary">
            {summary.map(({ name, Icon, value }) => (
              <div key={name}><dt><Icon size={16} />{name}</dt><dd>{value}</dd></div>
            ))}
          </dl>}
          {(state.原记录 || tags.length > 0) && <div className="state-tags">
            {state.原记录 && <span>原记录 · {state.原记录}</span>}
            {tags.map(tag => <span key={tag}>{tag}</span>)}
          </div>}
          {d.note && <blockquote>{d.note}</blockquote>}
          {!summary.length && !tags.length && !state.原记录 && !d.note && <p>当天没有记录身心状态</p>}
        </>
      ) : (
        <>
          <div className="state-sleep">
            <label htmlFor="sleep-hours"><Moon size={18} />昨晚睡眠</label>
            <div><input id="sleep-hours" aria-label="昨晚睡眠小时" type="number" min="0" max="24" step="0.5"
              value={d.sleep ?? ""} placeholder="—" onChange={e => {
                const sleep = e.target.value === "" ? null : Number(e.target.value);
                updateDay(day => ({ ...day, sleep }));
              }} />小时</div>
          </div>
          {state.原记录 && <div className="state-title">原记录 · {state.原记录}
            <button className="text-button" onClick={() => change({ 原记录: undefined })}>移除</button>
          </div>}
          <div className="state-title"><strong>{label}感觉如何？</strong><small>每项可跳过，再点一次取消</small></div>
          {dimensions.map(name => {
            const Icon = icons[name];
            return <div className="state-row" key={name} role="group" aria-label={name}>
              <div><Icon size={17} />{name}</div>
              <div className="state-options">
                {scales[name].map(value => (
                  <button key={value} aria-pressed={state[name] === value}
                    onClick={() => change({ [name]: state[name] === value ? undefined : value })}>
                    {value}
                  </button>
                ))}
              </div>
            </div>;
          })}
          <div className="state-title divided"><strong>还有哪些感受？</strong><small>可多选</small></div>
          <div className="state-tags" role="group" aria-label="其他感受">
            {feelingTags.map(tag => {
              const selected = tags.includes(tag);
              return <button key={tag} aria-pressed={selected} onClick={() => {
                const next = feelingTags.filter(t => t === tag ? !selected : tags.includes(t));
                change({ 其他感受: next.length ? next : undefined });
              }}>{selected && <Check size={14} />}{tag}</button>;
            })}
          </div>
          <div className="state-title divided"><label htmlFor="day-note"><strong>随手记</strong></label><small>选填</small></div>
          <textarea id="day-note" placeholder={label + "有什么想记下来的？"} maxLength={3000}
            value={focused ? draft : d.note}
            onFocus={() => { setDraft(d.note); setFocused(true); }}
            onBlur={() => setFocused(false)}
            onChange={e => {
              const note = e.target.value;
              setDraft(note);
              updateDay(day => ({ ...day, note }), { ...d, note: focused ? draft : d.note });
            }}
          />
        </>
      )}
    </section>
  );
}
