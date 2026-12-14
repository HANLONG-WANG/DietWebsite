"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { Batch, BatchRevision, Entry, State, Take } from "@/lib/types";
import type { BatchOp, SettingsOp } from "@/lib/journal-ops";
import type { RejectedTake } from "@/lib/client/journal-store";
import { MEALS } from "@/lib/data";
import { totals } from "@/lib/model";
import {
  batchNutrition,
  batchStatus,
  correctBatch,
  exceeds,
  movements,
  newId,
  parseAmount,
  r1,
  r2,
  shareFor,
  TAKE_MODES,
  type BatchStatus,
  type Movement,
} from "@/lib/kitchen";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { NutritionStats } from "@/components/editors/kitchen/shared";
import { ScaledComponents } from "@/components/editors/kitchen/components-view";
import { CookPanel } from "@/components/editors/kitchen/cook-panel";
import { remainingText } from "@/components/editors/kitchen/pantry-panel";
import type { KitchenActions } from "@/components/editors/kitchen/types";

const md = (date: string) => date.slice(5).replace("-", "/");
const amount = (batch: Batch, share: number, status?: BatchStatus) =>
  [
    batch.portions ? `${r2(share * batch.portions)} 份` : `${r1(share * 100)}%`,
    status?.gramsPerShare ? `${Math.round(share * status.gramsPerShare)} g` : "",
  ]
    .filter(Boolean)
    .join(" · ");

export function PantryManager({
  state,
  batchOp,
  change,
  rejected,
  dismissRejected,
  resolveRejected,
  open,
}: {
  state: State;
  batchOp: (op: BatchOp) => void;
  change: (op: SettingsOp) => void;
  rejected: RejectedTake[];
  dismissRejected: (id: string) => void;
  resolveRejected: (r: RejectedTake) => void;
  open: (title: string, body: (close: () => void) => React.ReactNode) => void;
}) {
  const moves = useMemo(() => movements(state), [state]);
  const list = (state.batches ?? [])
    .map((batch) => ({ batch, status: batchStatus(batch, moves.get(batch.id)) }))
    .sort((a, b) => b.batch.date.localeCompare(a.batch.date) || b.batch.createdAt.localeCompare(a.batch.createdAt));
  const active = list.filter((x) => x.status.remaining > 1e-6);
  const finished = list.filter((x) => x.status.remaining <= 1e-6);
  const detail = (batch: Batch) =>
    open(batch.name, (close) => <BatchDetail state={state} batch={batch} batchOp={batchOp} change={change} close={close} />);
  const card = ({ batch, status }: (typeof list)[number]) => (
    <button type="button" key={batch.id} className="k-batch-card" onClick={() => detail(batch)}>
      <span className="k-lib-name">{batch.name}</span>
      <small>
        {md(batch.date)} 制作 · 整锅 {Math.round(batch.kcal)} kcal
        {batch.portions ? ` · 每份 ${Math.round(batch.kcal / batch.portions)} kcal` : ""}
      </small>
      <small className="k-batch-left">{remainingText(batch, status)}</small>
      <i style={{ width: `${Math.max(0, status.remaining) * 100}%` }} />
    </button>
  );
  return (
    <>
      {rejected.length > 0 && (
        <section className="card k-lib k-rejected">
          <h3>未入账的取用 · {rejected.length}</h3>
          <p className="k-note">其他设备先记录了取用，这些取用提交时储备已不足，没有扣减也没有记入日记。</p>
          {rejected.map((r) => (
            <div className="k-rejected-row" key={r.id}>
              <span>
                <b>{r.entry.name}</b>
                <small>
                  {md(r.date)} {MEALS[r.entry.meal]} · {r.entry.quantity} {r.entry.unit} · {Math.round(r.entry.kcal)} kcal
                </small>
              </span>
              <button type="button" className="button" onClick={() => resolveRejected(r)}>
                重新处理
              </button>
              <button type="button" className="k-link" onClick={() => dismissRejected(r.id)}>
                放弃
              </button>
            </div>
          ))}
        </section>
      )}
      <section className="card k-lib">
        {!list.length && <p className="k-empty">还没有食品储备。在「添加食物 › 自己做」中做一锅，选择只入库或吃一部分即可。</p>}
        {active.length > 0 && <div className="k-batch-grid">{active.map(card)}</div>}
        {finished.length > 0 && (
          <details className="k-details k-finished">
            <summary>已吃完 · {finished.length}</summary>
            <div className="k-batch-grid">{finished.map(card)}</div>
          </details>
        )}
      </section>
    </>
  );
}

