"use client";
import { useState } from "react";
import { Plus, Scale, Trash2 } from "lucide-react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Area,
} from "recharts";
import { type State } from "@/lib/types";
import {
  today,
  addDays,
  round,
  currentWeight,
  trend,
  forecast,
  forecastErrors,
} from "@/lib/model";
import { Button, Metric } from "@/components/ui-kit/primitives";
export function Progress({
  state: s,
  onWeight,
  onDelete,
  onEdit,
}: {
  state: State;
  onWeight: () => void;
  onDelete: (id: string) => void;
  onEdit: (date: string) => void;
}) {
  const [range, setRange] = useState(90),
    f = forecast(s),
    checks = forecastErrors(s),
    points = trend(s),
    current = currentWeight(s),
    asOf = today(),
    start = addDays(asOf, -range),
    end = addDays(asOf, range);
  const byDate = new Map<string, Record<string, unknown>>();
  for (const p of points.filter((w) => w.date >= start))
    byDate.set(p.date, { date: p.date, actual: p.kg, trend: p.trend });
  for (const [key, curve] of [
    ["plan", f.plan],
    ["prediction", f.actual],
    ["low", f.low],
    ["high", f.high],
  ] as const)
  {
    if (!curve) continue;
    const goalDate = curve.reached == null ? null : addDays(asOf, curve.reached);
    const rows = curve.rows.filter(p => p.date >= start && p.date <= end && (!goalDate || p.date < goalDate));
    if (goalDate && goalDate <= end)
      rows.push({ date: goalDate, kg: curve.reached === 0 ? f.start : s.profile.target });
    for (const p of rows)
      byDate.set(p.date, { ...byDate.get(p.date), date: p.date, [key]: Math.round(p.kg * 10) / 10 });
  }
  const fastGoal = f.low?.reached == null ? null : addDays(asOf, f.low.reached);
  const weights = [s.profile.target];
  for (const row of byDate.values())
    for (const key of ["actual", "trend", "prediction", "plan", "low", "high"])
      if (typeof row[key] === "number") weights.push(row[key]);
  const step = Math.max(5, Math.ceil((Math.max(...weights) - Math.min(...weights)) / 25) * 5);
  const minKg = Math.floor(Math.min(...weights) / step) * step;
  const maxKg = Math.max(minKg + step, Math.ceil(Math.max(...weights) / step) * step);
  const ticks = Array.from({ length: 1 + (maxKg - minKg) / step }, (_, i) => minKg + i * step);
  const chart = Array.from(byDate.values())
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((p) => ({
      ...p,
      time: Date.parse(String(p.date) + "T12:00:00Z"),
      band:
        p.high !== undefined && (p.low !== undefined || (fastGoal && String(p.date) >= fastGoal))
          ? [p.low ?? s.profile.target, p.high]
          : undefined,
    }));
  const reached = f.actual?.reached,
    lo = f.low?.reached,
    hi = f.high?.reached;
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">A LITTLE CLOSER</p>
          <h1>看见慢慢发生的改变。</h1>
          <p>单次体重会起伏，连续的记录更有意义。</p>
        </div>
        <Button primary onClick={onWeight}>
          <Plus size={17} />
          记录体重
        </Button>
      </div>
      <div className="metrics-grid">
        <Metric
          label={points.length ? "当前趋势体重" : "设置的起始体重"}
          value={current.toFixed(1)}
          unit="kg"
          detail={
            points.length
              ? `${points.length} 次实测 · 按间隔平滑`
              : "尚无实测，不代表今天的体重"
          }
        />
        <Metric
          label="相较起点"
          value={(s.profile.initialWeight - current).toFixed(1)}
          unit="kg"
          detail={`起点 ${s.profile.initialWeight} kg`}
        />
        <Metric
          label="距离目标"
          value={Math.max(0, current - s.profile.target).toFixed(1)}
          unit="kg"
          detail={`目标低于 ${s.profile.target} kg`}
        />
        <Metric
          label="近 28 天可用于预测"
          value={f.recent}
          unit="天"
          detail={
            !f.actual ? "需 7 个有效日及近期称重" : "已可估计近期习惯情景"
          }
        />
      </div>
      <section className="card chart-card">
        <div className="section-heading">
          <div>
            <h2>体重趋势与未来情景</h2>
            <span className="tag">
              {f.recent >= 21 && f.points >= 6 ? "数据逐渐充足" : "初步估计"}
            </span>
          </div>
          <div className="tabs compact">
            {[30, 90, 180, 365].map((n) => (
              <button
                key={n}
                className={range === n ? "selected" : ""}
                onClick={() => setRange(n)}
              >
                {n} 天
              </button>
            ))}
          </div>
        </div>
        <div className="chart-legend">
          <span>
            <i style={{ background: "#315b46" }} />
            实测与趋势
          </span>
          <span>
            <i style={{ background: "#d59e4c" }} />
            按最近习惯
          </span>
          <span>
            <i style={{ background: "#9ba8a0" }} />
            按计划缺口
          </span>
        </div>
        <p className="chart-goal">目标体重 {s.profile.target} kg</p>
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chart}
              margin={{ top: 20, right: 20, left: -15, bottom: 10 }}
            >
              <CartesianGrid
                strokeDasharray="3 6"
                vertical={false}
                stroke="#e7eae3"
              />
              <XAxis
                dataKey="time"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tickFormatter={(v) => new Date(v).toISOString().slice(5, 10)}
                tick={{ fontSize: 12 }}
                minTickGap={35}
              />
              <YAxis
                domain={[minKg, maxKg]}
                ticks={ticks}
                tick={{ fontSize: 12 }}
                unit=""
              />
              <Tooltip
                labelFormatter={(v) =>
                  new Date(Number(v)).toISOString().slice(0, 10)
                }
                formatter={(v, name) => [
                  Array.isArray(v)
                    ? v.join(" – ")
                    : `${Number(v).toFixed(1)} kg`,
                  (
                    {
                      actual: "实测",
                      trend: "平滑趋势",
                      plan: "按计划缺口",
                      prediction: "最近习惯",
                      band: "情景范围",
                    } as Record<string, string>
                  )[String(name)] ?? String(name),
                ]}
              />
              <ReferenceLine
                y={s.profile.target}
                stroke="#bcc5a9"
                strokeDasharray="4 4"
              />
              <Area
                dataKey="band"
                stroke="none"
                fill="#f0d8ab"
                fillOpacity={0.35}
                connectNulls
              />
              <Line
                dataKey="plan"
                stroke="#a3afa5"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                connectNulls
              />
              <Line
                dataKey="prediction"
                stroke="#c69542"
                strokeWidth={2.5}
                dot={false}
                connectNulls
              />
              <Line
                dataKey="trend"
                stroke="#315b46"
                strokeWidth={2.5}
                dot={false}
                connectNulls
              />
              <Scatter dataKey="actual" fill="#315b46" shape={(point: { cx?: number; cy?: number }) =>
                point.cx == null || point.cy == null ? <g /> :
                  <circle cx={point.cx} cy={point.cy} r={2.5} fill="#315b46" />} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="quiet">
          阴影为消耗 ±{round(f.uncertainty * 100)}%
          的情景范围，不是统计置信区间。未来点是预测，缺测日期不会被补成实测。
        </p>
      </section>
      <div className="two-columns">
        <section className="card">
          <p className="eyebrow">YOUR NEXT CHAPTER</p>
          <h2>什么时候接近目标？</h2>
          <p className="forecast-date">
            {!f.actual
              ? "需 7 个有效饮食日及近期称重"
              : reached === 0
                ? "趋势体重已低于目标"
                : reached == null
                  ? "未来一年内暂无达标估计"
                  : lo != null && hi != null
                    ? `${addDays(today(), lo)} 至 ${addDays(today(), hi)}`
                    : "中间情景约 " +
                      addDays(today(), reached) +
                      "，部分情景超过一年"}
          </p>
          <p className="quiet">
            {f.actual && reached != null && reached > 0
              ? `中间情景约 ${addDays(today(), reached)}，会随新记录更新。`
              : "记录不足或长期缺口不明确时，不强行给出日期。"}
          </p>
          <p>
            按计划缺口推算：
            {f.plan?.reached != null
              ? addDays(today(), f.plan.reached) + " 左右"
              : "当前计划尚无连续至目标的估计"}
            。计划线按每天目标累计。
          </p>
        </section>
        <section className="card">
          <p className="eyebrow">BEHIND THE NUMBERS</p>
          <h2>预测依据</h2>
          <p>
            基础代谢与活动消耗随预测体重逐日更新，近期习惯用有效记录的实际摄入和活动估算。计划线按当日目标缺口折算体重变化。
          </p>
          <p className="quiet">
            校准：{f.correction.reason}。当前修正 {round(f.correction.value)}{" "}
            kcal／日。
          </p>
          <details>
            <summary>查看计算方法与限制</summary>
            <p>
              这是简化情景模型：每日能量差暂按 7,700 kcal/kg
              换算，同时逐日更新静息与活动消耗。没有实现完整 NIDDK
              生理模型；不模拟水分、糖原和身体组成的复杂变化，因此日期仅用于比较情景。
            </p>
            <p>
              历史体重按测量间隔平滑；预测起点和校准速度用近 28
              天实际称重拟合。习惯预测至少需要两次相隔一周的称重，最近一次在过去七天内。校准跳过首次称重起的 7 天，再用原始称重拟合。需要最近
              28 天内至少 6 次称重、21 个完整日、21 天称重跨度及区间 80%
              完整率。骑行待识别的日期暂不参加校准；识别完成后按手动值或日程预设计算。偏差只取 35%，限制在 ±200 kcal／日。历史日不随新称重重算。
            </p>
            <a
              href="https://www.niddk.nih.gov/research-funding/at-niddk/labs-branches/laboratory-biological-modeling/integrative-physiology-section/research/body-weight-planner"
              target="_blank"
              rel="noreferrer"
            >
              NIDDK：动态体重模型研究 ↗
            </a>
          </details>
        </section>
      </div>
      <section className="card">
        <h2>过去的预测偏差</h2>
        <p className="quiet">
          用当时已记录的饮食和称重推演，与随后称重趋势比较。近 90
          天每周最多取一个终点。
        </p>
        {checks.map((check) => (
          <p key={check.horizon}>
            {check.horizon} 天预测 ·{" "}
            {check.count > 0
              ? `${check.count} 次可比较，平均绝对误差 ${check.mae!.toFixed(1)} kg，平均${check.bias! < 0 ? "低估" : "高估"} ${Math.abs(check.bias!).toFixed(1)} kg`
              : "尚无可比较记录"}
          </p>
        ))}
      </section>
      <section className="card">
        <div className="section-heading">
          <h2>每一次真实的称量</h2>
          <span className="quiet">每周几次就好</span>
        </div>
        {!s.weights.length ? (
          <div className="empty">
            <Scale size={28} />
            <h3>从下一次称重开始</h3>
            <p>这里不会自动生成测量数据。</p>
            <Button onClick={onWeight}>记录第一笔体重</Button>
          </div>
        ) : (
          <div className="weight-table">
            {[...s.weights]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((w) => (
                <div key={w.id}>
                  <button
                    className="text-button"
                    disabled={s.days[w.date]?.complete}
                    onClick={() => onEdit(w.date)}
                  >
                    {w.date}
                  </button>
                  <strong>
                    {w.kg.toFixed(1)} <small>kg</small>
                  </strong>
                  <span>{w.note || "—"}</span>
                  <button
                    className="icon-button"
                    aria-label={`删除 ${w.date} 体重`}
                    disabled={s.days[w.date]?.complete}
                    onClick={() => onDelete(w.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
          </div>
        )}
      </section>
    </>
  );
}
