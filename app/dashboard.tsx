"use client";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  Leaf,
  Camera,
  LayoutDashboard,
  CalendarDays,
  ChartNoAxesCombined,
  NotebookPen,
  Settings,
  Plus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  Utensils,
  Sun,
  Sunset,
  Moon,
  Coffee,
  Bike,
  TrainFront,
  Briefcase,
  Armchair,
  Scale,
  ArrowDown,
  X,
  Trash2,
  Copy,
  Download,
  Upload,
  Search,
  ShieldCheck,
  LogOut,
  RefreshCw,
  BookOpen,
  SlidersHorizontal,
} from "lucide-react";
import { MealPhotos, PhotoEditor, RideEditor, useDayPhotos } from "./photo-journal";
import { Dialog } from "radix-ui";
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
import type {
  State,
  Envelope,
  Day,
  Food,
  Entry,
  Meal,
  Mode,
  Review,
  DailyReview,
} from "../lib/types";
import {
  MODES,
  MEALS,
  defaultState,
  template,
  scaleFood,
} from "../lib/data";
import {
  today,
  addDays,
  monday,
  totals,
  expenditure,
  round,
  makeDay,
  cyclingEnergy,
  currentWeight,
  trend,
  forecast,
  weekStats,
  sourceHash,
} from "../lib/model";
import { changedLockedDay, lockedDayMessage } from "../lib/day-lock";
import { dailyHash } from "../lib/daily-report";
import { envelopeSchema } from "../lib/validation";
const icons = {
  cycle: Bike,
  double: Bike,
  transit: TrainFront,
  yamato: Briefcase,
  rest: Armchair,
};
const mealIcons = {
  breakfast: Sun,
  lunch: Sunset,
  dinner: Moon,
  snack: Coffee,
};
const nav = [
  { id: "today", label: "今天", en: "Daily journal", icon: LayoutDashboard },
  { id: "history", label: "记录", en: "Your history", icon: CalendarDays },
  {
    id: "progress",
    label: "进度",
    en: "A little closer",
    icon: ChartNoAxesCombined,
  },
  { id: "daily", label: "日报", en: "Daily reflection", icon: BookOpen },
  { id: "reviews", label: "周报", en: "Weekly reflection", icon: NotebookPen },
];
const fmt = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Tokyo",
  });