type View = "detail" | "edit" | "preview" | "calibrate" | "remove";

function BatchDetail({
  state,
  batch,
  batchOp,
  change,
  close,
}: {
  state: State;
  batch: Batch;
  batchOp: (op: BatchOp) => void;
  change: (op: SettingsOp) => void;
  close: () => void;
}) {
  const { confirm } = useDialogs();
  const [view, setView] = useState<View>("detail");
  const [draft, setDraft] = useState<Batch | null>(null);
  const moves = movements(state).get(batch.id) ?? [];
  const status = batchStatus(batch, moves);
  const put = (after: Batch, message: string) => {
    batchOp({ type: "put", before: batch, after });
    toast.success(message);
    close();
  };

  if (view === "edit") {
    const actions: KitchenActions = {
      record: () => {},
      putBatch: () => {},
      putFood: (before, after) => change({ type: "food.put", before, after }),
      done: () => {},
    };
    return (
      <CookPanel
        state={state}
        date={batch.date}
        meal="lunch"
        editBatch={batch}
        onBatchEdited={(after) => {
          setDraft(after);
          setView("preview");
        }}
        actions={actions}
      />
    );
  }
  if (view === "preview" && draft)
    return (
      <CorrectionPreview
        state={state}
        before={batch}
        after={draft}
        back={() => setView("edit")}
        confirm={(days) => {
          // Keep the record as it was, so the correction stays traceable.
          const revision = {
            at: new Date().toISOString(),
            before: { name: batch.name, components: batch.components, portions: batch.portions, weight: batch.weight, kcal: batch.kcal, protein: batch.protein, fat: batch.fat, carbs: batch.carbs },
            days,
          };
          batchOp({ type: "correct", before: batch, after: { ...draft, revisions: [...(batch.revisions ?? []), revision] } });
          toast.success("已更正制作记录和受影响的饮食记录");
          close();
        }}
      />
    );
  if (view === "calibrate") return <Calibrate batch={batch} status={status} back={() => setView("detail")} save={(b) => put(b, "已校准剩余重量")} />;
  if (view === "remove") return <RemoveForm batch={batch} status={status} back={() => setView("detail")} save={(b, kind) => put(b, kind === "share" ? "已记录分享" : "已记录丢弃")} />;

  return (
    <div className="k-lib-form">
      <p className="k-note">
        {batch.date} 制作 · {batch.portions ?? "—"} 份 · {batch.weight ? `成品 ${batch.weight} g` : "未称重"} · {batch.origin ?? "自制"}
      </p>
      <div className="k-panel">
        <div className="k-line">
          <h3>整锅营养</h3>
          <small>{remainingText(batch, status)}</small>
        </div>
        <NutritionStats n={batchNutrition(batch, 1)} />
        <ScaledComponents batch={batch} share={1} />
      </div>
      <div className="k-batch-actions">
        <button type="button" className="button" onClick={() => setView("edit")}>
          编辑制作记录
        </button>
        <button type="button" className="button" disabled={status.remaining <= 1e-6} onClick={() => setView("calibrate")}>
          校准剩余重量
        </button>
        <button type="button" className="button" disabled={status.remaining <= 1e-6} onClick={() => setView("remove")}>
          分享或丢弃
        </button>
        {!moves.length && (
          <button
            type="button"
            className="button danger-text"
            onClick={async () => {
              if (await confirm({ title: `删除「${batch.name}」？`, body: "这份储备还没有任何取用，删除后不可恢复。", confirmLabel: "删除", danger: true })) {
                batchOp({ type: "delete", before: batch });
                close();
              }
            }}
          >
            删除
          </button>
        )}
      </div>
      <p className="k-note">「编辑制作记录」用于更正当初填错的食材、用量、成品重量或份数，会同步更正已经吃掉的部分。只是冷藏后变轻，请用「校准剩余重量」。</p>
      <h3 className="k-form-h">制作与消耗</h3>
      <History state={state} batch={batch} moves={moves} />
    </div>
  );
}

