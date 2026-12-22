"use client";
import { useState } from "react";
import { MonthCalendar } from "./month-calendar";
import { dayLabel } from "./display";
import { toast } from "sonner";
import { EntryPicker, detailsOnly } from "@/components/editors/entry-picker";
import { Plus, ScanLine, Copy, FileArchive } from "lucide-react";
import { today, addDays } from "@/lib/model";
import { Button } from "@/components/ui-kit/primitives";
import { SavedMealPicker } from "@/components/editors/saved-meal-picker";
import { HistoryStrip } from "@/components/journal/week-strip";
import { type JournalProps } from "@/components/journal/journal-props";
import { EnergyCard } from "@/components/journal/energy-card";
import { MealCard } from "@/components/journal/meal-card";
import { NoteCard } from "@/components/journal/note-card";
import { ModePanel } from "@/components/journal/mode-panel";
import { WeightCard } from "@/components/journal/weight-card";
export function JournalPage({
  pendingDays,
  s,
  d,
  date,
  dateNav,
  sum,
  burn,
  setDate,
  sendingRecognition,
  setSendingRecognition,
  updateDay,
  change,
  photos,
  setModal,
  foodModal,
  trials,
  trialModal,
  openExport,
  deleteEntry,
  deletePhoto,
  deleteRide,
  deletingPhoto,
  deletingRide,
  setDayComplete,
  close,
  addEntries,
  weightModal,
  navigate,
}: JournalProps & { pendingDays: string[]; openExport: () => void }) {
  const [calendar, setCalendar] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">A LITTLE BETTER, EVERY DAY</p>
          <h1>{date === today() ? "好好吃饭，慢慢变轻。" : "回看这一天。"}</h1>
          <p>记录真实的生活，让变化有迹可循。</p>
        </div>
        <div className="heading-tools">
          <button className="text-button" onClick={openExport}>
            <FileArchive size={15} /> 导出分析包
          </button>
          {dateNav(() => setCalendar(!calendar), calendar)}
        </div>
      </div>
      <HistoryStrip state={s} date={date} onSelect={setDate} />
      {calendar && (
        <MonthCalendar
          state={s}
          date={date}
          pendingDays={pendingDays}
          onSelect={(d) => {
            setDate(d);
            setCalendar(false);
          }}
        />
      )}
      <EnergyCard
        d={d}
        sum={sum}
        trials={trials}
        burn={burn}
        s={s}
        change={change}
        setModal={setModal}
        close={close}
        deletingPhoto={deletingPhoto}
        pendingPhotos={photos.jobs.filter(j => j.status === "pending").length}
        setDayComplete={setDayComplete}
      />
      <div className="daily-grid">
        <div className="food-column">
          <div className="section-heading meals-heading">
            <div>
              <span className="step">02</span>
              <h2>{dayLabel(date)}吃了什么</h2>
              <span className="tag">{d.entries.length} 项<span className="count-suffix">记录</span></span>
            </div>
            <div className="recognition-actions">
              <Button
                primary
                disabled={sendingRecognition}
                onClick={async () => {
                  setSendingRecognition(true);
                  try {
                    const response = await fetch("/api/recognition-request", {
                      method: "POST",
                    });
                    const result = (await response.json()) as {
                      message: string;
                      error?: string;
                    };
                    if (!response.ok)
                      throw Error(result.error || "识别请求发送失败");
                    toast(result.message);
                  } catch (e) {
                    toast(e instanceof Error ? e.message : "识别请求发送失败");
                  } finally {
                    setSendingRecognition(false);
                  }
                }}
              >
                <ScanLine size={17} />{" "}
                {sendingRecognition ? "发送中…" : "立刻识别"}
              </Button>
              <button
                className="text-button"
                disabled={d.complete}
                onClick={() => {
                  const prev = s.days[addDays(date, -1)];
                  if (!prev?.entries.length) {
                    toast("昨天还没有饮食记录。");
                    return;
                  }
                  setModal(
                    <EntryPicker
                      state={s}
                      entries={prev.entries}
                      existing={d.entries}
                      onSave={(items) => {
                        addEntries(items, true);
                        close();
                      }}
                    />,
                  );
                }}
              >
                <Copy size={14} />
                复制昨天
              </button>
            </div>
          </div>
          <MealCard
            s={s}
            updateDay={updateDay}
            close={close}
            d={d}
            date={date}
            change={change}
            photos={photos}
            setModal={setModal}
            foodModal={foodModal}
            trials={trials}
            trialModal={trialModal}
            deleteEntry={deleteEntry}
            deletePhoto={deletePhoto}
            deletingPhoto={deletingPhoto}
          />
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
                                ...detailsOnly(e),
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
          <NoteCard key={date} d={d} date={date} updateDay={updateDay} />
        </div>
        <aside className="summary-column">
          <ModePanel
            d={d}
            date={date}
            updateDay={updateDay}
            photos={photos}
            setModal={setModal}
            deleteRide={deleteRide}
            deletingRide={deletingRide}
            close={close}
          />
          <WeightCard
            s={s}
            d={d}
            weightModal={weightModal}
            navigate={navigate}
          />
        </aside>
      </div>
    </>
  );
}