function Button({
  children,
  onClick,
  primary = false,
  disabled = false,
  ...rest
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  [key: string]: unknown;
}) {
  return (
    <button
      className={primary ? "primary" : "button"}
      onClick={onClick}
      disabled={disabled}
      {...rest}
    >
      {children}
    </button>
  );
}
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal" aria-describedby={undefined}>
          <div className="modal-head">
            <Dialog.Title className="sr-only">
              {title || "记录与设置"}
            </Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="关闭">
              <X size={20} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Metric({
  label,
  value,
  unit,
  detail,
}: {
  label: string;
  value: ReactNode;
  unit: string;
  detail?: string;
}) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>
        {value}
        <small>{unit}</small>
      </strong>
      {detail && <p>{detail}</p>}
    </div>
  );
}
function download(value: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
export default function Dashboard({ userId }: { userId: string }) {
  const [data, setData] = useState<Envelope | null>(null),
    [page, setPage] = useState("today"),
    [date, setDate] = useState(today()),
    [status, setStatus] = useState("loading"),
    [message, setMessage] = useState(""),
    [sendingRecognition, setSendingRecognition] = useState(false),
    [modal, setModal] = useState<ReactNode>(null),
    [queue, setQueue] = useState(false),
    [changingCompletion, setChangingCompletion] = useState(false),
    [deletingRide, setDeletingRide] = useState(false),
    [deletingPhoto, setDeletingPhoto] = useState(false);
  const latest = useRef<Envelope | null>(null),
    saving = useRef(false),
    dirty = useRef(false),
    key = `daily-balance-draft:${userId}`;
  function replace(e: Envelope) {
    latest.current = e;
    setData(e);
  }
  async function loadData() {
    setStatus("loading");
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const body = (await res.json()) as Envelope & { error?: string };
      if (!res.ok) throw Error(body.error ?? "无法载入记录");
      const raw = localStorage.getItem(key);
      if (raw) {
        const draft = envelopeSchema.safeParse(JSON.parse(raw));
        if (draft.success) {
          replace(draft.data);
          dirty.current = true;
          setStatus("error");
          setMessage(
            draft.data.revision === body.revision
              ? "已恢复未提交草稿，请重试保存。"
              : "另一设备有更新。请先导出草稿，再载入最新记录。",
          );
          return;
        }
      }
      replace(body);
      setStatus("saved");
    } catch (e) {
      setStatus("error");
      setMessage(String(e instanceof Error ? e.message : e));
    }
  }
  useEffect(() => {
    loadData();
  }, []);
  function keepDraft(envelope: Envelope) {
    try { localStorage.setItem(key, JSON.stringify(envelope)); }
    catch (error) {
      if (!(error instanceof DOMException) || error.name !== "QuotaExceededError") throw error;
      localStorage.removeItem(key);
      setMessage("草稿超出浏览器本地容量，正在直接保存到网站。");
    }
  }
  function change(fn: (s: State) => State) {
    if (!latest.current) return;
    const next = {
      ...latest.current,
      state: fn(structuredClone(latest.current.state)),
    };
    const locked = changedLockedDay(latest.current.state, next.state);
    if (locked) {
      setMessage(lockedDayMessage(locked));
      return;
    }
    replace(next);
    dirty.current = true;
    keepDraft(next);
    setStatus("pending");
    setQueue((q) => !q);
  }
  async function persist() {
    if (saving.current || !dirty.current || !latest.current) return;
    saving.current = true;
    const sent = latest.current;
    setStatus("saving");
    try {
      const res = await fetch("/api/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sent),
      });
      const result = (await res.json()) as Envelope & { error?: string };
      if (!res.ok) throw Error(result.error ?? "无法保存记录");
      const changed = latest.current !== sent;
      replace({ state: latest.current!.state, revision: result.revision });
      dirty.current = changed;
      if (changed) {
        keepDraft(latest.current!);
        setQueue((q) => !q);
      } else {
        localStorage.removeItem(key);
        setStatus("saved");
        setMessage("");
      }
    } catch (e) {
      setStatus("error");
      setMessage(e instanceof Error ? e.message : "保存失败");
    } finally {
      saving.current = false;
    }
  }
  useEffect(() => {
    const id = setTimeout(() => {
      if (dirty.current) persist();
    }, 500);
    return () => clearTimeout(id);
  }, [queue]);
  useEffect(() => {
    const listener = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", listener);
    return () => window.removeEventListener("beforeunload", listener);
  }, []);
  const journalDate = data && ["today", "history", "daily", "reviews"].includes(page) ? date : null;
  const photos = useDayPhotos(journalDate, async () => {
    if (dirty.current || saving.current) return;
    const before = latest.current;
    const response = await fetch("/api/state", { cache: "no-store" });
    if (!response.ok) throw Error("无法刷新记录");
    const updated: Envelope = await response.json();
    if (before === latest.current && !dirty.current && updated.revision > (before?.revision ?? 0)) replace(updated);
  });
  async function deletePhoto(id: string, entryId?: string) {
    const params = new URLSearchParams({ id });
    if (entryId) params.set("entryId", entryId);
    setDeletingPhoto(true);
    setMessage("");
    try {
      const response = await fetch(`/api/food-photos?${params}`, { method: "DELETE" });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw Error(result.error || "删除食品失败");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "删除食品失败");
    } finally {
      photos.reload();
      setDeletingPhoto(false);
    }
  }
  async function setDayComplete(complete: boolean) {
    if (saving.current) return;
    setChangingCompletion(true);
    try {
      if (dirty.current) await persist();
      if (dirty.current) return;
      const response = await fetch("/api/state", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: date, complete }),
      });
      const result = await response.json() as Envelope & { error?: string };
      if (!response.ok) throw Error(result.error || "更新记全状态失败");
      if (!dirty.current && result.revision >= (latest.current?.revision ?? 0)) replace(result);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "更新记全状态失败");
    } finally {
      setChangingCompletion(false);
      photos.reload();
    }
  }
  async function deleteRide(id: string) {
    if (!confirm("删除这次骑行及其截图和识别结果？")) return;
    setDeletingRide(true);
    try {
      const response = await fetch("/api/rides?" + new URLSearchParams({ day: date, id }), { method: "DELETE" });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw Error(result.error || "删除骑行失败");
      }
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "删除骑行失败");
    } finally {
      setDeletingRide(false);
      photos.reload();
    }
  }
  const close = () => setModal(null);
  if (!data)
    return (
      <main className="loading">
        <Leaf size={36} />
        <h2>{status === "error" ? "暂时无法载入" : "正在打开你的手记…"}</h2>
        <p>{message}</p>
        {status === "error" && <Button onClick={loadData}>重新载入</Button>}
      </main>
    );
  const s = data.state,
    d = s.days[date] ?? makeDay(s, date),
    sum = totals(d.entries),
    burn = expenditure(d),
    plan = template(d.mode, d.branch),
    planTotal = totals(plan).kcal;
  function updateDay(fn: (d: Day) => Day) {
    change((st) => {
      const old = st.days[date] ?? makeDay(st, date);
      st.days[date] = { ...fn(old), updatedAt: new Date().toISOString() };
      return st;
    });
  }
  function deleteEntry(entry: Entry) {
    const job = photos.jobs.find(j => entry.id.startsWith(`photo-${j.id}-`));
    const lastPhotoEntry = job && d.entries.filter(e => e.id.startsWith(`photo-${job.id}-`)).length === 1;
    const target = lastPhotoEntry ? `「${entry.name}」及其原照片` : `「${entry.name}」`;
    if (!confirm(`删除${target}？`)) return;
    if (job) {
      void deletePhoto(job.id, entry.id);
      return;
    }
    updateDay(day => ({ ...day, entries: day.entries.filter(e => e.id !== entry.id) }));
  }
  function addEntries(entries: Entry[]) {
    updateDay((day) => ({
      ...day,
      entries: [
        ...day.entries,
        ...entries.map((e) => ({ ...e, id: crypto.randomUUID() })),
      ],
    }));
  }
  function foodModal(meal: Meal, entry?: Entry) {
    if (d.complete && entry) {
      setModal(<div className="modal-body">
        <p className="quiet">{MEALS[meal]} · 已记全</p>
        <h2>{entry.name}</h2>
        <p>{entry.quantity} {entry.unit} · {round(entry.kcal)} kcal</p>
        <p>{[["蛋白质", entry.protein], ["脂肪", entry.fat], ["碳水", entry.carbs]]
          .map(([label, value]) => `${label} ${value == null ? "未知" : `${value} g`}`).join(" · ")}</p>
        <p>{entry.basis}</p>
        <p className="quiet">{entry.source}</p>
        {entry.note && <p>{entry.note}</p>}
      </div>);
      return;
    }
    setModal(
      <FoodEditor
        foods={s.foods}
        meal={meal}
        entry={entry}
        onClose={close}
        onSave={(food, favorite) => {
          change((st) => {
            const day = st.days[date] ?? makeDay(st, date);
            const e = {
              ...food,
              meal,
              id: entry?.id ?? crypto.randomUUID(),
              ...(entry?.note ? { note: entry.note } : {}),
              ...(entry?.templateKey ? { templateKey: entry.templateKey } : {}),
            };
            day.entries = entry
              ? day.entries.map((x) => (x.id === entry.id ? e : x))
              : [...day.entries, e];
            day.updatedAt = new Date().toISOString();
            st.days[date] = day;
            if (favorite) {
              const f = { ...food, id: crypto.randomUUID() };
              st.foods.push(f);
            }
            return st;
          });
          close();
        }}
      />,
    );
  }
  function weightModal(weightDate = date) {
    setModal(
      <WeightEditor
        state={s}
        date={weightDate}
        onClose={close}
        onSave={(weight) => {
          change((st) => {
            st.weights = st.weights.filter((w) => w.date !== weight.date && w.id !== weight.id);
            st.weights.push(weight);
            return st;
          });
          close();
        }}
      />,
    );
  }
  function navigate(id: string) {
    setPage(id);
    if (id === "today") setDate(today());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const dateNav = (
    <div className="date-nav">
      <button aria-label="前一天" onClick={() => setDate(addDays(date, -1))}>
        <ChevronLeft size={18} />
      </button>
      <label>
        <CalendarDays size={16} />
        <span>{fmt(date)}</span>
        <input
          aria-label="选择记录日期"
          type="date"
          value={date}
          max={today()}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
      </label>
      <button
        aria-label="后一天"
        disabled={date >= today()}
        onClick={() => setDate(addDays(date, 1))}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
  return (
    <div className="app-shell" inert={changingCompletion || undefined}>
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="朝夕食记首页">
          <span>
            <Leaf size={24} />
          </span>
          <div>
            朝夕食记<small>FOOD JOURNAL</small>
          </div>
        </a>
        <div className="nav-caption">我的减脂手记</div>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              className={page === n.id ? "active" : ""}
              onClick={() => navigate(n.id)}
            >
              <n.icon size={20} />
              <span>
                {n.label}
                <small>{n.en}</small>
              </span>
              {page === n.id && <i />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="goal-card">
            <span className="eyebrow">ONE DAY AT A TIME</span>
            <p>
              慢慢来，
              <br />
              每一步都算数。
            </p>
            <div>
              <span>我的目标</span>
              <strong>
                &lt; {s.profile.target} <small>kg</small>
              </strong>
            </div>
          </div>
          <button
            className={
              page === "settings" ? "settings-link active" : "settings-link"
            }
            onClick={() => navigate("settings")}
          >
            <Settings size={19} />
            设置与食物库
          </button>
          <div className="private">
            <ShieldCheck size={15} />
            仅自己可见
            <a
              href="/signout-with-chatgpt?return_to=/"
              target="_top"
              aria-label="退出登录"
            >
              <LogOut size={15} />
            </a>
          </div>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">
            我的空间 <span>/</span>{" "}
            {nav.find((n) => n.id === page)?.label ?? "设置"}
          </div>
          <div
            className={`save-status ${status === "error" ? "bad" : ""}`}
            aria-live="polite"
          >
            {status === "saved" ? (
              <CheckCheck size={15} />
            ) : (
              <RefreshCw size={14} />
            )}
            {
              {
                saved: "已保存",
                pending: "等待保存",
                saving: "保存中…",
                error: "尚未保存",
                loading: "载入中",
              }[status]
            }
            <span>日本时间</span>
          </div>
        </header>
        {status === "error" && (
          <div className="error-banner" role="alert">
            <p>{message}</p>
            <div>
              <Button onClick={persist}>重试保存</Button>
              <Button
                onClick={() =>
                  download(latest.current, `朝夕食记-未提交草稿-${today()}.json`)
                }
              >
                导出草稿
              </Button>
              <Button
                onClick={() => {
                  if (
                    confirm(
                      "请确认已导出需要保留的草稿。载入服务端记录将丢弃此设备的未提交修改。",
                    )
                  ) {
                    localStorage.removeItem(key);
                    dirty.current = false;
                    loadData();
                  }
                }}
              >
                载入最新记录
              </Button>
            </div>
          </div>
        )}
        <div className="page-content">
          {(page === "today" || page === "history") && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">
                    {page === "history"
                      ? "YOUR DAILY ARCHIVE"
                      : "A LITTLE BETTER, EVERY DAY"}
                  </p>
                  <h1>
                    {page === "history"
                      ? "把每一天，留在这里。"
                      : date === today()
                        ? "好好吃饭，慢慢变轻。"
                        : "回看这一天。"}
                  </h1>
                  <p>记录真实的生活，让变化有迹可循。</p>
                </div>
                {dateNav}
              </div>
              {page === "history" && (
                <HistoryStrip state={s} date={date} onSelect={setDate} />
              )}
              <section className="energy-card">
                <div className="section-heading">
                  <h2>今日能量账本</h2>
                  <span className="tag">
                    {d.complete
                      ? "记录完成"
                      : d.entries.length
                        ? "部分记录"
                        : "未记录"}
                  </span>
                </div>
                <div
                  className="energy-ring"
                  style={
                    {
                      "--progress": `${Math.min(100, planTotal ? (sum.kcal / planTotal) * 100 : (sum.kcal / burn) * 100)}%`,
                    } as React.CSSProperties
                  }
                >
                  <div>
                    <span>已记录摄入</span>
                    <strong>{round(sum.kcal).toLocaleString()}</strong>
                    <small>kcal</small>
                  </div>
                </div>
                <div className="energy-legend">
                  <i />
                  实际摄入<span>／</span>
                  {planTotal
                    ? `食谱参考 ${round(planTotal)} kcal`
                    : "暂无参考食谱"}
                </div>
                <div className="nutrients">
                  {[
                    ["蛋白质", sum.protein, "protein"],
                    ["脂肪", sum.fat, "fat"],
                    ["碳水", sum.carbs, "carbs"],
                  ].map(([label, value, key]) => (
                    <div key={String(key)}>
                      <span>{label}</span>
                      <strong>
                        {!d.entries.length
                          ? "—"
                          : d.entries.every(
                                (e) =>
                                  e[key as "protein" | "fat" | "carbs"] ===
                                  null,
                              )
                            ? "未知"
                            : `${(value as number).toFixed(1)}`}
                        <small>
                          {d.entries.length &&
                          d.entries.every(
                            (e) =>
                              e[key as "protein" | "fat" | "carbs"] ===
                              null,
                          )
                            ? ""
                            : " g"}
                        </small>
                      </strong>
                      <i className={String(key)} />
                    </div>
                  ))}
                </div>
                {sum.unknown && (
                  <p className="quiet">
                    含未知营养值，以上为已知部分合计。
                  </p>
                )}
                <div className="energy-lines">
                  <div>
                    <span>估计总消耗</span>
                    <strong>
                      {round(burn).toLocaleString()} <small>kcal</small>
                    </strong>
                  </div>
                  <div>
                    <span>{d.complete ? "当天估计缺口" : "暂计差额"}</span>
                    <strong className="green">
                      {d.entries.length || d.complete
                        ? round(burn - sum.kcal).toLocaleString()
                        : "—"}{" "}
                      <small>kcal</small>
                    </strong>
                  </div>
                </div>
                <p className="energy-note">
                  {d.complete
                    ? "消耗为估计值；缺口越大并不代表越好。"
                    : "还没记完的一天，不用急着判断缺口。"}
                </p>
                <button
                  className={
                    d.complete ? "complete-button done" : "complete-button"
                  }
                  disabled={changingCompletion || deletingPhoto || status === "saving" || status === "error"}
                  onClick={() => {
                    if (
                      !d.complete && !d.entries.length && !photos.jobs.some(job => job.status === "pending") &&
                      !confirm(
                        "当天还没有已入账的食物，仍标记为记全吗？",
                      )
                    )
                      return;
                    void setDayComplete(!d.complete);
                  }}
                >
                  <CheckCheck size={17} />
                  {d.complete ? "已记全 · 点击重新编辑" : "今天记全了"}
                </button>
                {d.complete && <p className="quiet">当天记录已锁定。仍可记录骑行，AI 识别和报告会继续更新。</p>}
              </section>
              <div className="daily-grid">
                <div className="food-column">
                  <div className="section-heading meals-heading">
                    <div>
                      <span className="step">02</span>
                      <h2>今天吃了什么</h2>
                      <span className="tag">{d.entries.length} 项记录</span>
                    </div>
                    <button className="text-button" disabled={sendingRecognition} onClick={async () => {
                      setSendingRecognition(true);
                      try {
                        const response = await fetch("/api/recognition-request", { method: "POST" });
                        const result = await response.json() as { message: string; error?: string };
                        if (!response.ok) throw Error(result.error || "识别请求发送失败");
                        setMessage(result.message);
                      } catch (e) { setMessage(e instanceof Error ? e.message : "识别请求发送失败"); }
                      finally { setSendingRecognition(false); }
                    }}>{sendingRecognition ? "发送中…" : "立刻识别"}</button>
                    <button
                      className="text-button"
                      disabled={d.complete}
                      onClick={() => {
                        const prev = s.days[addDays(date, -1)];
                        if (!prev?.entries.length) {
                          setMessage("昨天还没有饮食记录。");
                          return;
                        }
                        if (
                          confirm("将昨天的饮食复制到当天？现有饮食将被替换。")
                        )
                          updateDay((day) => ({
                            ...day,
                            entries: prev.entries.map((e) => ({
                              ...e,
                              id: crypto.randomUUID(),
                            })),
                          }));
                      }}
                    >
                      <Copy size={14} />
                      复制昨天
                    </button>
                  </div>
                  {message && status !== "error" && (
                    <p className="notice" role="status">
                      {message}
                    </p>
                  )}
                  {photos.listError && <button className="text-button" onClick={photos.reload}>照片状态读取失败 · 重试</button>}
                  {(Object.keys(MEALS) as Meal[]).map((meal, index) => {
                    const entries = d.entries.filter((e) => e.meal === meal),
                      recommended = plan.filter((e) => e.meal === meal),
                      Icon = mealIcons[meal];
                    return (
                      <section className="meal-card" key={meal}>
                        <div className="meal-head">
                          <span className={`meal-symbol meal-${meal}`}>
                            <Icon size={21} />
                          </span>
                          <div>
                            <h3>
                              {d.mode === "yamato" && meal === "lunch"
                                ? "打工前主餐"
                                : d.mode === "yamato" && meal === "dinner"
                                  ? "下班后晚餐"
                                  : d.mode === "double" && meal === "snack"
                                    ? "返程前补餐"
                                    : MEALS[meal]}
                            </h3>
                            <p>
                              {entries.length
                                ? `${entries.length} 项已记录`
                                : `${recommended.length ? "推荐食谱 · 尚未计入摄入" : "按实际食用记录"}`}
                            </p>
                          </div>
                          <strong>
                            {entries.length ? round(totals(entries).kcal) : "—"}
                            <small> kcal</small>
                          </strong>
                        </div>
                        {d.mode === "double" && meal === "lunch" && (
                          <div className="branch">
                            <button
                              disabled={d.complete}
                              className={d.branch === "fish" ? "selected" : ""}
                              onClick={() =>
                                updateDay((x) => ({ ...x, branch: "fish" }))
                              }
                            >
                              青花鱼午餐
                            </button>
                            <button
                              disabled={d.complete}
                              className={d.branch === "pork" ? "selected" : ""}
                              onClick={() =>
                                updateDay((x) => ({ ...x, branch: "pork" }))
                              }
                            >
                              生姜烧午餐
                            </button>
                          </div>
                        )}
                        {entries.length > 0 ? (
                          <div className="food-list">
                            {entries.map((e) => (
                              <div className="food-row" key={e.id}>
                                <button onClick={() => foodModal(meal, e)}>
                                  <span>{e.name}</span>
                                  <small>
                                    {Math.round(e.quantity * 10) / 10} {e.unit}{" "}
                                    · {e.basis}
                                  </small>
                                  {e.note && <small>{e.note}</small>}
                                </button>
                                <span>
                                  {round(e.kcal)} <small>kcal</small>
                                </span>
                                <button
                                  className="icon-button"
                                  aria-label={`删除${e.name}`}
                                  disabled={d.complete || (e.id.startsWith("photo-") && (deletingPhoto || status !== "saved" || !photos.loaded || photos.listError))}
                                  onClick={() => deleteEntry(e)}
                                >
                                  <X size={15} />
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="template-preview">
                            {recommended.length ? (
                              <>
                                <p>
                                  {recommended
                                    .slice(0, 4)
                                    .map((e) => e.name)
                                    .join(" · ")}
                                  {recommended.length > 4 ? " …" : ""}
                                </p>
                                <span>
                                  参考 {round(totals(recommended).kcal)} kcal ·
                                  蛋白质{" "}
                                  {totals(recommended).protein.toFixed(1)} g
                                </span>
                              </>
                            ) : (
                              <p>零食、饮料、外食，吃了就记在这里。</p>
                            )}
                          </div>
                        )}
                        <MealPhotos jobs={photos.jobs.filter(job => job.meal === meal)}
                          disabled={d.complete || deletingPhoto || status !== "saved"} onDelete={deletePhoto} />
                        <div className="meal-actions">
                          <div>
                            <button className="text-button" disabled={d.complete} onClick={() => foodModal(meal)}>
                              <Plus size={16} /> 添加食物
                            </button>
                            <button className="text-button" disabled={d.complete} onClick={() => setModal(
                              <PhotoEditor day={date} meal={meal} onSaved={() => { photos.reload(); close(); }} />
                            )}>
                              <Camera size={16} /> 拍照记录
                            </button>
                          </div>
                          <div>
                            {entries.length > 0 && (
                              <button
                                className="text-button muted"
                                onClick={() => {
                                  const name = prompt(
                                    "这份常用餐叫什么？",
                                    `${MEALS[meal]}组合`,
                                  );
                                  if (name?.trim())
                                    change((st) => {
                                      st.meals.push({
                                        id: crypto.randomUUID(),
                                        name: name.trim(),
                                        entries,
                                      });
                                      return st;
                                    });
                                }}
                              >
                                存为常用餐
                              </button>
                            )}
                            {recommended.length > 0 && (
                              <button
                                className="template-button"
                                disabled={d.complete}
                                onClick={() =>
                                  setModal(
                                    <TemplatePicker
                                      entries={recommended}
                                      existing={entries}
                                      onSave={(items) => {
                                        addEntries(items);
                                        close();
                                      }}
                                    />,
                                  )
                                }
                              >
                                {entries.length ? "选择模板项" : "按模板记录"}
                                <ChevronRight size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      </section>
                    );
                  })}
                  {s.meals.length > 0 && (
                    <section className="card">
                      <h3>常用餐</h3>
                      <div className="chips">
                        {s.meals.map((m) => (
                          <Button
                            key={m.id}
                            disabled={d.complete}
                            onClick={() =>
                              setModal(
                                <SavedMealPicker
                                  name={m.name}
                                  onSave={(meal) => {
                                    addEntries(
                                      m.entries.map((e) => ({
                                        ...e,
                                        meal,
                                        templateKey: undefined,
                                      })),
                                    );
                                    close();
                                  }}
                                />,
                              )
                            }
                          >
                            <Plus size={14} />
                            {m.name}
                          </Button>
                        ))}
                      </div>
                    </section>
                  )}
                  <section className="card note-card">
                    <div className="section-heading">
                      <div>
                        <NotebookPen size={19} />
                        <h3>也照顾一下今天的感受</h3>
                      </div>
                    </div>
                    <textarea
                      key={date}
                      readOnly={d.complete}
                      placeholder="饿不饿、累不累，或是今天值得记住的小事…"
                      defaultValue={d.note}
                      onBlur={(e) =>
                        e.target.value !== d.note &&
                        updateDay((x) => ({ ...x, note: e.target.value }))
                      }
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
                              sleep: e.target.value
                                ? Number(e.target.value)
                                : null,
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
                </div>
                <aside className="summary-column">
                  <section className="mode-panel" key={`${page}-${date}`}>
                    <details className="schedule-details">
                      <summary>
                        <h2 className="disclosure-heading">
                          <span className="step">01</span>
                          今天是什么日程？
                          <span className="tag">{MODES[d.mode].name}</span>
                          <ChevronDown size={15} className="disclosure-chevron" />
                        </h2>
                      </summary>
                      <div className="mode-options">
                        {Object.entries(MODES).map(([id, m]) => {
                          const Icon = icons[id as Mode];
                          return (
                            <button
                              key={id}
                              disabled={d.complete}
                              className={d.mode === id ? "mode active" : "mode"}
                              onClick={() =>
                                updateDay((day) => ({
                                  ...day,
                                  mode: id as Mode,
                                  activity: {
                                    cycling: null,
                                    workHours: null,
                                    extra: 0,
                                  },
                                }))
                              }
                            >
                              <Icon size={21} />
                              <span>{m.name}</span>
                              {d.mode === id && <Check size={14} />}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mode-footer">
                        <span>{MODES[d.mode].description}</span>
                        <button
                          className="text-button"
                          disabled={d.complete}
                          onClick={() =>
                            setModal(
                              <ActivityEditor
                                day={d}
                                onSave={(activity) => {
                                  updateDay((day) => ({
                                    ...day,
                                    activity,
                                  }));
                                  close();
                                }}
                              />,
                            )
                          }
                        >
                          <SlidersHorizontal size={14} />
                          调整实际活动
                        </button>
                      </div>
                    </details>
                    <RideRecords
                      day={d}
                      canAdd={status === "saved"}
                      canDelete={!deletingRide && status === "saved"}
                      onDelete={deleteRide}
                      onAdd={(expand) => setModal(
                        <RideEditor day={date} onSaved={() => {
                          expand();
                          photos.reload();
                          close();
                        }} />,
                      )}
                    />
                  </section>
                  <section className="weight-card">
                    <div className="section-heading">
                      <div>
                        <Scale size={19} />
                        <h3>体重，一次次靠近</h3>
                      </div>
                    </div>
                    <div className="weight-number">
                      {(trend(s).at(-1)?.kg ?? s.profile.initialWeight).toFixed(
                        1,
                      )}
                      <span>kg</span>
                      <button
                        className="round-add"
                        disabled={d.complete}
                        aria-label="记录体重"
                        onClick={() => weightModal()}
                      >
                        <Plus size={19} />
                      </button>
                    </div>
                    <p>
                      {trend(s).at(-1)
                        ? `${trend(s).at(-1)!.date} · 最近一次实测`
                        : `${s.profile.startDate} · PDF 起始参考，待称重`}
                    </p>
                    <div className="weight-track">
                      <i
                        style={{
                          width: `${Math.max(0, Math.min(100, ((s.profile.initialWeight - currentWeight(s)) / (s.profile.initialWeight - s.profile.target)) * 100))}%`,
                        }}
                      />
                    </div>
                    <div className="weight-labels">
                      <span>起点 {s.profile.initialWeight} kg</span>
                      <span>目标 &lt; {s.profile.target} kg</span>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => navigate("progress")}
                    >
                      查看我的进度
                      <ArrowUpRight size={15} />
                    </button>
                  </section>
                  <section className="gentle-note">
                    <BookOpen size={20} />
                    <div>
                      <h3>食谱是起点，生活是答案。</h3>
                      <p>
                        不用每餐一模一样。记录替换、记得煎油和酱汁，比追求完美更有用。
                      </p>
                      <button
                        className="text-button"
                        onClick={() =>
                          setModal(
                            <div className="modal-body">
                              <h3>手册中的参考与实际</h3>
                              <p>
                                内置 2026.10.19
                                修订版的四套食谱，未定量的油、酱汁、饮品请按实际添加。生重、熟重、净重已逐项标记。
                              </p>
                              <p>
                                PDF 缺口目标：骑车上学 1,212；上学＋上班
                                1,890；乘车上学 990；Yamato 1,073
                                kcal。它们是计划目标，不等于实际摄入与消耗的差额。
                              </p>
                              <p>
                                静息消耗采用 Mifflin–St Jeor
                                公式；活动估值随体重比例更新。“休息／其他”初始活动为
                                250 kcal，是可修改的起始假设。
                              </p>
                              <p>
                                四种模式的原始总消耗约为
                                2,850／3,950／2,450／2,650
                                kcal。本网站用精确静息公式加活动分项，所以初始约为
                                2,846／3,946／2,446／2,646 kcal。
                              </p>
                            </div>,
                          )
                        }
                      >
                        食谱与计算说明
                        <ArrowUpRight size={13} />
                      </button>
                    </div>
                  </section>
                </aside>
              </div>
            </>
          )}
          {page === "progress" && (
            <Progress
              state={s}
              onWeight={() => weightModal()}
              onDelete={(id) => {
                if (confirm("删除这条称重记录？"))
                  change((st) => {
                    st.weights = st.weights.filter((w) => w.id !== id);
                    return st;
                  });
              }}
              onEdit={weightModal}
            />
          )}
          {page === "daily" && <DailyReports state={s} date={date} dateNav={dateNav} onSelect={setDate}
            loading={!photos.loaded} error={photos.listError} retry={photos.reload}
            pending={photos.jobs.filter(j => j.status === "pending").length + (d.rides ?? []).filter(r => !r.result).length} />}
          {page === "reviews" && (
            <Reviews
              state={s}
              ready={status === "saved"}
              onGenerated={loadData}
            />
          )}
          {page === "settings" && (
            <SettingsPanel
              state={s}
              envelope={data}
              onChange={change}
              onImport={(incoming) => change(() => incoming)}
              onEditFood={(food) =>
                setModal(
                  <FoodEditor
                    foods={[]}
                    meal="snack"
                    entry={{ ...food, meal: "snack" }}
                    onClose={close}
                    onSave={(updated) => {
                      change((st) => {
                        st.foods = st.foods.map((f) =>
                          f.id === food.id ? { ...updated, id: food.id } : f,
                        );
                        return st;
                      });
                      close();
                    }}
                  />,
                )
              }
            />
          )}
          <footer className="footer">
            <Leaf size={13} />
            <span>朝夕食记 · 留意生活里的每一点变化</span>
            <span>估算供个人记录参考</span>
          </footer>
        </div>
      </main>
      <nav className="mobile-nav">
        {nav.map((n) => (
          <button
            className={page === n.id ? "active" : ""}
            key={n.id}
            onClick={() => navigate(n.id)}
          >
            <n.icon size={21} />
            <span>{n.label}</span>
          </button>
        ))}
        <button
          className={page === "settings" ? "active" : ""}
          onClick={() => navigate("settings")}
        >
          <Settings size={21} />
          <span>设置</span>
        </button>
      </nav>
      {modal && (
        <Modal title="" onClose={close}>
          {modal}
        </Modal>
      )}
    </div>
  );
}
function RideRecords({ day, canAdd, canDelete, onAdd, onDelete }: {
  day: Day;
  canAdd: boolean;
  canDelete: boolean;
  onAdd: (expand: () => void) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rides = day.rides ?? [];
  return (
    <section className="ride-block">
      <div className="ride-heading">
        <h3>
          <button className="disclosure-heading" aria-expanded={open} aria-controls="ride-records"
            onClick={() => setOpen(!open)}>
            <Bike size={18} /> 骑行记录
            <ChevronDown size={15} className="disclosure-chevron" />
          </button>
        </h3>
        <button className="text-button" disabled={!canAdd} onClick={() => onAdd(() => setOpen(true))}>
          <Plus size={15} /> 记录骑行
        </button>
      </div>
      <div id="ride-records" hidden={!open}>
        {rides.length === 0 && <p className="quiet">当天还没有骑行记录。</p>}
        {rides.map((ride, i) => <div className="ride-row" key={ride.id}>
          <div className="ride-heading"><strong>第 {i + 1} 次骑行</strong><span className="tag">{ride.deleting ? "待删除" : ride.result ? "已识别" : "待识别"}</span></div>
          <button className="text-button" disabled={!canDelete}
            onClick={() => void onDelete(ride.id)}>{ride.deleting ? "重试删除骑行" : "删除这次骑行"}</button>
          {ride.text.length > 500 ? <details><summary>查看骑行原文（{ride.text.length.toLocaleString()} 字符）</summary>
            <p>{ride.text}</p></details> : ride.text && <p>{ride.text}</p>}
          {!ride.deleting && ride.imageCount > 0 && <div className="meal-photo-links">{Array.from({ length: ride.imageCount }, (_, j) => {
            const src = `/api/rides?day=${day.date}&id=${ride.id}&image=${j}`;
            return <a key={src} href={src} target="_blank" rel="noreferrer"><img src={src} loading="lazy" alt={`第 ${i + 1} 次骑行截图 ${j + 1}`} /></a>;
          })}</div>}
          {ride.result && <><p>{ride.result.description}</p><p className="quiet">{[
            [ride.result.distanceKm, "km"], [ride.result.minutes, "分钟"], [ride.result.ascentM, "m 爬升"], [ride.result.activeKcal, "kcal 活动消耗"],
          ].filter(([value]) => value != null).map(pair => pair.join(" ")).join(" · ")}</p></>}
        </div>)}
      </div>
    </section>
  );
}

function FoodEditor({
  foods,
  meal,
  entry,
  onSave,
  onClose,
}: {
  foods: Food[];
  meal: Meal;
  entry?: Entry;
  onSave: (f: Food, favorite: boolean) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState(entry?.id.startsWith("photo-") ? "manual" : "library"),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState<Food | undefined>(entry),
    [quantity, setQuantity] = useState(String(entry?.quantity ?? 1));
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (name: string) =>
      f.get(name) === "" ? null : Number(f.get(name));
    const food: Food = {
      id: entry?.id ?? crypto.randomUUID(),
      name: String(f.get("name")),
      quantity: Number(f.get("quantity")),
      unit: String(f.get("unit")),
      kcal: Number(f.get("kcal")),
      protein: value("protein"),
      fat: value("fat"),
      carbs: value("carbs"),
      basis: String(f.get("basis")),
      source: String(f.get("source")),
    };
    onSave(food, f.get("favorite") === "on");
  }
  return (
    <div className="modal-body">
      <p className="eyebrow">FOOD JOURNAL</p>
      <h2>{entry ? "编辑食物" : "给" + MEALS[meal] + "添一笔"}</h2>
      <div className="tabs">
        <button
          className={tab === "library" ? "selected" : ""}
          onClick={() => setTab("library")}
        >
          食物库
        </button>
        <button
          className={tab === "manual" ? "selected" : ""}
          onClick={() => setTab("manual")}
        >
          手动热量
        </button>
      </div>
      {tab === "library" ? (
        <>
          <div className="search">
            <Search size={17} />
            <input
              autoFocus
              placeholder="搜索食物、品牌…"
              aria-label="搜索食物"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="library-list">
            {!foods.length && !entry && (
              <p className="quiet">食物库还是空的。在「手动热量」中添加食物时，勾选「另存为常用食品」即可保存。</p>
            )}
            {foods
              .filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))
              .map((f) => (
                <button
                  key={f.id}
                  className={selected?.id === f.id ? "selected" : ""}
                  onClick={() => {
                    setSelected(f);
                    setQuantity(String(f.quantity));
                  }}
                >
                  <span>
                    {f.name}
                    <small>
                      {f.quantity} {f.unit} · {f.basis}
                    </small>
                  </span>
                  <strong>
                    {round(f.kcal)}
                    <small> kcal</small>
                  </strong>
                </button>
              ))}
          </div>
          {selected && (
            <div className="portion">
              <h3>{selected.name}</h3>
              <Field label={`食用份量（${selected.unit}）`}>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </Field>
              <div className="chips">
                {[0.5, 1, 1.5, 2].map((v) => (
                  <button
                    key={v}
                    onClick={() => setQuantity(String(selected.quantity * v))}
                  >
                    {v} 份
                  </button>
                ))}
              </div>
              <p>
                {selected.basis} · {selected.source}
              </p>
              <strong>
                {round((selected.kcal * Number(quantity)) / selected.quantity)}{" "}
                kcal
              </strong>
            </div>
          )}
          <Button
            primary
            disabled={!selected || !Number(quantity) || Number(quantity) < 0}
            onClick={() =>
              selected && onSave(scaleFood(selected, Number(quantity)), false)
            }
          >
            {entry ? "保存修改" : "加入" + MEALS[meal]}
          </Button>
        </>
      ) : (
        <form onSubmit={submit} key={entry?.id ?? "new"}>
          <Field label="食物名称">
            <input
              name="name"
              required
              maxLength={120}
              defaultValue={entry?.name}
              placeholder="例如：便利店鸡肉便当"
            />
          </Field>
          <div className="form-grid">
            <Field label="份量">
              <input
                name="quantity"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="any"
                required
                defaultValue={entry?.quantity ?? 1}
              />
            </Field>
            <Field label="单位">
              <input name="unit" required defaultValue={entry?.unit ?? "份"} />
            </Field>
            <Field label="这份食物的总热量（kcal）">
              <input
                name="kcal"
                type="number"
                inputMode="decimal"
                min="0"
                max="100000"
                step="any"
                required
                defaultValue={entry?.kcal}
              />
            </Field>
            <Field label="蛋白质（g，可留空）">
              <input
                name="protein"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                defaultValue={entry?.protein ?? ""}
              />
            </Field>
            <Field label="脂肪（g，可留空）">
              <input
                name="fat"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                defaultValue={entry?.fat ?? ""}
              />
            </Field>
            <Field label="碳水（g，可留空）">
              <input
                name="carbs"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                defaultValue={entry?.carbs ?? ""}
              />
            </Field>
          </div>
          <Field label="称量方式">
            <input
              name="basis"
              defaultValue={entry?.basis ?? "按食用份量"}
              placeholder="熟重／生重／去皮后净重"
            />
          </Field>
          <Field label="热量来源">
            <select name="source" defaultValue={entry?.source ?? "包装标示"}>
              {[
                ...new Set([
                  "包装标示",
                  "食堂标示",
                  "自己估算",
                  entry?.source ?? "",
                ]),
              ]
                .filter(Boolean)
                .map((v) => (
                  <option key={v}>{v}</option>
                ))}
            </select>
          </Field>
          <label className="checkbox">
            <input type="checkbox" name="favorite" />
            另存为常用食品
          </label>
          <p className="quiet">
            留空的营养值会显示未知。修改份量时请同时填写对应的总热量；自动换算可在「食物库」中完成。
          </p>
          <Button primary>{entry ? "保存修改" : "加入" + MEALS[meal]}</Button>
        </form>
      )}
    </div>
  );
}
function TemplatePicker({
  entries,
  existing,
  onSave,
}: {
  entries: Entry[];
  existing: Entry[];
  onSave: (e: Entry[]) => void;
}) {
  const [chosen, setChosen] = useState(
    entries
      .filter((e) => !existing.some((x) => x.templateKey === e.templateKey))
      .map((e) => e.id),
  );
  return (
    <div className="modal-body">
      <h2>这餐实际吃了什么？</h2>
      <p className="quiet">只勾选吃过的。加入后可点击食物修改份量或替换。</p>
      <div className="template-checks">
        {entries.map((e) => {
          const added = existing.some((x) => x.templateKey === e.templateKey);
          return (
            <label className="checkbox" key={e.id}>
              <input
                type="checkbox"
                checked={chosen.includes(e.id)}
                disabled={added}
                onChange={(ev) =>
                  setChosen(
                    ev.target.checked
                      ? [...chosen, e.id]
                      : chosen.filter((id) => id !== e.id),
                  )
                }
              />
              <span>
                {e.name}
                <small>
                  {e.quantity} {e.unit} · {round(e.kcal)} kcal{" "}
                  {added ? "· 已记录" : ""}
                </small>
              </span>
            </label>
          );
        })}
      </div>
      <Button
        primary
        disabled={!chosen.length}
        onClick={() => onSave(entries.filter((e) => chosen.includes(e.id)))}
      >
        确认记录 {chosen.length} 项
      </Button>
    </div>
  );
}
function SavedMealPicker({
  name,
  onSave,
}: {
  name: string;
  onSave: (meal: Meal) => void;
}) {
  const [meal, setMeal] = useState<Meal>("lunch");
  return (
    <div className="modal-body">
      <h2>添加「{name}」</h2>
      <Field label="放入哪一餐？">
        <select value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
          {Object.entries(MEALS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Button primary onClick={() => onSave(meal)}>
        确认添加
      </Button>
    </div>
  );
}
function WeightEditor({
  state,
  date,
  onSave,
}: {
  state: State;
  date: string;
  onClose: () => void;
  onSave: (w: State["weights"][number]) => void;
}) {
  const [targetDate, setTargetDate] = useState(date);
  const w = state.days[date]?.complete ? undefined : state.weights.find(x => x.date === date);
  const locked = !!state.days[targetDate]?.complete;
  return (
    <div className="modal-body">
      <p className="eyebrow">SMALL STEPS MATTER</p>
      <h2>记下今天的体重</h2>
      <p className="quiet">
        尽量在起床、如厕后、进食前称量。同一天再次保存会更新该日记录。
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (locked) return;
          const f = new FormData(e.currentTarget);
          onSave({
            id: w?.id ?? crypto.randomUUID(),
            date: String(f.get("date")),
            kg: Number(f.get("kg")),
            note: String(f.get("note")),
          });
        }}
      >
        <Field label="称重日期">
          <input
            name="date"
            type="date"
            required
            max={today()}
            value={targetDate}
            onChange={e => setTargetDate(e.target.value)}
          />
        </Field>
        <Field label="体重（kg）">
          <input
            autoFocus
            name="kg"
            type="number"
            inputMode="decimal"
            required
            min="30"
            max="400"
            step="0.1"
            placeholder={currentWeight(state).toFixed(1)}
            defaultValue={w?.kg}
          />
        </Field>
        <Field label="备注（可选）">
          <input
            name="note"
            defaultValue={w?.note}
            placeholder="晨重／饭后／经期等"
          />
        </Field>
        {locked && <p className="quiet">该日期已记全，请先重新编辑当天记录。</p>}
        <Button primary disabled={locked}>保存体重</Button>
      </form>
    </div>
  );
}
function ActivityEditor({
  day,
  onSave,
}: {
  day: Day;
  onSave: (a: Day["activity"]) => void;
}) {
  const [minutes, setMinutes] = useState("");
  return (
    <div className="modal-body">
      <h2>按真实的一天调整</h2>
      <p>{MODES[day.mode].description}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          onSave({
            cycling: f.get("cycling") === "" ? null : Number(f.get("cycling")),
            workHours:
              f.get("workHours") === "" ? null : Number(f.get("workHours")),
            extra: Number(f.get("extra")),
          });
        }}
      >
        <Field label="手动骑行消耗（kcal，105 kg 基准）">
          <input
            name="cycling"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            defaultValue={
              minutes
                ? (Number(minutes) / 240) * 1450
                : (day.activity.cycling ?? "")
            }
            placeholder="自动取骑行记录或日程默认值"
            key={minutes}
          />
        </Field>
        {day.mode === "double" && (
          <Field label="或填写实际骑行分钟（按 PDF 4 小时估算）">
            <input
              type="number"
              min="0"
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </Field>
        )}
        {day.mode === "yamato" ? (
          <Field label="实际上班小时（默认 5 小时）">
            <input
              name="workHours"
              type="number"
              min="0"
              max="24"
              step="0.5"
              defaultValue={day.activity.workHours ?? ""}
              placeholder="5"
            />
          </Field>
        ) : (
          <input type="hidden" name="workHours" value="" />
        )}
        <Field label="额外活动净消耗（kcal，105 kg 基准）">
          <input
            name="extra"
            type="number"
            min="0"
            step="any"
            defaultValue={day.activity.extra}
          />
        </Field>
        <p className="quiet">
          当天计入骑行 {round(cyclingEnergy(day).kcal)} kcal（{({ device: "设备活动热量", manual: "手动调整", model: "日程默认" })[cyclingEnergy(day).source]}）。
          留空时优先采用当天各趟骑行的活动热量。手动值和日程默认值按当天体重折算。
        </p>
        <Button primary>保存活动</Button>
      </form>
    </div>
  );
}
function HistoryStrip({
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
            {state.days[dt]?.complete
              ? "已完成"
              : state.days[dt]
                ? "部分记录"
                : "未记录"}
          </small>
        </button>
      ))}
    </section>
  );
}
function Progress({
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
    points = trend(s),
    current = currentWeight(s),
    start = addDays(today(), -range);
  const byDate = new Map<string, Record<string, unknown>>();
  for (const p of points.filter((w) => w.date >= start))
    byDate.set(p.date, { date: p.date, actual: p.kg, trend: p.trend });
  for (const [key, curve] of [
    ["plan", f.plan],
    ["prediction", f.actual],
    ["low", f.low],
    ["high", f.high],
  ] as const)
    for (const p of curve?.rows.filter(
      (w) => w.date <= addDays(today(), range),
    ) ?? [])
      byDate.set(p.date, {
        ...byDate.get(p.date),
        date: p.date,
        [key]: Math.round(p.kg * 10) / 10,
      });
  const chart = Array.from(byDate.values())
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((p) => ({
      ...p,
      time: Date.parse(String(p.date) + "T12:00:00Z"),
      band:
        p.low !== undefined && p.high !== undefined
          ? [p.low, p.high]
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
          label={points.length ? "当前趋势体重" : "PDF 起始参考"}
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
          label="近 28 天完整记录"
          value={f.recent}
          unit="天"
          detail={
            f.recent < 7
              ? "再积累一些，才能预测实际习惯"
              : "已可估计近期习惯情景"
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
            <i style={{ background: "#9ba8a0" }} />按 PDF 计划
          </span>
        </div>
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
                tick={{ fontSize: 11 }}
                minTickGap={35}
              />
              <YAxis
                domain={["auto", "auto"]}
                tick={{ fontSize: 11 }}
                unit=""
              />
              <Tooltip
                labelFormatter={(v) => new Date(Number(v)).toISOString().slice(0, 10)}
                formatter={(v: any, name: any) => [
                  Array.isArray(v)
                    ? v.join(" – ")
                    : `${Number(v).toFixed(1)} kg`,
                  (
                    {
                      actual: "实测",
                      trend: "平滑趋势",
                      plan: "PDF 计划",
                      prediction: "最近习惯",
                      band: "情景范围",
                    } as any
                  )[name] ?? name,
                ]}
              />
              <ReferenceLine
                y={s.profile.target}
                stroke="#bcc5a9"
                strokeDasharray="4 4"
                label={{
                  value: `目标 ${s.profile.target}`,
                  position: "insideBottomRight",
                  fontSize: 11,
                }}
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
              <Scatter dataKey="actual" fill="#315b46" />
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
              ? "先积累 7 天完整记录"
              : reached === 0
                ? "趋势体重已低于目标"
                : reached === null
                  ? "未来一年内暂无达标估计"
                  : lo != null && hi != null
                    ? `${addDays(today(), lo)} 至 ${addDays(today(), hi)}`
                    : "目前无法给出稳定的达标区间"}
          </p>
          <p className="quiet">
            {f.actual && reached != null && reached > 0
              ? `中间情景约 ${addDays(today(), reached)}，会随新记录更新。`
              : "记录不足或长期缺口不明确时，不强行给出日期。"}
          </p>
          <p>
            PDF 情景：
            {f.plan?.reached != null
              ? `${addDays(today(), f.plan.reached)} 左右（初步情景）`
              : s.profile.schedule.includes("rest")
                ? "周安排含休息日，尚无该日完整食谱"
                : "一年内未预测到达目标"}
            。
          </p>
        </section>
        <section className="card">
          <p className="eyebrow">BEHIND THE NUMBERS</p>
          <h2>预测依据</h2>
          <p>
            基础代谢与活动消耗随预测体重逐日更新，按最近完整日的平均习惯与默认周计划分别模拟。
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
              体重采用按实际测量间隔的指数平滑（7 天时间常数）。校准用最近 28
              天内至少 6 次称重、21 个完整日、21 天称重跨度及区间 80%
              完整率；偏差只取 35%，限制在 ±200 kcal／日。历史日不随新称重重算。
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
function ReportPaper({ selected, reviews, hash, period, setVersion, daily = false }: {
  selected: DailyReview | Review; reviews: (DailyReview | Review)[]; hash: string; period: string;
  setVersion: (id: string) => void; daily?: boolean;
}) {
  return (        <article className="review-paper">
          <div className="review-meta">
            <span className="eyebrow">{daily ? "DAILY REFLECTION" : "WEEKLY REFLECTION"}</span>
            <span className="tag">
              {daily ? "AI 日报" : "kind" in selected && selected.kind === "summary" ? "统计小结 · 非 AI 评价" : "AI 周报"}
            </span>
          </div>
          <h2>{selected.title}</h2>
          <p className="quiet">
            {period} · 日本时间
            <br />
            生成于{" "}
            {new Date(selected.generatedAt).toLocaleString("zh-CN", {
              timeZone: "Asia/Tokyo",
            })}
          </p>
          {selected.sourceHash !== hash && hash && (
            <p className="notice">
              记录已更新，这份报告对应较早的版本。
            </p>
          )}
          {selected.sections.map((sec, i) => (
            <section key={i}>
              <span className="review-index">0{i + 1}</span>
              <div>
                <h3>{sec.title}</h3>
                <p>{sec.text}</p>
              </div>
            </section>
          ))}
          <div className="version">
            <label>
              历史版本{" "}
              <select
                aria-label={daily ? "日报版本" : "周报版本"}
                value={selected.id}
                onChange={(e) => setVersion(e.target.value)}
              >
                {reviews.map((r, i) => (
                  <option value={r.id} key={r.id}>
                    第 {reviews.length - i} 版 ·{" "}
                    {new Date(r.generatedAt).toLocaleString("zh-CN", {
                      timeZone: "Asia/Tokyo",
                    })}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </article>);
}
function DailyReports({ state, date, dateNav, onSelect, pending, loading, error, retry }: {
  state: State; date: string; dateNav: ReactNode; onSelect: (day: string) => void;
  pending: number; loading: boolean; error: boolean; retry: () => void;
}) {
  const [version, setVersion] = useState(""), [hash, setHash] = useState("");
  const all = state.dailyReviews ?? [];
  const reviews = all.filter(r => r.day === date).reverse();
  const selected = reviews.find(r => r.id === version) ?? reviews[0];
  useEffect(() => {
    let active = true;
    dailyHash(state, date).then(h => { if (active) setHash(h); });
    return () => { active = false; };
  }, [state, date]);
  return <>
    <div className="page-heading"><div><p className="eyebrow">DAILY REFLECTION</p><h1>每日饮食与骑行</h1></div>{dateNav}</div>
    <div className="weekly-status"><BookOpen size={22} /><div>
      <strong>{error ? "读取识别状态失败" : loading ? "正在读取记录…" : pending ? `${pending} 项资料待识别`
        : reviews.some(r => r.sourceHash === hash) ? "当天日报已生成" : selected ? "记录已更新，等待新日报" : "等待当天日报"}</strong>
      {!selected && <p>每日任务完成识别后，报告会出现在这里。</p>}
    </div>{error && <Button onClick={retry}>重试</Button>}</div>
    {selected && <ReportPaper daily selected={selected} reviews={reviews} hash={hash} period={date} setVersion={setVersion} />}
    {all.length > 0 && <section className="card"><h3>往期日报</h3><div className="chips">
      {[...new Set(all.map(r => r.day))].sort().reverse().map(day => <Button key={day} onClick={() => onSelect(day)}>{day}</Button>)}
    </div></section>}
  </>;
}
function Reviews({
  state: s,
  ready,
  onGenerated,
}: {
  state: State;
  ready: boolean;
  onGenerated: () => void;
}) {
  const [week, setWeek] = useState(monday(addDays(today(), -7))),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [hash, setHash] = useState(""),
    [version, setVersion] = useState("");
  const w = weekStats(s, week),
    reviews = s.reviews
      .filter((r) => r.week === week)
      .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)),
    selected = reviews.find((r) => r.id === version) ?? reviews[0];
  useEffect(() => {
    sourceHash(s, week).then(setHash);
  }, [s, week]);
  async function generate() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: crypto.randomUUID(), week }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw Error(body.error ?? "无法生成周报");
      onGenerated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PAUSE. REFLECT. CONTINUE.</p>
          <h1>每周，给自己一点回望。</h1>
          <p>看清发生了什么，再决定下一小步。</p>
        </div>
        <div className="date-nav">
          <button
            aria-label="上一周"
            onClick={() => {
              setWeek(addDays(week, -7));
              setVersion("");
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <label>
            <span>
              {week} — {w.end.slice(5)}
            </span>
            <input
              aria-label="选择周报日期"
              type="date"
              value={week}
              max={today()}
              onChange={(e) =>
                e.target.value && setWeek(monday(e.target.value))
              }
            />
          </label>
          <button
            disabled={week >= monday(today())}
            aria-label="下一周"
            onClick={() => {
              setWeek(addDays(week, 7));
              setVersion("");
            }}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="metrics-grid three">
        <Metric label="完整记录" value={`${w.complete.length}/7`} unit="天" />
        <Metric
          label="完整日平均摄入"
          value={w.avg === null ? "—" : round(w.avg)}
          unit="kcal"
        />
        <Metric label="本周称重" value={w.weights.length} unit="次" />
      </div>
      <div className="weekly-status">
        <NotebookPen size={22} />
        <div>
          <strong>每周一，回顾上周的生活</strong>
          <p>AI 复盘通过每周任务写入；你也可以随时生成基于记录的统计小结。</p>
        </div>
        <Button primary disabled={busy || !ready} onClick={generate}>
          {busy ? "生成中…" : selected ? "重新生成统计小结" : "生成统计小结"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {selected ? (
        <ReportPaper selected={selected} reviews={reviews} hash={hash} period={`统计范围 ${week} — ${w.end}`} setVersion={setVersion} />
      ) : (
        <section className="card empty large">
          <NotebookPen size={40} />
          <h2>这一周，还没有写下总结。</h2>
          <p>
            先记录生活，再看饮食、活动和体重之间的联系。
            <br />
            每周一汇总上周的饮食、骑行和体重。
          </p>
        </section>
      )}
      {s.reviews.length > 0 && (
        <section className="card">
          <h3>往期回顾</h3>
          <div className="chips">
            {[...new Set(s.reviews.map((r) => r.week))]
              .sort()
              .reverse()
              .map((v) => (
                <Button key={v} onClick={() => setWeek(v)}>
                  {v} 当周
                </Button>
              ))}
          </div>
        </section>
      )}
    </>
  );
}
function SettingsPanel({
  state: s,
  envelope,
  onChange,
  onImport,
  onEditFood,
}: {
  state: State;
  envelope: Envelope;
  onChange: (fn: (s: State) => State) => void;
  onImport: (s: State) => void;
  onEditFood: (f: Food) => void;
}) {
  const [notice, setNotice] = useState("");
  const file = useRef<HTMLInputElement>(null);
  async function importFile(f: File) {
    try {
      const parsed = envelopeSchema.parse(JSON.parse(await f.text()));
      const locked = changedLockedDay(s, parsed.state);
      if (locked) {
        setNotice(lockedDayMessage(locked));
        return;
      }
      if (
        confirm("导入会用备份替换当前所有记录。建议先导出当前备份，是否继续？")
      ) {
        onImport(parsed.state);
        setNotice("已载入备份，正在保存。");
      }
    } catch {
      setNotice("文件不是有效的朝夕食记备份，当前记录未改变。");
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">MAKE IT YOURS</p>
          <h1>适合你的，才容易坚持。</h1>
          <p>个人资料、每周安排与常用食物。</p>
        </div>
      </div>
      <div className="two-columns settings-grid">
        <section className="card">
          <h2>身体与目标</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              onChange((st) => {
                st.profile = {
                  ...st.profile,
                  height: Number(f.get("height")),
                  age: Number(f.get("age")),
                  sex: String(f.get("sex")) as "male" | "female",
                  initialWeight: Number(f.get("initialWeight")),
                  target: Number(f.get("target")),
                  startDate: String(f.get("startDate")),
                  calibration: f.get("calibration") === "on",
                };
                return st;
              });
              setNotice("个人设置已更新。历史记录的消耗依据保持不变。");
            }}
          >
            <div className="form-grid">
              <Field label="身高（cm）">
                <input
                  name="height"
                  type="number"
                  min="100"
                  max="250"
                  step="0.1"
                  required
                  defaultValue={s.profile.height}
                />
              </Field>
              <Field label="年龄">
                <input
                  name="age"
                  type="number"
                  min="18"
                  max="120"
                  required
                  defaultValue={s.profile.age}
                />
              </Field>
              <Field label="公式使用的性别">
                <select name="sex" defaultValue={s.profile.sex}>
                  <option value="male">男性</option>
                  <option value="female">女性</option>
                </select>
              </Field>
              <Field label="起始体重（kg）">
                <input
                  name="initialWeight"
                  type="number"
                  min="30"
                  max="400"
                  step="0.1"
                  required
                  defaultValue={s.profile.initialWeight}
                />
              </Field>
              <Field label="起始日期">
                <input
                  name="startDate"
                  type="date"
                  max={today()}
                  required
                  defaultValue={s.profile.startDate}
                />
              </Field>
              <Field label="目标低于（kg）">
                <input
                  name="target"
                  type="number"
                  min="30"
                  max="300"
                  step="0.1"
                  required
                  defaultValue={s.profile.target}
                />
              </Field>
            </div>
            <label className="checkbox">
              <input
                name="calibration"
                type="checkbox"
                defaultChecked={s.profile.calibration}
              />
              记录充足后保守校准消耗估计
            </label>
            <Button primary>保存个人设置</Button>
          </form>
        </section>
        <section className="card">
          <h2>默认一周安排</h2>
          <p className="quiet">
            只影响尚未记录的日子和 PDF 预测。每天仍可以调整。
          </p>
          <div className="schedule">
            {s.profile.schedule.map((mode, i) => (
              <Field
                key={i}
                label={`周${["一", "二", "三", "四", "五", "六", "日"][i]}`}
              >
                <select
                  value={mode}
                  onChange={(e) =>
                    onChange((st) => {
                      st.profile.schedule[i] = e.target.value as Mode;
                      return st;
                    })
                  }
                >
                  {Object.entries(MODES).map(([id, m]) => (
                    <option key={id} value={id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
        </section>
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <section className="card">
        <div className="section-heading">
          <h2>我的常用食品</h2>
          <span className="quiet">更新食品不会改变过去的饮食记录</span>
        </div>
        {!s.foods.length ? (
          <p className="quiet">
            添加食物时勾选「另存为常用食品」，下次可以直接选择。
          </p>
        ) : (
          <div className="settings-foods">
            {s.foods.map((f) => (
              <div key={f.id}>
                <button className="text-button" onClick={() => onEditFood(f)}>
                  {f.name}{" "}
                  <small>
                    {f.quantity} {f.unit} · {round(f.kcal)} kcal
                  </small>
                </button>
                <button
                  className="icon-button"
                  aria-label={`删除常用食品 ${f.name}`}
                  onClick={() => {
                    if (confirm("从常用食品中移除？过去的饮食记录不受影响。"))
                      onChange((st) => {
                        st.foods = st.foods.filter((x) => x.id !== f.id);
                        return st;
                      });
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
        {s.meals.length > 0 && (
          <>
            <h3>常用餐组合</h3>
            <div className="chips">
              {s.meals.map((m) => (
                <Button
                  key={m.id}
                  onClick={() => {
                    if (confirm(`移除常用餐「${m.name}」？`))
                      onChange((st) => {
                        st.meals = st.meals.filter((x) => x.id !== m.id);
                        return st;
                      });
                  }}
                >
                  {m.name}
                  <X size={14} />
                </Button>
              ))}
            </div>
          </>
        )}
      </section>
      <div className="two-columns">
        <section className="card">
          <h2>带走你的记录</h2>
          <p>备份包含已入账的饮食、体重、骑行文字与识别结果、个人设置和日／周报。照片原件与食品识别队列保存在本站。</p>
          <div className="chips">
            <Button
              onClick={() =>
                download(envelope, `朝夕食记-完整备份-${today()}.json`)
              }
            >
              <Download size={16} />
              导出备份
            </Button>
            <Button onClick={() => file.current?.click()}>
              <Upload size={16} />
              导入备份
            </Button>
          </div>
          <input
            ref={file}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => {
              if (e.target.files?.[0]) importFile(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </section>
        <section className="card">
          <div className="section-heading">
            <h2>只属于你的空间</h2>
            <ShieldCheck size={21} />
          </div>
          <p>
            由 ChatGPT
            登录和仅所有者访问策略保护。饮食、骑行、体重与报告保存在服务端，使用同一账号可跨设备查看。
          </p>
          <p className="quiet">
            日期、记录和周报均按日本时间。AI
            周报回顾上周一至周日，保留历史版本；补录后可重新生成统计小结。
          </p>
          <a
            className="text-button"
            href="/signout-with-chatgpt?return_to=/"
            target="_top"
          >
            <LogOut size={16} />
            退出登录
          </a>
        </section>
      </div>
    </>
  );
}
