"use client";
import { useState } from "react";
import { ArrowUp } from "lucide-react";
import type { JournalProps } from "./journal-props";

const maintenanceSource = "https://www.nhc.gov.cn/ewebeditor/uploadfile/2017/10/20171017152901174.pdf#page=7";
const macros = [
  { key: "protein", name: "蛋白质", factor: 4, cut: [20, 30], maintain: [10, 15] },
  { key: "fat", name: "脂肪", factor: 9, cut: [20, 25], maintain: [20, 30] },
  { key: "carbs", name: "碳水", factor: 4, cut: [45, 55], maintain: [50, 65] },
] as const;

type MacroKey = typeof macros[number]["key"];

export function MacroBalance({ d, sum, deficit }: Pick<JournalProps, "d" | "sum"> & { deficit: number | null }) {
  const [selected, setSelected] = useState<MacroKey | null>("protein");
  const energy = macros.map(m => sum[m.key] * m.factor);
  const total = energy.reduce((a, b) => a + b, 0);
  const shares = energy.map(kcal => total ? 100 * kcal / total : 0);
  const percentages = shares.map(Math.floor);
  // Assign leftover percentage points to the largest fractional remainders.
  if (total) {
    const byRemainder = shares.map((n, i) => ({ i, fraction: n - percentages[i] }))
      .sort((a, b) => b.fraction - a.fraction);
    const left = 100 - percentages.reduce((a, b) => a + b, 0);
    for (const { i } of byRemainder.slice(0, left)) percentages[i]++;
  }
  const phase = deficit === null ? null : deficit < 200 ? "maintain" : "cut";
  const rows = macros.map((m, i) => {
    const range = phase && m[phase];
    const percent = percentages[i];
    const status = total && range && !sum.unknown
      ? percent > range[1] ? "略高" : percent < range[0] ? "偏低" : "合理"
      : null;
    const grams = d.entries.length && d.entries.every(e => e[m.key] === null)
      ? null : sum[m.key].toFixed(1);
    return { ...m, grams, range, percent, share: shares[i], kcal: Math.round(energy[i]), status };
  });
  const active = total > 0 ? rows.find(m => m.key === selected && m.grams !== null) : null;
  const toggle = (key: MacroKey) => setSelected(key === selected ? null : key);
  return (
    <div className="ledger-macros">
      <div className="ledger-heading">
        <h3>三大营养素供能比</h3>
        {active ? <button onClick={() => setSelected(null)}>收起</button> :
          <span>{total ? "点色块看换算与参考" : d.entries.length ? "" : "记录第一餐后展示供能比"}</span>}
      </div>
      <div className="ledger-bar">
        {rows.filter(m => m.share > 0).map(m => (
          <button key={m.key} className={m.key} aria-label={m.name + " " + m.percent + "%"}
            aria-pressed={active?.key === m.key} onClick={() => toggle(m.key)}
            style={{ flexGrow: m.share, opacity: active && active.key !== m.key ? 0.4 : 1 }} />
        ))}
      </div>
      <div className="ledger-legend">
        {rows.map(m => (
          <button key={m.key} className={m.key} disabled={!total || m.grams === null}
            aria-pressed={active?.key === m.key} onClick={() => toggle(m.key)}>
            <span className="ledger-macro-name"><i />{m.name}
              {m.status === "略高" && <ArrowUp size={12} role="img" aria-label="供能比略高" />}
              <b>{m.grams === null ? "—" : m.percent + "%"}</b>
            </span>
            <strong>{m.grams ?? "—"}{m.grams !== null && <small>g</small>}</strong>
          </button>
        ))}
      </div>
      {active && <div className={"ledger-detail " + active.key}>
        <span><i />{active.grams}g × {active.factor} = <b>{active.kcal}</b> kcal</span>
        {active.range && <span className="ledger-reference">
          {phase === "maintain" ? <a href={maintenanceSource} target="_blank" rel="noreferrer" title="查看成人膳食参考来源">保持参考</a> : "减脂参考"}
          <b>{active.range.join("–")}%</b>
          {active.status && <em data-status={active.status}>{active.status}</em>}
        </span>}
      </div>}
    </div>
  );
}
