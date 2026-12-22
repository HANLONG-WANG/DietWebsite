"use client";
import {
  DialogProvider,
  LegacyDraftDialog,
  useDialogs,
  undoToast,
} from "@/components/ui-kit/dialogs";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  Leaf,
  LayoutDashboard,
  CalendarDays,
  ChartNoAxesCombined,
  NotebookPen,
  Settings,
  ChevronLeft,
  ChevronRight,
  CheckCheck,
  ShieldCheck,
  LogOut,
  RefreshCw,
  BookOpen,
  CookingPot,
} from "lucide-react";
import { SupplementEditor, useDayPhotos } from "@/components/journal/photo-journal";
import { type Day, type Entry, type Meal, type Take } from "@/lib/types";
import { recordedMealTime } from "@/lib/meal-time";
import {
  today,
  addDays,
  totals,
  expenditure,
  makeDay,
} from "@/lib/model";
import { useJournal } from "@/lib/client/journal-store";
import type { SettingsOp } from "@/lib/journal-ops";
import { dayChanges } from "@/lib/client/journal-queue";
import { Toaster, toast } from "sonner";
import { Button, Modal, download } from "@/components/ui-kit/primitives";
import { FoodEditor } from "@/components/editors/food-editor";
import { withStar } from "@/lib/kitchen";
import type { KitchenActions } from "@/components/editors/kitchen/types";
import { EntryDetail } from "@/components/editors/entry-detail";
import { WeightEditor } from "@/components/editors/weight-editor";
import { Progress } from "@/components/pages/progress";
import { DailyReports } from "@/components/pages/daily-reports";
import { Reviews } from "@/components/pages/weekly-reviews";
import { SettingsPanel } from "@/components/pages/settings";
import { FoodLibrary } from "@/components/pages/food-library";
import { fmt } from "@/components/journal/display";
import { JournalPage } from "@/components/journal/journal-page";
import { useTrials } from "@/components/journal/use-trials";
import { AnalysisExport } from "@/components/pages/analysis-export";
import { MEALS } from "@/lib/data";
import type { TrialItem } from "@/lib/trial";
const nav = [
  { id: "journal", label: "日记", en: "Daily journal", icon: LayoutDashboard },
  {
    id: "progress",
    label: "进度",
    en: "A little closer",
    icon: ChartNoAxesCombined,
  },
  { id: "daily", label: "日报", en: "Daily reflection", icon: BookOpen },
  { id: "reviews", label: "周报", en: "Weekly reflection", icon: NotebookPen },
  { id: "library", label: "食品库", en: "Food library", icon: CookingPot },
];
export default function Dashboard({ userId }: { userId: string }) {
  return (
    <DialogProvider>
      <JournalShell userId={userId} />
    </DialogProvider>
  );
}
function JournalShell({ userId }: { userId: string }) {
  const { confirm } = useDialogs();
  const { store, state, status, count, error, pendingDays, rejected } =
    useJournal(userId);
  const [page, setPage] = useState("journal"),
    [date, setDate] = useState(today()),
    [sendingRecognition, setSendingRecognition] = useState(false),
    [modal, setModal] = useState<ReactNode>(null),
    [deletingRide, setDeletingRide] = useState(false),
    [deletingPhoto, setDeletingPhoto] = useState(false);
  const [legacy, setLegacy] = useState<string | null>(null);
  useEffect(() => {
    const raw = localStorage.getItem("daily-balance-draft:" + userId);
    if (raw) queueMicrotask(() => setLegacy(raw));
  }, [userId]);
  function finishDraft(save: boolean) {
    if (save) download(legacy!, `朝夕食记-未提交草稿-${today()}.json`);
    localStorage.removeItem("daily-balance-draft:" + userId);
    setLegacy(null);
  }
  const loadData = store.load;
  const trials = useTrials(userId, store, state, date);
  const journalDate =
    state && ["journal", "daily", "reviews"].includes(page) ? date : null;
  const photos = useDayPhotos(journalDate, (day, pending) =>
    store.refreshDay(day, pending),
  );
  async function deletePhoto(id: string, entryId?: string) {
    const params = new URLSearchParams({ id, day: date });
    if (entryId) params.set("entryId", entryId);
    setDeletingPhoto(true);
    try {
      const response = await fetch(`/api/food-photos?${params}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw Error(result.error || "删除食品失败");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除食品失败");
    } finally {
      photos.reload();
      setDeletingPhoto(false);
    }
  }
  function setDayComplete(complete: boolean) {
    store.enqueue({ kind: "day", date, op: { complete } });
  }
  async function deleteRide(id: string) {
    if (
      !(await confirm({
        title: "删除这次骑行？",
        body: "骑行原文、截图和识别结果将一并删除。",
        confirmLabel: "删除骑行",
        danger: true,
      }))
    )
      return;
    setDeletingRide(true);
    try {
      const response = await fetch(
        "/api/rides?" + new URLSearchParams({ day: date, id }),
        { method: "DELETE" },
      );
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw Error(result.error || "删除骑行失败");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除骑行失败");
    } finally {
      setDeletingRide(false);
      photos.reload();
    }
  }
  const close = () => setModal(null);
  if (!state)
    return (
      <main className="loading">
        <Leaf size={36} />
        <h2>{status === "error" ? "暂时无法载入" : "正在打开你的手记…"}</h2>
        <p>{error}</p>
        {status === "error" && <Button onClick={loadData}>重新载入</Button>}
      </main>
    );
  const s = state,
    d = s.days[date] ?? makeDay(s, date),
    sum = totals(d.entries),
    burn = expenditure(d);
  function updateDay(fn: (d: Day) => Day, baseline = d) {
    for (const op of dayChanges(baseline, fn(baseline)))
      store.enqueue({ kind: "day", date, op });
  }
  function change(op: SettingsOp) {
    store.enqueue({ kind: "settings", op });
  }
  async function deleteEntry(entry: Entry) {
    const jobId = entry.id.match(/^photo-(.+)-\d+$/)?.[1];
    if (jobId) {
      const last =
        d.entries.filter((e) => e.id.startsWith("photo-" + jobId + "-"))
          .length === 1;
      if (
        await confirm({
          title: "删除照片关联食品？",
          body: `将删除「${entry.name}」${last ? "及其原照片" : ""}。`,
          confirmLabel: "删除",
          danger: true,
        })
      )
        await deletePhoto(jobId, entry.id);
      return;
    }
    const at = d.entries.findIndex((e) => e.id === entry.id);
    store.enqueue({ kind: "day", date, op: { remove: [entry.id] } });
    undoToast("已删除「" + entry.name + "」", () =>
      store.enqueue({ kind: "day", date, op: { add: [entry], at } }),
    );
  }
  function addEntries(entries: Entry[], undo = false) {
    const mealTime = recordedMealTime();
    const add = entries.map(e => ({
      ...e, mealGroup: undefined, mealTime, id: crypto.randomUUID(),
    }));
    store.enqueue({ kind: "day", date, op: { add } });
    if (undo)
      undoToast(`已追加 ${add.length} 项`, () =>
        store.enqueue({
          kind: "day",
          date,
          op: { remove: add.map((e) => e.id) },
        }),
      );
  }
  function foodModal(
    meal: Meal,
    entry?: Entry,
    options: { date?: string; take?: Take; onDone?: () => void } = {},
  ) {
    const day = options.date ?? date;
    if (d.complete && entry) {
      setModal(<EntryDetail entry={entry} state={s} />);
      return;
    }
    let replaced = false;
    const actions: KitchenActions = {
      record: (draft, favorite) => {
        // The first record replaces the entry being edited; any further one is a new entry.
        const editing = entry && !replaced;
        replaced = true;
        const keep = editing
          ? {
              ...(entry.note ? { note: entry.note } : {}),
              ...(entry.mealGroup ? { mealGroup: entry.mealGroup } : {}),
              ...(entry.templateKey ? { templateKey: entry.templateKey } : {}),
            }
          : {};
        const after: Entry = {
          // The picture source survives edits that do not choose another library food.
          ...(editing && entry.foodId ? { foodId: entry.foodId } : {}),
          ...draft,
          ...keep,
          mealTime: editing ? entry.mealTime : recordedMealTime(),
          meal,
          id: editing ? entry.id : crypto.randomUUID(),
        };
        store.enqueue({
          kind: "day",
          date: day,
          op: editing
            ? { update: [{ before: entry, after }], addFavorite: favorite }
            : { add: [after], addFavorite: favorite },
        });
      },
      putBatch: (before, after) =>
        store.enqueue({ kind: "batch", op: { type: "put", before, after } }),
      putFood: (before, after) => change({ type: "food.put", before, after }),
      done: (message) => {
        close();
        options.onDone?.();
        if (message) toast.success(message);
      },
    };
    setModal(
      <FoodEditor
        state={s}
        date={day}
        meal={meal}
        entry={entry}
        initialTake={options.take}
        actions={actions}
        onStar={(id, on) => {
          // Read the live library: the dialog's own copy is from when it opened.
          const current = store.get().state?.foods.find((f) => f.id === id);
          if (current) change({ type: "food.put", before: current, after: withStar(current, on) });
        }}
        onSupplement={(jobId) =>
          setModal(
            <SupplementEditor
              jobId={jobId}
              name={entry?.name ?? ""}
              onSaved={() => {
                close();
                photos.reload();
                void store.refreshDay(day, true);
              }}
            />,
          )
        }
      />,
    );
  }
  /** Tries a food out: the same editor, but everything it would write waits in the trial until it is booked. */
  function trialModal(meal: Meal, item?: TrialItem) {
    let editing = item;
    let pending: Pick<TrialItem, "batch" | "foods" | "stars"> = {};
    const actions: KitchenActions = {
      record: (draft, favorite) => {
        const before = editing;
        // As in the journal: the first record replaces the item being edited, any further one is new.
        editing = undefined;
        const foods = [
          ...(before?.foods ?? []),
          ...(pending.foods ?? []),
          ...(favorite ? [{ before: null, after: favorite }] : []),
        ];
        const stars = { ...before?.stars, ...pending.stars };
        const batch = pending.batch ?? before?.batch;
        pending = {};
        void trials.put({
          date,
          entry: {
            ...(before?.entry.foodId ? { foodId: before.entry.foodId } : {}),
            ...draft,
            meal,
            id: before?.entry.id ?? crypto.randomUUID(),
          },
          ...(batch ? { batch } : {}),
          ...(foods.length ? { foods } : {}),
          ...(Object.keys(stars).length ? { stars } : {}),
        });
      },
      putBatch: (_, after) => {
        pending.batch = after;
      },
      putFood: (before, after) => {
        pending.foods = [...(pending.foods ?? []), { before, after }];
      },
      done: (message) => {
        close();
        if (message) toast.success(`已加入${MEALS[meal]}试算`);
      },
      trial: {
        pots: Object.fromEntries(
          trials.items.flatMap((i) => (i.batch ? [[i.batch.id, MEALS[i.entry.meal]]] : [])),
        ),
      },
    };
    setModal(
      <FoodEditor
        state={trials.preview ?? s}
        date={date}
        meal={meal}
        entry={item?.entry}
        actions={actions}
        onStar={(id, on) => {
          pending.stars = { ...pending.stars, [id]: on };
        }}
      />,
    );
  }
  function weightModal(weightDate = date, editing = false) {
    setModal(
      <WeightEditor
        state={s}
        date={weightDate}
        editing={editing}
        onClose={close}
        onSave={(weight) => {
          store.enqueue({
            kind: "weight",
            date: weight.date,
            before: s.weights.find((w) => w.date === weight.date) ?? null,
            after: weight,
          });
          close();
        }}
      />,
    );
  }
  function navigate(id: string) {
    setPage(id);
    if (id === "journal") setDate(today());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const dateNav = (onCalendar?: () => void, expanded = false) => (
    <div className="date-nav">
      <button aria-label="前一天" onClick={() => setDate(addDays(date, -1))}>
        <ChevronLeft size={18} />
      </button>
      {onCalendar ? <button className="open-calendar" aria-expanded={expanded} aria-label={fmt(date) + "，打开月历"} onClick={onCalendar}><CalendarDays size={16}/>{fmt(date)}</button> : <label>
        <CalendarDays size={16} />
        <span>{fmt(date)}</span>
        <input
          aria-label="选择记录日期"
          type="date"
          value={date}
          max={today()}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
      </label>}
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
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="朝夕食记首页">
          <span>
            <Leaf size={24} />
          </span>
          <div>
            朝夕食记<small>FOOD JOURNAL</small>
          </div>
        </Link>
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
            设置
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
                pending: `${count} 项待同步`,
                saving: "同步中",
                error: "尚未保存",
                loading: "载入中",
              }[status]
            }
            <span>日本时间</span>
          </div>
        </header>
        <div className="page-content">
          {page === "journal" && (
            <JournalPage
              pendingDays={pendingDays}
              s={s}
              d={d}
              date={date}
              dateNav={dateNav}
              sum={sum}
              burn={burn}
              setDate={setDate}
              sendingRecognition={sendingRecognition}
              setSendingRecognition={setSendingRecognition}
              updateDay={updateDay}
              change={change}
              photos={photos}
              setModal={setModal}
              foodModal={foodModal}
              trials={trials}
              trialModal={trialModal}
              openExport={() =>
                setModal(
                  <div className="modal-body">
                    <AnalysisExport getAnalysis={() => store.analysisSnapshot()} />
                  </div>,
                )
              }
              deleteEntry={deleteEntry}
              deletePhoto={deletePhoto}
              deleteRide={deleteRide}
              deletingPhoto={deletingPhoto}
              deletingRide={deletingRide}
              setDayComplete={setDayComplete}
              close={close}
              addEntries={addEntries}
              weightModal={weightModal}
              navigate={navigate}
            />
          )}
          {page === "progress" && (
            <Progress
              state={s}
              onWeight={() => weightModal(today())}
              onDelete={(id) => {
                const w = s.weights.find((x) => x.id === id)!;
                store.enqueue({
                  kind: "weight",
                  date: w.date,
                  before: w,
                  after: null,
                });
                undoToast("已删除称重记录", () =>
                  store.enqueue({
                    kind: "weight",
                    date: w.date,
                    before: null,
                    after: w,
                  }),
                );
              }}
              onEdit={(day) => weightModal(day, true)}
            />
          )}
          {page === "daily" && (
            <DailyReports
              state={s}
              date={date}
              dateNav={dateNav()}
              onSelect={setDate}
              loading={!photos.loaded}
              error={photos.listError}
              retry={photos.reload}
              pending={
                photos.jobs.filter((j) => j.status === "pending").length +
                (d.rides ?? []).filter((r) => !r.result).length
              }
            />
          )}
          {page === "reviews" && (
            <Reviews
              state={s}
              ready={status === "saved"}
              onGenerated={loadData}
            />
          )}
          {page === "library" && (
            <FoodLibrary
              state={s}
              change={change}
              batchOp={(op) => store.enqueue({ kind: "batch", op })}
              rejected={rejected}
              dismissRejected={store.dismissRejected}
              reload={loadData}
              resolveRejected={(r) => {
                // Re-enter the take on its original day and meal, starting from what was typed.
                setPage("journal");
                setDate(r.date);
                foodModal(r.entry.meal, undefined, {
                  date: r.date,
                  take: r.entry.take,
                  onDone: () => store.dismissRejected(r.id),
                });
              }}
            />
          )}
          {page === "settings" && (
            <SettingsPanel
              state={s}
              getAnalysis={() => store.analysisSnapshot()}
              onExport={async () => {
                try {
                  download(
                    await store.backup(),
                    `朝夕食记-完整备份-${today()}.json`,
                  );
                } catch (e) {
                  toast.error(String(e));
                }
              }}
              onSetting={change}
              onImport={(incoming) => store.import(incoming)}
              onOpenLibrary={() => navigate("library")}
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
      <Toaster
        position="bottom-center"
        mobileOffset={{ bottom: "calc(78px + env(safe-area-inset-bottom))" }}
        closeButton
      />
      {legacy && <LegacyDraftDialog finish={finishDraft} />}
      {modal && (
        <Modal title="" onClose={close}>
          {modal}
        </Modal>
      )}
    </div>
  );
}
