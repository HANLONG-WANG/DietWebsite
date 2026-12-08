"use client";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { Camera, Plus, ChevronRight, X } from "lucide-react";
import { MealPhotos, PhotoEditor } from "@/components/journal/photo-journal";
import { type Meal } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { totals, round } from "@/lib/model";
import { EntryPicker } from "@/components/editors/entry-picker";
import { mealIcons } from "@/components/journal/display";
import { type JournalProps } from "@/components/journal/journal-props";
export function MealCard({
  d,
  date,
  plan,
  updateDay,
  change,
  photos,
  setModal,
  foodModal,
  deleteEntry,
  deletePhoto,
  deletingPhoto,
  close,
  addEntries,
}: Pick<
  JournalProps,
  | "d"
  | "date"
  | "plan"
  | "updateDay"
  | "change"
  | "photos"
  | "setModal"
  | "foodModal"
  | "deleteEntry"
  | "deletePhoto"
  | "deletingPhoto"
  | "close"
  | "addEntries"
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
                  onClick={() => updateDay((x) => ({ ...x, branch: "fish" }))}
                >
                  青花鱼午餐
                </button>
                <button
                  disabled={d.complete}
                  className={d.branch === "pork" ? "selected" : ""}
                  onClick={() => updateDay((x) => ({ ...x, branch: "pork" }))}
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
                      参考 {round(totals(recommended).kcal)} kcal · 蛋白质{" "}
                      {totals(recommended).protein.toFixed(1)} g
                    </span>
                  </>
                ) : (
                  <p>零食、饮料、外食，吃了就记在这里。</p>
                )}
              </div>
            )}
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
              <div>
                {entries.length > 0 && (
                  <button
                    className="text-button muted"
                    onClick={async () => {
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
                )}
                {recommended.length > 0 && (
                  <button
                    className="template-button"
                    disabled={d.complete}
                    onClick={() =>
                      setModal(
                        <EntryPicker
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
    </>
  );
}
