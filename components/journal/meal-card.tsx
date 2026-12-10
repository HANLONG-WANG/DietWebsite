"use client";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { Camera, Plus, MoreHorizontal, X } from "lucide-react";
import { MealPhotos, PhotoEditor } from "@/components/journal/photo-journal";
import { groupOf, localClock } from "@/lib/meal-time";
import { type Meal } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { totals, round, today } from "@/lib/model";
import { mealIcons } from "@/components/journal/display";
import { type JournalProps } from "@/components/journal/journal-props";
export function MealCard({
  d,
  date,
  close,
  change,
  photos,
  setModal,
  foodModal,
  updateDay,
  deleteEntry,
  deletePhoto,
  deletingPhoto,
}: Pick<
  JournalProps,
  | "d"
  | "date"
  | "close"
  | "change"
  | "photos"
  | "setModal"
  | "foodModal" | "updateDay"
  | "deleteEntry"
  | "deletePhoto"
  | "deletingPhoto"
>) {
  const { prompt } = useDialogs();
  return (
    <>
      {photos.listError && (
        <button className="text-button" onClick={photos.reload}>
          照片状态读取失败 · 重试
        </button>
      )}
      {(Object.keys(MEALS) as Meal[]).map((meal) => {
        const entries = d.entries.filter((e) => e.meal === meal),
          Icon = mealIcons[meal];
        return (
          <section className="meal-card" key={meal}>
            <div className="meal-head">
              <span className={`meal-symbol meal-${meal}`}>
                <Icon size={21} />
              </span>
              <div>
                <h3>{MEALS[meal]}</h3>
                <p>
                  {entries.length
                    ? `${entries.length} 项已记录`
                    : "按实际食用记录"}
                </p>
              </div>
              <strong>
                {entries.length ? round(totals(entries).kcal) : "—"}
                <small> kcal</small>
              </strong>
              <details className="meal-more" hidden={!entries.length}>
                <summary aria-label={MEALS[meal] + "更多操作"}>
                  <MoreHorizontal size={18} />
                </summary>
                <button
                  className="text-button muted"
                  onClick={async (event) => {
                    event.currentTarget
                      .closest("details")
                      ?.removeAttribute("open");
                    const name = await prompt({
                      title: "存为常用餐",
                      label: "这份常用餐叫什么？",
                      defaultValue: `${MEALS[meal]}组合`,
                    });
                    if (name?.trim())
                      change({
                        type: "meal.put",
                        before: null,
                        after: {
                          id: crypto.randomUUID(),
                          name: name.trim(),
                          entries,
                        },
                      });
                  }}
                >
                  存为常用餐
                </button>
              </details>
            </div>
            {entries.length > 0 ? (
              <div className="food-list">
                {Array.from(new Set(entries.map(groupOf))).map((group, index) => {
                  const first = entries.find(e => groupOf(e) === group)!;
                  function setTime(time: string) {
                    updateDay(day => ({ ...day, entries: day.entries.map(e =>
                      e.meal === meal && groupOf(e) === group
                        ? { ...e, mealTime: time ? { time, source: "manual" } : undefined } : e) }));
                  }
                  return <label className="meal-clock" key={group}>
                    {MEALS[meal]}{entries.some(e => groupOf(e) !== group) ? index + 1 : ""}用餐时间
                    <input key={first.mealTime?.time ?? ""} type="time" disabled={d.complete}
                      defaultValue={first.mealTime?.time ?? ""}
                      onBlur={e => { if (e.target.value !== (first.mealTime?.time ?? "")) setTime(e.target.value); }} />
                    {meal === "snack" && !d.complete && date === today() &&
                      <button type="button" className="text-button" onClick={() => setTime(localClock(new Date()))}>刚吃完</button>}
                  </label>;
                })}
                {entries.map((e) => (
                  <div className="food-row" key={e.id}>
                    <button onClick={() => foodModal(meal, e)}>
                      <span>{e.name}</span>{e.mealTime && <small>{e.mealTime.time}</small>}
                      <small>
                        {Math.round(e.quantity * 10) / 10} {e.unit} · {e.basis}
                      </small>
                      {e.note && <small>{e.note}</small>}
                    </button>
                    <span>
                      {round(e.kcal)} <small>kcal</small>
                    </span>
                    <button
                      className="icon-button"
                      aria-label={`删除${e.name}`}
                      disabled={
                        d.complete ||
                        (e.id.startsWith("photo-") &&
                          (deletingPhoto || !photos.loaded || photos.listError))
                      }
                      onClick={() => deleteEntry(e)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            <MealPhotos
              jobs={photos.jobs.filter((job) => job.meal === meal)}
              disabled={d.complete || deletingPhoto}
              onDelete={deletePhoto}
            />
            <div className="meal-actions">
              <div>
                <button
                  className="text-button"
                  disabled={d.complete}
                  onClick={() => foodModal(meal)}
                >
                  <Plus size={16} /> 添加食物
                </button>
                <button
                  className="text-button"
                  disabled={d.complete}
                  onClick={() =>
                    setModal(
                      <PhotoEditor
                        day={date}
                        meal={meal}
                        onSaved={() => {
                          photos.reload();
                          close();
                        }}
                      />,
                    )
                  }
                >
                  <Camera size={16} /> 拍照记录
                </button>
              </div>
            </div>
          </section>
        );
      })}
    </>
  );
}
