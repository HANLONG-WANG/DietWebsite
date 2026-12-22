"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { undoToast, useDialogs } from "@/components/ui-kit/dialogs";
import { uploadLocalCovers, withStoredCovers } from "@/lib/client/covers";
import type { useJournal } from "@/lib/client/journal-store";
import { useTrialStore } from "@/lib/client/trial-store";
import { MEALS } from "@/lib/data";
import { bookingOps, resolveTrials, trialIssues, withDependents, withTrials, type TrialItem } from "@/lib/trial";
import type { Meal, State } from "@/lib/types";

/** The trial foods of the shown day, and what can be done with them. */
export function useTrials(user: string, store: ReturnType<typeof useJournal>["store"], state: State | null, date: string) {
  const { confirm } = useDialogs();
  const { items: all, change } = useTrialStore(user);
  const [booking, setBooking] = useState<Meal | null>(null);
  const items = useMemo(
    () => (state ? resolveTrials(state, date, all.filter((i) => i.date === date)) : []),
    [state, date, all],
  );
  const preview = useMemo(() => state && withTrials(state, date, items), [state, date, items]);

  /** Adds an item, or replaces the one with the same entry. */
  const put = (item: TrialItem) =>
    change((list) =>
      list.some((i) => i.entry.id === item.entry.id)
        ? list.map((i) => (i.entry.id === item.entry.id ? item : i))
        : [...list, item],
    );

  async function drop(chosen: TrialItem[], message: string) {
    const ids = chosen.map((i) => i.entry.id);
    const gone = withDependents(items, ids);
    const extra = gone.filter((i) => !ids.includes(i.entry.id));
    if (
      extra.length &&
      !(await confirm({
        title: "还有试算取自这一锅",
        body: `${extra.map((i) => `${MEALS[i.entry.meal]}的「${i.entry.name}」`).join("、")}取自要删除的这一锅，将一起删除。`,
        confirmLabel: "一起删除",
        danger: true,
      }))
    )
      return;
    const drops = new Set(gone.map((i) => i.entry.id));
    // Positions are kept so that undo puts every item back where it was.
    let removed: { item: TrialItem; at: number }[] = [];
    await change((list) => {
      removed = list.flatMap((item, at) => (drops.has(item.entry.id) ? [{ item, at }] : []));
      return list.filter((i) => !drops.has(i.entry.id));
    });
    undoToast(message, () =>
      void change((list) => {
        const back = [...list];
        for (const { item, at } of removed)
          if (!back.some((i) => i.entry.id === item.entry.id)) back.splice(at, 0, item);
        return back;
      }),
    );
  }

  async function book(meal: Meal) {
    setBooking(meal);
    try {
      // Judge the stock by the server's latest records; offline, by the last ones this browser has.
      await store.load();
      const fresh = store.get().state;
      if (!fresh) return;
      if (fresh.days[date]?.complete) {
        toast.error("当天已记全，解锁后才能入账");
        return;
      }
      const latest = resolveTrials(fresh, date, all.filter((i) => i.date === date));
      const mine = latest.filter((i) => i.entry.meal === meal);
      const { short, waits } = trialIssues(fresh, date, latest, meal);
      if (waits.length) {
        toast.error(`请先把${waits.map((m) => MEALS[m]).join("、")}的试算入账`);
        return;
      }
      if (Object.keys(short).length) {
        await confirm({
          title: "储备余量不足，还没有入账",
          body: `${[...new Set(Object.values(short))].join("；")}。请修改或删除标红的试算；需要校准时，先到「食品库 › 储备」校准，再回来入账。`,
          confirmLabel: "知道了",
          notice: true,
        });
        return;
      }
      let covers: Map<string, string>;
      try {
        covers = await uploadLocalCovers(mine);
      } catch (e) {
        toast.error("照片上传失败，试算还没有入账", { description: e instanceof Error ? e.message : String(e) });
        return;
      }
      for (const op of bookingOps(fresh, date, withStoredCovers(mine, covers))) store.enqueue(op);
      const booked = new Set(mine.map((i) => i.entry.id));
      // Another meal's trial can refer to a food or pot that now has a stored cover.
      await change((list) => withStoredCovers(list.filter((i) => !booked.has(i.entry.id)), covers));
      toast.success(`${MEALS[meal]}的 ${mine.length} 项试算已入账`);
    } finally {
      setBooking(null);
    }
  }

  return {
    items,
    /** The state with the day's trials added, for choosing the next food and for showing the outcome. */
    preview,
    booking,
    put,
    book,
    issues: (meal: Meal) => trialIssues(state!, date, items, meal),
    remove: (item: TrialItem) => drop([item], `已从试算删除「${item.entry.name}」`),
    clear: (meal: Meal) => drop(items.filter((i) => i.entry.meal === meal), `已清空${MEALS[meal]}试算`),
  };
}
export type Trials = ReturnType<typeof useTrials>;
