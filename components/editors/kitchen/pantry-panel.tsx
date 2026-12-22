"use client";
import { useMemo, useState } from "react";
import type { Batch, Entry, Meal, State, Take } from "@/lib/types";
import { MEALS } from "@/lib/data";
import {
  batchNutrition,
  batchStatus,
  entryFromTake,
  exceeds,
  movements,
  newId,
  parseAmount,
  r1,
  r2,
  shareFor,
  TAKE_MODES,
  type BatchStatus,
} from "@/lib/kitchen";
import { NutritionStats } from "./shared";
import { ScaledComponents } from "./components-view";
import type { KitchenActions } from "./types";

export const TAKE_DEFAULTS: Record<Take["mode"], string> = { portion: "1", gram: "100", whole: "1/4", remain: "1/2", all: "" };

export function remainingText(batch: Batch, status: BatchStatus) {
  if (status.remaining <= 1e-6) return "已吃完";
  const parts = [];
  if (batch.portions) parts.push(`剩 ${r2(status.remaining * batch.portions)} / ${batch.portions} 份`);
  else parts.push(`剩 ${Math.round(status.remaining * 100)}%`);
  if (status.remainingWeight !== null) parts.push(`${Math.round(status.remainingWeight)} 克`);
  return parts.join(" · ");
}