function ownerLabel(state: State, m: Movement) {
  if (m.kind === "discard") return "丢弃";
  if (m.kind === "share") return "分享给别人";
  for (const day of Object.values(state.days)) {
    const e = day.entries.find((x) => x.id === m.owner || x.components?.some((c) => c.id === m.owner));
    if (e) return `${md(day.date)} ${MEALS[e.meal]}${e.id === m.owner ? "" : ` · 做成「${e.name}」`}${day.complete ? " 🔒" : ""}`;
  }
  const b = state.batches?.find((x) => x.components.some((c) => c.id === m.owner));
  return b ? `${md(b.date)} 做成「${b.name}」` : "其他";
}

/** What a correction changed, in words: amounts, added or removed lines, portions and weight. */
function describeChange(before: BatchRevision["before"], after: BatchRevision["before"]) {
  const parts: string[] = [];
  const key = (c: Batch["components"][number]) => c.foodId ?? c.name;
  for (const c of after.components) {
    const old = before.components.find((x) => key(x) === key(c));
    const q = (x: typeof c) => `${r2(x.quantity)} ${x.unit}`;
    const used = (x: typeof c) => `${Math.round((x.used ?? 1) * 100)}%`;
    if (!old) parts.push(`新增${c.name} ${q(c)}`);
    else {
      if (q(old) !== q(c)) parts.push(`${c.name} ${q(old)} → ${q(c)}`);
      if (used(old) !== used(c)) parts.push(`${c.name}计入 ${used(old)} → ${used(c)}`);
      if (JSON.stringify(old.base) !== JSON.stringify(c.base)) parts.push(`${c.name}的营养数据`);
    }
  }
  for (const c of before.components) if (!after.components.some((x) => key(x) === key(c))) parts.push(`去掉${c.name}`);
  if (before.portions !== after.portions) parts.push(`份数 ${before.portions ?? "—"} → ${after.portions ?? "—"}`);
  if (before.weight !== after.weight) parts.push(`成品 ${before.weight ?? "未称"} → ${after.weight ?? "未称"} g`);
  if (before.name !== after.name) parts.push(`名称「${before.name}」→「${after.name}」`);
  return parts.join("；");
}

