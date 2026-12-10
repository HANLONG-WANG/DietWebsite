"use client";
import { useState } from "react";
import { type Day } from "@/lib/types";
import { MODES } from "@/lib/data";
import { round, cyclingEnergy } from "@/lib/model";
import { Button, Field } from "@/components/ui-kit/primitives";
export function ActivityEditor({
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
          <Field label="或填写实际骑行分钟（按日程骑行时长估算）">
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
          当天计入骑行 {round(cyclingEnergy(day).kcal)} kcal（
          {
            { device: "设备活动热量", estimate: "网站物理估值", mixed: "设备与网站估值", incomplete: "有趟次待补，全天暂用日程预设", manual: "手动调整", model: "日程默认" }[
              cyclingEnergy(day).source
            ]
          }
          ）。
          留空时逐趟采用已核实的设备净热量或网站估值。手动值和日程默认值按当天体重折算。
        </p>
        <Button primary>保存活动</Button>
      </form>
    </div>
  );
}
