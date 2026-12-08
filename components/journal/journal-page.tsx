"use client";
import { useState } from "react";
import { MonthCalendar } from "./month-calendar";
import { dayLabel } from "./display";
import { toast } from "sonner";
import { EntryPicker } from "@/components/editors/entry-picker";
import { Plus, ArrowUpRight, Copy, BookOpen } from "lucide-react";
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
  plan,
  planTotal,
  setDate,
  sendingRecognition,
  setSendingRecognition,
  updateDay,
  change,
  photos,
  setModal,
  foodModal,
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
}: JournalProps & { pendingDays: string[] }) {
  const [calendar, setCalendar] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">A LITTLE BETTER, EVERY DAY</p>
          <h1>{date === today() ? "好好吃饭，慢慢变轻。" : "回看这一天。"}</h1>
          <p>记录真实的生活，让变化有迹可循。</p>
        </div>
        {dateNav}
      </div>
      <div className="journal-tools">
        <Button aria-expanded={calendar} onClick={() => setCalendar(!calendar)}>
          月历
        </Button>
        {date !== today() && (
          <Button onClick={() => setDate(today())}>回到今天</Button>
        )}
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
        burn={burn}
        planTotal={planTotal}
        deletingPhoto={deletingPhoto}
        setDayComplete={setDayComplete}
      />
      <div className="daily-grid">
        <div className="food-column">
          <div className="section-heading meals-heading">
            <div>
              <span className="step">02</span>
              <h2>{dayLabel(date)}吃了什么</h2>
              <span className="tag">{d.entries.length} 项记录</span>
            </div>
            <button
              className="text-button"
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
              {sendingRecognition ? "发送中…" : "立刻识别"}
            </button>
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
                    copy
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
          <MealCard
            d={d}
            date={date}
            plan={plan}
            updateDay={updateDay}
            change={change}
            photos={photos}
            setModal={setModal}
            foodModal={foodModal}
            deleteEntry={deleteEntry}
            deletePhoto={deletePhoto}
            deletingPhoto={deletingPhoto}
            close={close}
            addEntries={addEntries}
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
                        PDF 缺口目标：骑车上学 1,212；上学＋上班 1,890；乘车上学
                        990；Yamato 1,073
                        kcal。它们是计划目标，不等于实际摄入与消耗的差额。
                      </p>
                      <p>
                        静息消耗采用 Mifflin–St Jeor
                        公式；活动估值随体重比例更新。“休息／其他”初始活动为 250
                        kcal，是可修改的起始假设。
                      </p>
                      <p>
                        四种模式的原始总消耗约为 2,850／3,950／2,450／2,650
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
  );
}
