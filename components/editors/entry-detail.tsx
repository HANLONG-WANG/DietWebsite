"use client";
import { Lock } from "lucide-react";
import type { Entry, State } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { r1 } from "@/lib/kitchen";
import { NutritionStats } from "./kitchen/shared";
import { EntryComponents } from "./kitchen/components-view";
import "./kitchen/kitchen.css";

const METHOD = { label: "标签识别", lookup: "资料查算", estimate: "照片估算" };

/** Read-only view of an entry on a day marked complete. */
export function EntryDetail({ entry, state }: { entry: Entry; state: State }) {
  return (
    <div className="modal-body food-editor k-entry-detail">
      <p className="eyebrow">
        <Lock size={11} /> {MEALS[entry.meal]} · 已记全
      </p>
      <h2>{entry.name}</h2>
      <p className="k-entry-amount">
        {r1(entry.quantity)} {entry.unit}
        {entry.origin && <span className="k-tag plain">{entry.origin}</span>}
        {entry.take && <span className="k-tag soft">储备</span>}
      </p>
      <div className="k-panel">
        <NutritionStats n={entry} />
      </div>
      <dl className="k-entry-facts">
        <div>
          <dt>计算方式</dt>
          <dd>{entry.basis || "—"}</dd>
        </div>
        <div>
          <dt>数据来源</dt>
          <dd>
            {entry.recognition ? `AI ${METHOD[entry.recognition.method]} · ` : ""}
            {entry.source || "—"}
          </dd>
        </div>
        {entry.note && (
          <div>
            <dt>备注</dt>
            <dd>{entry.note}</dd>
          </div>
        )}
        {entry.recognition?.evidence && (
          <div>
            <dt>识别依据</dt>
            <dd>{entry.recognition.evidence}</dd>
          </div>
        )}
      </dl>
      <EntryComponents entry={entry} state={state} />
      <p className="k-note">这一天已记全，内容只读。需要修改时，先在日记中点「已记全」重新编辑。</p>
    </div>
  );
}
