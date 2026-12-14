"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { prepareOfflineShell } from "./offline-shell";
import { Outbox } from "./outbox";
import { replay, setWeight, type Op, type Pending } from "./journal-queue";
import type { AnalysisSnapshot, Batch, State, Day, DailyReview, Entry, Weight } from "../types";
import type { Conflict, SettingsOp } from "../journal-ops";

type Full = { state: State; pendingDays: string[] };
type Result = {
  day?: Day;
  settings?: Pick<State, "foods" | "meals" | "profile" | "plans">;
  weight?: Weight | null;
  batch?: Batch | null;
  batches?: Batch[];
  days?: Day[];
  conflict?: boolean;
  stock?: { batch: string; name?: string };
  conflicts?: (Conflict | { name: string; retry: SettingsOp })[];
  locked?: boolean;
  error?: string;
};
/** A pantry take the server refused (stock ran out on another device); kept for the user to resolve. */
export type RejectedTake = { id: string; date: string; entry: Entry; error: string; at: string };
type Snapshot = {
  state: State | null;
  pendingDays: string[];
  rejected: RejectedTake[];
  count: number;
  status: string;
  error: string;
};
const initial: Snapshot = {
  state: null,
  pendingDays: [],
  rejected: [],
  count: 0,
  status: "loading",
  error: "",
};
const labels: Record<string, string> = {
  note: "备注",
  mode: "日程",
  branch: "历史记录选项",
  sleep: "睡眠",
  feeling: "身心状态",
  cycling: "骑行",
  workHours: "工作时长",
  extra: "其他活动",
};
function requestFor(item: Op) {
  if (item.kind === "day")
    return ["/api/days?day=" + item.date, "PATCH", item.op] as const;
  if (item.kind === "settings")
    return ["/api/settings", "PATCH", item.op] as const;
  if (item.kind === "batch")
    return ["/api/batches", "PATCH", item.op] as const;
  return [
    "/api/weights?day=" + item.date,
    item.after ? "PUT" : "DELETE",
    { ...item.after, before: item.before },
  ] as const;
}
class JournalStore {
  constructor(private user: string) {}
  private confirmed: Full | null = null;
  private outbox = new Outbox(this.user);
  private version = 0;
  private reads = new Map<string, number>();
  private timer?: ReturnType<typeof setTimeout>;
  private channel?: BroadcastChannel;
  private listeners = new Set<() => void>();
  private active = false;
  private snapshot: Snapshot = initial;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get = () => this.snapshot;
  private queue = () => this.outbox.read();
  private rejectedKey = () => "daily-balance-rejected-takes:" + this.user;
  private readRejected(): RejectedTake[] {
    try {
      return JSON.parse(localStorage.getItem(this.rejectedKey()) ?? "[]");
    } catch {
      return [];
    }
  }
  private writeRejected(list: RejectedTake[]) {
    localStorage.setItem(this.rejectedKey(), JSON.stringify(list));
  }
  dismissRejected = (id: string) => {
    this.writeRejected(this.readRejected().filter((r) => r.id !== id));
    this.emit();
  };
  private emit(error = "") {
    const q = this.queue();
    this.snapshot = {
      state: this.confirmed ? replay({ ...this.confirmed.state, pendingFoodDays: this.confirmed.pendingDays }, q) : null,
      pendingDays: this.confirmed?.pendingDays ?? [],
      rejected: this.readRejected(),
      count: q.length,
      status: !this.confirmed
        ? error
          ? "error"
          : "loading"
        : this.active
          ? "saving"
          : q.length
            ? "pending"
            : "saved",
      error,
    };
    this.listeners.forEach((fn) => fn());
  }
  enqueue = (op: Op) => {
    if (this.outbox.add(op)) {
      // Keep long typing sessions compact, including while offline. New keystrokes
      // are already durable even if another tab holds the send lock.
      void navigator.locks.request(
        "journal-sync:" + this.user,
        { ifAvailable: true },
        (lock) => {
          if (lock) this.outbox.compactUnsent();
        },
      );
    }
    this.emit();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), 600);
  };
  private loadSequence = 0;
  load = async (): Promise<void> => {
    const sequence = ++this.loadSequence;
    const started = this.version;
    try {
      const res = await fetch("/api/state", { cache: "no-store" }),
        value = (await res.json()) as Full & { error?: string };
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          this.confirmed = null;
          this.emit(value.error ?? "请重新登录");
          return;
        }
        throw Error(value.error ?? "无法载入记录");
      }
      if (sequence !== this.loadSequence) return;
      if (started !== this.version) return this.load();
      this.confirmed = value;
      this.version++;
      this.emit();
      void this.cache("write", value);
    } catch (e) {
      if (!this.confirmed) this.confirmed = await this.cache("read");
      this.emit(e instanceof Error ? e.message : String(e));
    }
  };
  // Keep the last confirmed state separately from the synchronous operation queue.
  private async cache(
    mode: "read" | "write",
    value?: Full,
  ): Promise<Full | null> {
    return new Promise((resolve) => {
      const req = indexedDB.open("daily-balance-cache", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("users");
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result,
          tx = db.transaction(
            "users",
            mode === "read" ? "readonly" : "readwrite",
          ),
          s = tx.objectStore("users");
        const result =
          mode === "read" ? s.get(this.user) : s.put(value, this.user);
        tx.oncomplete = () => {
          db.close();
          resolve(mode === "read" ? (result.result ?? null) : null);
        };
        tx.onerror = () => {
          db.close();
          resolve(null);
        };
      };
    });
  }
  refreshDay = async (date: string, pending?: boolean) => {
    const sequence = (this.reads.get(date) ?? 0) + 1,
      version = this.version;
    this.reads.set(date, sequence);
    const res = await fetch("/api/days?day=" + date, { cache: "no-store" });
    if (!res.ok) throw Error("无法刷新当天记录");
    const { day, dailyReviews } = (await res.json()) as {
      day: Day | null;
      dailyReviews: DailyReview[];
    };
    if (
      !this.confirmed ||
      this.version !== version ||
      this.reads.get(date) !== sequence
    )
      return;
    const s = this.confirmed.state;
    if (day) s.days[date] = day;
    else delete s.days[date];
    s.dailyReviews = [
      ...(s.dailyReviews ?? []).filter((r) => r.day !== date),
      ...dailyReviews,
    ];
    if (pending !== undefined)
      this.confirmed.pendingDays = [
        ...this.confirmed.pendingDays.filter((d) => d !== date),
        ...(pending ? [date] : []),
      ];
    this.version++;
    this.emit();
    void this.cache("write", this.confirmed);
  };
  private accept(item: Pending, result: Result) {
    if (!this.confirmed) return;
    const s = this.confirmed.state;
    if (item.kind === "day" && result.day) {
      s.days[item.date] = result.day;
      const f = "addFavorite" in item.op && item.op.addFavorite;
      if (
        f &&
        !result.locked &&
        !result.conflicts?.length &&
        !s.foods.some((x) => x.id === f.id)
      )
        s.foods = [...s.foods, f];
    }
    if (item.kind === "settings" && result.settings)
      Object.assign(s, result.settings);
    if (item.kind === "weight" && "weight" in result)
      setWeight(s, item.date, result.weight ?? null);
    if (item.kind === "batch" && result.days) {
      // A correction returns every day and batch it rewrote.
      for (const d of result.days) s.days[d.date] = d;
      s.batches = (s.batches ?? []).map((b) => result.batches?.find((x) => x.id === b.id) ?? b);
    } else if (item.kind === "batch" && "batch" in result) {
      const id = (item.op.type === "delete" ? item.op.before : item.op.after).id;
      const list = s.batches ?? [],
        next = result.batch;
      s.batches = !next
        ? list.filter((b) => b.id !== id)
        : list.some((b) => b.id === id)
          ? list.map((b) => (b.id === id ? next : b))
          : [...list, next];
    }
    this.version++;
    void this.cache("write", this.confirmed);
  }
  flush = async (keepalive = false) => {
    if (!this.confirmed || !this.queue().length) return;
    await navigator.locks.request("journal-sync:" + this.user, async () => {
      this.active = true;
      this.emit();
      try {
        for (let item = this.queue()[0]; item; item = this.queue()[0]) {
          this.outbox.compact(item, true);
          const [url, method, op] = requestFor(item);
          let res: Response;
          try {
            res = await fetch(url, {
              method,
              keepalive,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(op),
            });
          } catch {
            break;
          }
          if (res.status >= 500) break;
          const result: Result = await res.json();
          if (res.status === 401) {
            toast.error("请重新登录以同步记录", {
              id: "journal-login",
              action: {
                label: "重新登录",
                onClick: () =>
                  location.assign("/signin-with-chatgpt?return_to=/"),
              },
              duration: Infinity,
            });
            break;
          }
          const current = item;
          const content =
            current.kind === "day" && "fields" in current.op
              ? Object.entries(current.op.fields)
                  .map(([k, v]) => (labels[k] ?? k) + "：" + v.after)
                  .join("\n")
              : JSON.stringify(op);
          if (res.status === 403) {
            toast.error(result.error ?? "无权同步记录", {
              id: "journal-forbidden",
              duration: Infinity,
            });
            break;
          }
          if (!res.ok && res.status !== 409) {
            // The server will reject this operation on every retry. Drop it so later
            // edits can still sync, and keep its content visible for re-entry.
            toast.error(result.error ?? "同步请求错误", {
              description: content,
              duration: Infinity,
              action: {
                label: "复制",
                onClick: () => void navigator.clipboard.writeText(content),
              },
            });
            this.outbox.acknowledge(item);
            this.emit();
            continue;
          }
          this.accept(item, result);
          if (result.stock) {
            // Nothing was deducted or recorded. Keep the input until the user resolves it.
            const added = current.kind === "day" && "add" in current.op ? current.op.add : current.kind === "day" && "update" in current.op ? current.op.update.map((u) => u.after) : [];
            this.writeRejected([
              ...this.readRejected(),
              ...added.map((entry) => ({ id: crypto.randomUUID(), date: (current as { date: string }).date, entry, error: result.error ?? "储备余量不足", at: new Date().toISOString() })),
            ]);
            toast.error(result.error ?? "储备余量不足", {
              description: "这条取用没有入账，已保留在「食品库 › 储备」中等待处理。",
              duration: Infinity,
            });
            void this.load();
          } else if (item.kind === "batch" && result.conflict) {
            toast("储备已在其他设备修改，已采用服务器版本", { duration: 8000 });
          } else if (result.locked) {
            toast.error(result.error, {
              description: content,
              duration: Infinity,
              action: {
                label: "复制",
                onClick: () => void navigator.clipboard.writeText(content),
              },
            });
            if (current.kind === "weight")
              void this.refreshDay(current.date).catch((e) =>
                toast.error(String(e)),
              );
          } else if (current.kind === "weight" && res.status === 409) {
            toast("称重已在其他设备修改，已采用服务器版本", {
              description: current.after
                ? `${current.after.kg} kg ${current.after.note}`
                : "删除称重",
              duration: Infinity,
              action: {
                label: "改用我的版本",
                onClick: () =>
                  this.enqueue({
                    ...current,
                    before: result.weight ?? null,
                    after: current.after
                      ? {
                          ...current.after,
                          id: result.weight?.id ?? current.after.id,
                        }
                      : null,
                  }),
              },
            });
          } else
            for (const c of result.conflicts ?? []) {
              const retry = c.retry;
              toast(
                (labels[c.name] ?? c.name) +
                  "已在其他设备修改，已采用服务器版本",
                {
                  duration: Infinity,
                  description:
                    "mine" in c
                      ? typeof c.mine === "string"
                        ? c.mine
                        : JSON.stringify(c.mine)
                      : JSON.stringify(retry),
                  action: {
                    label: "改用我的版本",
                    onClick: () =>
                      this.enqueue(
                        "type" in retry
                          ? { kind: "settings", op: retry }
                          : {
                              kind: "day",
                              date: (current as { date: string }).date,
                              op:
                                "add" in retry
                                  ? {
                                      ...retry,
                                      add: retry.add.map((e) =>
                                        e.id.startsWith("photo-")
                                          ? { ...e, id: crypto.randomUUID() }
                                          : e,
                                      ),
                                    }
                                  : retry,
                            },
                      ),
                  },
                },
              );
            }
          this.outbox.acknowledge(item);
          this.channel?.postMessage({ item, result });
          this.emit();
        }
      } finally {
        this.active = false;
        this.emit();
      }
    });
  };
  start = () => {
    void prepareOfflineShell().catch((e) =>
      console.error("离线页面缓存不可用", e),
    );
    const channel = new BroadcastChannel("daily-balance:" + this.user);
    this.channel = channel;
    channel.onmessage = ({ data }) => {
      if (data.reload) void this.load();
      else {
        this.accept(data.item, data.result);
        this.emit();
      }
    };
    const sync = () =>
      void (this.confirmed
        ? this.flush()
        : this.load().then(() => this.flush()));
    const visibility = () => {
      if (document.hidden) void this.flush(true);
      else sync();
    };
    const storage = (e: StorageEvent) => {
      if (e.key === this.outbox.key) this.emit();
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (this.queue().length) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("storage", storage);
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    window.addEventListener("beforeunload", unload);
    document.addEventListener("visibilitychange", visibility);
    const timer = setInterval(sync, 30000);
    void this.load().then(() => this.flush());
    return () => {
      channel.close();
      clearInterval(timer);
      clearTimeout(this.timer);
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("visibilitychange", visibility);
    };
  };
  private async exportSnapshot<T>(url: string) {
    await this.flush();
    if (this.queue().length) throw Error("仍有待同步记录，请联网后再导出");
    const res = await fetch(url, { cache: "no-store" });
    const body = (await res.json()) as T & { error?: string };
    if (!res.ok) throw Error(body.error ?? "导出失败");
    return body;
  }
  analysisSnapshot() {
    return this.exportSnapshot<AnalysisSnapshot>("/api/state?export=analysis");
  }
  async backup() {
    const body = await this.exportSnapshot<Full>("/api/state");
    return {
      format: "daily-balance-backup",
      version: 2,
      exportedAt: new Date().toISOString(),
      state: body.state,
    };
  }
  async import(state: State) {
    await this.flush();
    if (this.queue().length) throw Error("请先同步待提交的修改");
    const res = await fetch("/api/state/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state }),
    });
    if (!res.ok) throw Error(((await res.json()) as { error: string }).error);
    await this.load();
    this.channel?.postMessage({ reload: true });
  }
}
export function useJournal(user: string) {
  const [store] = useState(() => new JournalStore(user));
  const view = useSyncExternalStore(store.subscribe, store.get, () => initial);
  useEffect(() => store.start(), [store]);
  return { store, ...view };
}
