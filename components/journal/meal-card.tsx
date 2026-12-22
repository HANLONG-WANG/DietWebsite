"use client";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { Calculator, Camera, Plus, MoreHorizontal, X } from "lucide-react";
import { MealPhotos, PhotoEditor } from "@/components/journal/photo-journal";
import { MealClock } from "./meal-clock";
import { type Entry, type Meal } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { totals, round } from "@/lib/model";
import { mealIcons } from "@/components/journal/display";
import { EntryComponents } from "@/components/editors/kitchen/components-view";
import { FoodThumb, entryPicture } from "@/components/ui-kit/food-thumb";
import { type JournalProps } from "@/components/journal/journal-props";
import { TrialBlock } from "@/components/journal/trial-block";
export function MealCard({
  s,
  d,
  date,
  close,
  change,
  photos,
  setModal,
  foodModal,
  trials,
  trialModal,
  updateDay,
  deleteEntry,
  deletePhoto,
  deletingPhoto,
}: Pick<
  JournalProps,
  | "s"
  | "d"
  | "date"
  | "close"
  | "change"
  | "photos"
  | "setModal"
  | "foodModal"
  | "trials"
  | "trialModal"
  | "updateDay"
  | "deleteEntry"
  | "deletePhoto"
  | "deletingPhoto"
>) {
  const { prompt } = useDialogs();
  // A picture for an entry without one goes on the library food it came from, so every record of it shows the
  // picture; an entry with no library food keeps it as its own photo, which a completed day no longer takes.
  function coverTarget(entry: Entry): ((cover: string) => void) | undefined {
    const batch = entry.take && s.batches?.find((b) => b.id === entry.take!.batch);
    const food = s.foods.find((f) => f.id === (entry.foodId ?? batch?.recipeId));
    if (food) return (cover) => change({ type: "food.put", before: food, after: { ...food, cover } });
    if (d.complete) return undefined;
    return (cover) =>
      updateDay((day) => ({ ...day, entries: day.entries.map((item) => (item.id === entry.id ? { ...item, cover } : item)) }));
  }
  return (
    <>
      {photos.listError && (
        <button className="text-button" onClick={photos.reload}>
          照片状态读取失败 · 重试
        </button>
      )}
      {(Object.keys(MEALS) as Meal[]).map((meal) => {
        const entries = d.entries.filter((e) => e.meal === meal),
          trial = trials.items.filter((i) => i.entry.meal === meal),
          // A day marked complete shows only what was recorded; its trial cannot be booked.
          after = trial.length && !d.complete ? [...entries, ...trial.map((i) => i.entry)] : null,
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
                  {trial.length
                    ? `${entries.length} 项 · 试算 ${trial.length} 项`
                    : entries.length
                      ? `${entries.length} 项已记录`
                      : "按实际食用记录"}
                </p>
              </div>
              <strong>
                {after ? (
                  <>
                    <span className="trial-before">{round(totals(entries).kcal)} →</span> {round(totals(after).kcal)}
                  </>
                ) : entries.length ? round(totals(entries).kcal) : "—"}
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
            {(after ?? entries).length > 0 && <MealMacros entries={after ?? entries} trial={!!after} />}
            {entries.length > 0 ? (
              <div className="food-list">
                {entries.map((e) => (
                  <div className="food-row" key={e.id}>
                    <FoodThumb name={e.name} picture={entryPicture(e, s, photos.jobs)} onUpload={coverTarget(e)} />
                    <div className="food-info">
                      <button className="food-name" onClick={() => foodModal(meal, e)}>{e.name}</button>
                      <div className="food-meta">
                        <MealClock name={e.name} value={e.mealTime} readOnly={d.complete}
                          onSave={mealTime => updateDay(day => ({ ...day, entries: day.entries.map(item =>
                            item.id === e.id ? { ...item, mealTime } : item) }))} />
                        <small>{Math.round(e.quantity * 100) / 100} {e.unit}{e.basis && ` · ${e.basis}`}</small>
                      </div>
                      {e.note && <small>{e.note}</small>}
                    </div>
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
                    <EntryComponents entry={e} state={s} />
                  </div>
                ))}
              </div>
            ) : null}
            <MealPhotos entries={entries}
              jobs={photos.jobs.filter((job) => job.meal === meal)}
              disabled={d.complete || deletingPhoto}
              onDelete={deletePhoto}
            />
            {trial.length > 0 && (
              <TrialBlock s={s} meal={meal} items={trial} trials={trials} complete={d.complete} edit={(item) => trialModal(meal, item)} />
            )}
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
                <button
                  className="text-button"
                  disabled={d.complete || trials.booking !== null}
                  onClick={() => trialModal(meal)}
                >
                  <Calculator size={16} /> 试算
                </button>
              </div>
            </div>
          </section>
        );
      })}
    </>
  );
}

const macroNames = [
  ["protein", "蛋白质"],
  ["fat", "脂肪"],
  ["carbs", "碳水"],
] as const;

/** Unknown when no entry states the macro; "≥" the known subtotal when some entry lacks it or has only a part. */
function MealMacros({ entries, trial }: { entries: Entry[]; trial: boolean }) {
  const sum = totals(entries);
  return (
    <div className={trial ? "meal-macros after-trial" : "meal-macros"}>
      {macroNames.map(([key, name]) => {
        const partial = entries.some((e) => e[key] === null || e.incomplete?.includes(key));
        return (
          <span key={key} className={key}>
            <small>{name}</small>
            <b>
              {entries.every((e) => e[key] === null) ? "—" : `${partial ? "≥" : ""}${Math.round(sum[key])}`}
              {!entries.every((e) => e[key] === null) && <i>g</i>}
            </b>
          </span>
        );
      })}
    </div>
  );
}
