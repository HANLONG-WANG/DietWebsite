"use client";
import { dayLabel } from "./display";
import { ChevronDown, Check, Clock3, SlidersHorizontal } from "lucide-react";
import { RideEditor } from "@/components/journal/photo-journal";
import { type Mode } from "@/lib/types";
import { MODES } from "@/lib/data";
import { RideRecords } from "@/components/journal/ride-records";
import { ActivityEditor } from "@/components/editors/activity-editor";
import { icons } from "@/components/journal/display";
import { type JournalProps } from "@/components/journal/journal-props";
export function ModePanel({
  d,
  date,
  updateDay,
  photos,
  setModal,
  deleteRide,
  deletingRide,
  close,
}: Pick<
  JournalProps,
  | "d"
  | "date"
  | "updateDay"
  | "photos"
  | "setModal"
  | "deleteRide"
  | "deletingRide"
  | "close"
>) {
  return (
    <section className="mode-panel" key={date}>
      <details className="schedule-details">
        <summary>
          <h2 className="disclosure-heading">
            <span className="step">01</span>
            {dayLabel(date)}是什么日程？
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
                onClick={() => {
                  if (d.mode === id) return;
                  updateDay((day) => ({
                    ...day,
                    mode: id as Mode,
                    activity: {
                      cycling: null,
                      workHours: null,
                      extra: 0,
                    },
                  }));
                }}
              >
                <Icon size={21} />
                <span>{m.name}</span>
                {d.mode === id && <Check size={14} />}
              </button>
            );
          })}
        </div>
        {d.mode === "yamato" && (
          <label className="work-hours">
            <Clock3 size={16} aria-hidden="true" />
            实际工时
            <input
              key={d.activity.workHours}
              type="number"
              inputMode="decimal"
              min="0"
              max="24"
              step="any"
              placeholder="5"
              disabled={d.complete}
              defaultValue={d.activity.workHours ?? ""}
              onBlur={({ currentTarget: input }) => {
                if (!input.reportValidity()) return;
                const workHours = input.value === "" ? null : input.valueAsNumber;
                if (workHours === d.activity.workHours) return;
                updateDay((day) => ({
                  ...day,
                  activity: { ...day.activity, workHours },
                }));
              }}
            />
            <span>小时</span>
          </label>
        )}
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
        canAdd
        canDelete={!deletingRide}
        onDelete={deleteRide}
        onAdd={(expand) =>
          setModal(
            <RideEditor
              day={date}
              onSaved={() => {
                expand();
                photos.reload();
                close();
              }}
            />,
          )
        }
      />
    </section>
  );
}