export function PantryPanel({
  state,
  meal,
  entry,
  initial,
  actions,
}: {
  state: State;
  meal: Meal;
  entry?: Entry;
  initial?: Take;
  actions: KitchenActions;
}) {
  const start = entry?.take ?? initial;
  const moves = useMemo(() => movements(state), [state]);
  const exclude = entry?.id;
  const list = (state.batches ?? [])
    .map((batch) => ({ batch, status: batchStatus(batch, moves.get(batch.id), { exclude }) }))
    .filter((x) => x.status.remaining > 1e-6 || x.batch.id === entry?.take?.batch)
    .sort((a, b) => b.batch.date.localeCompare(a.batch.date) || b.batch.createdAt.localeCompare(a.batch.createdAt));
  const [pick, setPick] = useState(start?.batch ?? list[0]?.batch.id ?? "");
  const current = list.find((x) => x.batch.id === pick) ?? list[0];
  const [mode, setMode] = useState<Take["mode"]>(start?.mode ?? "portion");
  const [text, setText] = useState(start ? String(Math.round(start.value * 1e4) / 1e4) : "1");
  const [history, setHistory] = useState(false);

  if (!current)
    return (
      <p className="k-empty">
        还没有食品储备。在「自己做」中做一锅，选择「只入库」或吃一部分，剩余的就会出现在这里。
      </p>
    );
  const { batch, status } = current;
  const usable = (m: Take["mode"]) =>
    m === "portion" ? !!batch.portions : m === "gram" ? status.gramsPerShare !== null : true;
  const activeMode = usable(mode) ? mode : batch.portions ? "portion" : "whole";
  const value = activeMode === "all" ? 0 : parseAmount(text, activeMode === "whole" || activeMode === "remain");
  const share = value === null ? null : shareFor(batch, status, activeMode, value);
  const over = share !== null && exceeds(share, status);
  const take = (s: number, m = activeMode, v = value ?? 0): Take => ({
    batch: batch.id,
    mode: m,
    value: v,
    share: s,
    at: entry?.take?.at ?? new Date().toISOString(),
  });

  function record(t: Take, statusFor = status, extraMessage = "") {
    actions.record(entryFromTake(batch, t, statusFor, meal));
    actions.done(
      entry ? undefined : `已从「${batch.name}」取用，记入${MEALS[meal]}${extraMessage}`,
    );
  }
  function selectBatch(id: string) {
    setPick(id);
    const next = list.find((x) => x.batch.id === id)!;
    const m = next.batch.portions ? "portion" : next.status.gramsPerShare ? "gram" : "whole";
    setMode(m);
    setText(TAKE_DEFAULTS[m]);
  }

  return (
    <div className="k-pantry">
      <div className="k-line">
        <h3>选择储备</h3>
      </div>
      <div className="k-batch-list">
        {list.map(({ batch: b, status: s }) => (
          <button type="button" key={b.id} className={b.id === batch.id ? "on" : ""} onClick={() => selectBatch(b.id)}>
            <span>
              <b>{b.name}</b>
              <small>
                {actions.trial?.pots[b.id] ? `${actions.trial.pots[b.id]}试算，还没入账` : `${b.date.slice(5).replace("-", "/")} 制作`} · {remainingText(b, s)}
              </small>
            </span>
            <i style={{ width: `${Math.max(0, s.remaining) * 100}%` }} />
          </button>
        ))}
      </div>
      <h3 className="k-section">本次从「{batch.name}」取用</h3>
      <div className="k-chips">
        {(Object.keys(TAKE_MODES) as Take["mode"][]).filter(usable).map((m) => (
          <button
            type="button"
            key={m}
            className={activeMode === m ? "on" : ""}
            onClick={() => {
              setMode(m);
              setText(TAKE_DEFAULTS[m]);
            }}
          >
            {TAKE_MODES[m]}
          </button>
        ))}
      </div>
      {activeMode !== "all" && (
        <div className="k-pair">
          <label htmlFor="take-amount">
            {{ portion: "份数", gram: "重量", whole: "占最初整锅", remain: "占当前剩余" }[activeMode]}
          </label>
          <span className="k-qty">
            <input id="take-amount" className="k-num wide" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
            {{ portion: "份", gram: "克", whole: "分数或小数", remain: "分数或小数" }[activeMode]}
          </span>
        </div>
      )}
      {share === null || !(share > 0) ? (
        <p className="k-alert">请填写有效数量</p>
      ) : over ? (
        <Shortage
          batch={batch}
          status={status}
          share={share}
          grams={activeMode === "gram" ? value : null}
          list={list.filter((x) => x.batch.id !== batch.id && x.status.remaining > 1e-6)}
          onCalibrate={actions.trial ? undefined : (grams) => {
            // Water loss only: the remaining nutrition stays, the weight is corrected, then all of it is eaten.
            const at = new Date().toISOString();
            const calibrated: Batch = { ...batch, events: [...batch.events, { id: newId(), at, kind: "calibrate", weight: grams }] };
            actions.putBatch(batch, calibrated);
            const t: Take = { batch: batch.id, mode: "all", value: 0, share: status.remaining, at: new Date(Date.parse(at) + 1).toISOString() };
            actions.record(entryFromTake(calibrated, t, { ...status, gramsPerShare: grams / status.remaining, remainingWeight: grams }, meal));
            actions.done(`已校准「${batch.name}」余量为 ${grams} 克并全部记入${MEALS[meal]}`);
          }}
          onAll={() => record(take(status.remaining, "all", 0), status, "（本批已吃完）")}
          onSplit={() => {
            const rest = share - status.remaining;
            actions.record(entryFromTake(batch, take(status.remaining, "all", 0), status, meal));
            const n = batchNutrition(batch, rest);
            const unitText = activeMode === "gram" ? `${r1(rest * status.gramsPerShare!)} 克` : batch.portions ? `${r2(rest * batch.portions)} 份` : `${r1(rest * 100)}%`;
            actions.record({
              ...n,
              name: `${batch.name}（超出储备部分）`,
              quantity: activeMode === "gram" ? r1(rest * status.gramsPerShare!) : batch.portions ? r2(rest * batch.portions) : r1(rest * 100),
              unit: activeMode === "gram" ? "克" : batch.portions ? "份" : "%",
              basis: `按「${batch.name}」单位营养估算 ${unitText}`,
              source: "自己估算",
              ...(batch.origin ? { origin: batch.origin } : {}),
            });
            actions.done(`已扣完「${batch.name}」，超出部分单独记录`);
          }}
          onOther={(other) => {
            const rest = share - status.remaining;
            actions.record(entryFromTake(batch, take(status.remaining, "all", 0), status, meal));
            const want = activeMode === "gram" && status.gramsPerShare ? rest * status.gramsPerShare : null;
            const s2 = want !== null && other.status.gramsPerShare ? want / other.status.gramsPerShare : Math.min(other.status.remaining, rest);
            const t: Take = {
              batch: other.batch.id,
              mode: want !== null && other.status.gramsPerShare ? "gram" : "whole",
              value: want !== null && other.status.gramsPerShare ? r1(want) : s2,
              share: Math.min(s2, other.status.remaining),
              at: new Date().toISOString(),
            };
            actions.record(entryFromTake(other.batch, t, other.status, meal));
            actions.done(`已从两份储备补足，记入${MEALS[meal]}`);
          }}
          onHistory={() => setHistory(!history)}
        />
      ) : (
        <>
          <div className="k-panel">
            <h3>
              本次{" "}
              {batch.portions ? `${r2(share * batch.portions)} 份` : `${r1(share * 100)}%`}
              {status.gramsPerShare ? ` · ${Math.round(share * status.gramsPerShare)} 克` : ""}
            </h3>
            <NutritionStats n={batchNutrition(batch, share)} />
            <ScaledComponents batch={batch} share={share} />
          </div>
          <div className="k-foot">
            <strong>取用后{remainingText(batch, { ...status, remaining: status.remaining - share, remainingWeight: status.gramsPerShare === null ? null : (status.remaining - share) * status.gramsPerShare })}</strong>
            <button type="button" className="primary" onClick={() => record(take(share))}>
              {entry ? "保存修改" : actions.trial ? "加入试算" : `记录${MEALS[meal]}`}
            </button>
          </div>
        </>
      )}
      {history && <BatchHistory batch={batch} status={status} state={state} />}
    </div>
  );
}