function History({ state, batch, moves }: { state: State; batch: Batch; moves: Movement[] }) {
  type Row = { at: string; label: string; value: string; detail?: string };
  const rows: Row[] = [
    { at: batch.createdAt, label: `${md(batch.date)} 制作`, value: amount(batch, 1, batchStatus(batch, [], { at: batch.createdAt })) },
    ...moves.map((m) => ({
      at: m.take.at,
      label: ownerLabel(state, m),
      value: `${TAKE_MODES[m.take.mode]} · ${amount(batch, m.take.share, batchStatus(batch, moves, { at: m.take.at }))}`,
    })),
    ...batch.events.flatMap((e) =>
      e.kind === "calibrate" ? [{ at: e.at, label: `${md(e.at.slice(0, 10))} 校准剩余重量`, value: `${e.weight} g` }] : [],
    ),
    ...(batch.revisions ?? []).map((r, i, all) => {
      const next = all[i + 1]?.before ?? batch;
      return {
        at: r.at,
        label: `${md(r.at.slice(0, 10))} 更正制作记录${r.days.length ? ` · 影响 ${r.days.length} 天` : ""}`,
        value: `整锅 ${Math.round(r.before.kcal)} → ${Math.round(next.kcal)} kcal`,
        detail: describeChange(r.before, next),
      };
    }),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <div className="k-history-list">
      {rows.map((r, i) => (
        <div className="k-line" key={i}>
          <span>
            {r.label}
            {r.detail && <small>{r.detail}</small>}
          </span>
          <span>{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Shows every record a correction changes before anything is written. */
function CorrectionPreview({
  state,
  before,
  after,
  back,
  confirm,
}: {
  state: State;
  before: Batch;
  after: Batch;
  back: () => void;
  confirm: (days: { date: string; before: number; after: number }[]) => void;
}) {
  const result = correctBatch(state, after);
  const corrected = result.batches.find((b) => b.id === after.id) ?? after;
  const dates = Object.keys(result.days).sort();
  const locked = dates.filter((d) => state.days[d]?.complete);
  const nextState = { ...state, days: { ...state.days, ...result.days }, batches: (state.batches ?? []).map((b) => result.batches.find((x) => x.id === b.id) ?? b) };
  const oldLeft = batchStatus(before, movements(state).get(before.id));
  const newLeft = batchStatus(corrected, movements(nextState).get(before.id));
  const diff = (a: number, b: number) => {
    const d = Math.round(b - a);
    return d === 0 ? "—" : (d > 0 ? "+" : "") + d;
  };
  const kcal = (entries: Entry[]) => totals(entries).kcal;
  const unchanged = !describeChange(before, after) && before.origin === after.origin;
  return (
    <div className="k-lib-form">
      <p className="k-note">确认前不会写入任何记录。已吃掉的部分保留当时的取用方式：按克仍是那些克，按份仍是那些份，比例仍按当时的基准。</p>
      <table className="k-preview">
        <thead>
          <tr>
            <th>影响范围</th>
            <th>原热量</th>
            <th>更正后</th>
            <th>变化</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>整锅「{before.name}」</td>
            <td>{Math.round(before.kcal)}</td>
            <td>{Math.round(corrected.kcal)}</td>
            <td>{diff(before.kcal, corrected.kcal)}</td>
          </tr>
          {dates.map((d) => (
            <tr key={d}>
              <td>
                {md(d)} 全天{state.days[d]?.complete ? " 🔒" : ""}
              </td>
              <td>{Math.round(kcal(state.days[d].entries))}</td>
              <td>{Math.round(kcal(result.days[d].entries))}</td>
              <td>{diff(kcal(state.days[d].entries), kcal(result.days[d].entries))}</td>
            </tr>
          ))}
          {result.batches
            .filter((b) => b.id !== before.id)
            .map((b) => {
              const old = state.batches!.find((x) => x.id === b.id)!;
              return (
                <tr key={b.id}>
                  <td>下游储备「{b.name}」</td>
                  <td>{Math.round(old.kcal)}</td>
                  <td>{Math.round(b.kcal)}</td>
                  <td>{diff(old.kcal, b.kcal)}</td>
                </tr>
              );
            })}
          <tr>
            <td>剩余储备</td>
            <td>{Math.round(before.kcal * oldLeft.remaining)}</td>
            <td>{Math.round(corrected.kcal * newLeft.remaining)}</td>
            <td>{diff(before.kcal * oldLeft.remaining, corrected.kcal * newLeft.remaining)}</td>
          </tr>
        </tbody>
      </table>
      <p className="k-note">
        本次更正将影响 {dates.length} 天的饮食记录{locked.length ? `，其中 ${locked.length} 天已记全（更正后仍保持已记全）` : ""}。
        {dates.length ? "相关日报和周报会显示为需要重新分析。" : ""}
      </p>
      {unchanged && <p className="k-alert">制作记录没有改动，不需要更正。</p>}
      {result.problems.length > 0 && (
        <p className="k-alert">
          {result.problems.join("；")}。请调整更正内容，或先处理这些取用。
        </p>
      )}
      <div className="k-batch-actions">
        <button type="button" className="button" onClick={back}>
          返回修改
        </button>
        <button
          type="button"
          className="primary"
          disabled={unchanged || result.problems.length > 0}
          onClick={() =>
            confirm(dates.map((d) => ({ date: d, before: r1(kcal(state.days[d].entries)), after: r1(kcal(result.days[d].entries)) })))
          }
        >
          确认更正全部记录
        </button>
      </div>
    </div>
  );
}

/** Water loss only: the remaining nutrition stays, its weight changes. */
function Calibrate({ batch, status, back, save }: { batch: Batch; status: BatchStatus; back: () => void; save: (b: Batch) => void }) {
  const [text, setText] = useState("");
  const grams = Number(text);
  return (
    <div className="k-lib-form">
      <p className="k-note">
        当前记录{status.remainingWeight !== null ? `剩余 ${Math.round(status.remainingWeight)} g` : "没有称重"}，对应 {Math.round(batch.kcal * status.remaining)} kcal。称一下现在的实际重量：剩余营养不变，以后按克取用时按新重量换算，已经吃掉的部分不受影响。
      </p>
      <div className="k-basis">
        <span>现在重</span>
        <input aria-label="剩余重量" inputMode="decimal" className="k-num" value={text} onChange={(e) => setText(e.target.value)} />
        <span>g</span>
      </div>
      {grams > 0 && <p className="k-note">校准后每 100 g 约 {Math.round((batch.kcal * status.remaining * 100) / grams)} kcal。</p>}
      <div className="k-batch-actions">
        <button type="button" className="button" onClick={back}>
          返回
        </button>
        <button
          type="button"
          className="primary"
          disabled={!(grams > 0)}
          onClick={() => save({ ...batch, events: [...batch.events, { id: newId(), at: new Date().toISOString(), kind: "calibrate", weight: grams }] })}
        >
          校准
        </button>
      </div>
    </div>
  );
}

/** Food that left the pantry without being eaten by me: it never counts as intake. */
function RemoveForm({
  batch,
  status,
  back,
  save,
}: {
  batch: Batch;
  status: BatchStatus;
  back: () => void;
  save: (b: Batch, kind: "discard" | "share") => void;
}) {
  const [kind, setKind] = useState<"discard" | "share">("share");
  const [mode, setMode] = useState<Take["mode"]>(batch.portions ? "portion" : "all");
  const [text, setText] = useState("1");
  const [note, setNote] = useState("");
  const usable = (m: Take["mode"]) => (m === "portion" ? !!batch.portions : m === "gram" ? status.gramsPerShare !== null : true);
  const value = mode === "all" ? 0 : parseAmount(text, mode === "whole" || mode === "remain");
  const share = value === null ? null : shareFor(batch, status, mode, value);
  const over = share !== null && exceeds(share, status);
  return (
    <div className="k-lib-form">
      <div className="k-chips">
        <button type="button" className={kind === "share" ? "on" : ""} onClick={() => setKind("share")}>
          分享给别人
        </button>
        <button type="button" className={kind === "discard" ? "on" : ""} onClick={() => setKind("discard")}>
          丢弃
        </button>
      </div>
      <p className="k-note">不计入你的摄入，只从储备中扣除。</p>
      <div className="k-chips">
        {(Object.keys(TAKE_MODES) as Take["mode"][]).filter(usable).map((m) => (
          <button type="button" key={m} className={mode === m ? "on" : ""} onClick={() => { setMode(m); setText({ portion: "1", gram: "100", whole: "25%", remain: "50%", all: "" }[m]); }}>
            {m === "all" ? "全部" : TAKE_MODES[m]}
          </button>
        ))}
      </div>
      {mode !== "all" && (
        <div className="k-basis">
          <input aria-label="数量" className="k-num" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
          <span>{{ portion: "份", gram: "g", whole: "% 或分数（整锅）", remain: "% 或分数（剩余）", all: "" }[mode]}</span>
        </div>
      )}
      <input aria-label="备注" placeholder="备注（选填），例如：分给室友" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      {share !== null && share > 0 && (
        <p className={over ? "k-alert" : "k-note"}>
          {over ? `超过剩余量（${remainingText(batch, status)}）` : `${amount(batch, share, status)} · ${Math.round(batch.kcal * share)} kcal，之后${remainingText(batch, { ...status, remaining: status.remaining - share, remainingWeight: status.gramsPerShare && status.gramsPerShare * (status.remaining - share) })}`}
        </p>
      )}
      <div className="k-batch-actions">
        <button type="button" className="button" onClick={back}>
          返回
        </button>
        <button
          type="button"
          className="primary"
          disabled={share === null || !(share > 0) || over}
          onClick={() => {
            const at = new Date().toISOString();
            save(
              {
                ...batch,
                events: [
                  ...batch.events,
                  {
                    id: newId(),
                    at,
                    kind,
                    take: { batch: batch.id, mode, value: value ?? 0, share: share!, at },
                    ...(note.trim() ? { note: note.trim() } : {}),
                  },
                ],
              },
              kind,
            );
          }}
        >
          记录{kind === "share" ? "分享" : "丢弃"}
        </button>
      </div>
    </div>
  );
}
