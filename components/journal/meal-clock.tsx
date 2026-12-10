"use client";
import { useState } from "react";
import { Clock3 } from "lucide-react";
import { Button, Field, Modal } from "@/components/ui-kit/primitives";
import type { MealTime } from "@/lib/types";

const sources = { manual: "手动设置", recorded: "首次保存时间", exif: "拍摄时间", upload: "上传时间（照片无拍摄时间）" };

export function MealClock({ name, value, onSave, readOnly = false, fallback = "未记录时间" }: {
  name: string; value?: MealTime; onSave: (value?: MealTime) => void; readOnly?: boolean; fallback?: string;
}) {
  const [open, setOpen] = useState(false);
  const label = `${name}的用餐时间`;
  const source = value ? sources[value.source] : fallback;
  return <>
    <button type="button" className="food-clock" aria-label={label + "，" + (value?.time ?? source)}
      title={source} onClick={() => setOpen(true)}>
      <Clock3 aria-hidden="true" size={15} />{value?.time}
    </button>
    {open && <Modal title={label} onClose={() => setOpen(false)}>
      <form className="modal-body" onSubmit={event => {
        event.preventDefault();
        const time = String(new FormData(event.currentTarget).get("time") ?? "");
        if (!readOnly && time !== (value?.time ?? "")) onSave(time ? { time, source: "manual" } : undefined);
        setOpen(false);
      }}>
        <h2>{name}</h2>
        <Field label="用餐时间"><input type="time" name="time" defaultValue={value?.time} disabled={readOnly} /></Field>
        <p className="quiet">{source}</p>
        <Button primary>{readOnly ? "关闭" : "保存时间"}</Button>
      </form>
    </Modal>}
  </>;
}