function Shortage({
  batch,
  status,
  share,
  grams,
  list,
  onCalibrate,
  onAll,
  onSplit,
  onOther,
  onHistory,
}: {
  batch: Batch;
  status: BatchStatus;
  share: number;
  grams: number | null;
  list: { batch: Batch; status: BatchStatus }[];
  /** Absent while trying a food out: weighing the pot is a real change to the pantry. */
  onCalibrate?: (grams: number) => void;
  onAll: () => void;
  onSplit: () => void;
  onOther: (other: { batch: Batch; status: BatchStatus }) => void;
  onHistory: () => void;
}) {
  const [other, setOther] = useState(false);
  const left =
    grams !== null && status.remainingWeight !== null
      ? `当前剩余 ${Math.round(status.remainingWeight)} 克，本次填写 ${grams} 克，相差 ${Math.round(grams - status.remainingWeight)} 克。`
      : batch.portions
        ? `当前剩余 ${r2(status.remaining * batch.portions)} 份，本次 ${r2(share * batch.portions)} 份。`
        : `当前剩余 ${r1(status.remaining * 100)}%，本次 ${r1(share * 100)}%。`;
  return (
    <div className="k-shortage">
      <h3>食用量超过剩余储备</h3>
      <p>{left}</p>
      {onCalibrate && grams !== null && (
        <button type="button" onClick={() => onCalibrate(grams)}>
          <b>校准剩余重量并全部吃完</b>
          <small>只因水分变化时使用：剩余重量改为 {grams} 克，剩余营养不变。</small>
        </button>
      )}
      <button type="button" onClick={() => document.getElementById("take-amount")?.focus()}>
        <b>修改本次食用量</b>
        <small>返回修改上面的数量。</small>
      </button>
      <button type="button" onClick={onAll}>
        <b>只记录剩下的全部</b>
        <small>本次只吃了储备里剩下的部分。</small>
      </button>
      {list.length > 0 && (
        <button type="button" onClick={() => setOther(!other)}>
          <b>从其他储备补充</b>
          <small>先吃完这一批，不足部分从另一批扣减。</small>
        </button>
      )}
      {other &&
        list.map((x) => (
          <button type="button" key={x.batch.id} className="k-sub" onClick={() => onOther(x)}>
            {x.batch.name} · {x.batch.date.slice(5)} · {remainingText(x.batch, x.status)}
          </button>
        ))}
      <button type="button" onClick={onSplit}>
        <b>超出部分单独记录</b>
        <small>扣完这一批，超出部分按同样的单位营养另记一项。</small>
      </button>
      <button type="button" onClick={onHistory}>
        <b>检查历史记录</b>
        <small>查看这一批的制作和消耗，找出之前的错误。</small>
      </button>
    </div>
  );
}

function BatchHistory({ batch, status, state }: { batch: Batch; status: BatchStatus; state: State }) {
  const label = (owner: string) => {
    for (const day of Object.values(state.days)) {
      const e = day.entries.find((x) => x.id === owner || x.components?.some((c) => c.id === owner));
      if (e) return `${day.date.slice(5)} ${MEALS[e.meal]} · ${e.name}`;
    }
    const b = state.batches?.find((x) => x.components.some((c) => c.id === owner));
    if (b) return `做成「${b.name}」`;
    return "分享或丢弃";
  };
  return (
    <div className="k-history">
      <h3>「{batch.name}」的记录</h3>
      <p>
        {batch.date} 制作 · {batch.portions ?? "—"} 份 · {batch.weight ? batch.weight + " g" : "未称重"} · 整锅 {Math.round(batch.kcal)} kcal
      </p>
      {status.used.map((m) => (
        <div className="k-line" key={m.owner}>
          <span>{label(m.owner)}</span>
          <span>
            {batch.portions ? `${r2(m.take.share * batch.portions)} 份` : `${r1(m.take.share * 100)}%`}
          </span>
        </div>
      ))}
      {batch.events
        .filter((e) => e.kind === "calibrate")
        .map((e) => (
          <div className="k-line" key={e.id}>
            <span>{e.at.slice(5, 10)} 校准剩余重量</span>
            <span>{e.kind === "calibrate" && e.weight} 克</span>
          </div>
        ))}
      <p className="k-note">发现当初录错时，可以在「食品库 › 储备」中编辑这一批的制作记录。</p>
    </div>
  );
}
