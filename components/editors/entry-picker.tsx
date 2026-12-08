"use client";
import { useState } from "react";
import { type Entry } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { round } from "@/lib/model";
import { Button } from "@/components/ui-kit/primitives";
export function EntryPicker({
  entries,
  existing,
  copy = false,
  onSave,
}: {
  entries: Entry[];
  existing: Entry[];
  copy?: boolean;
  onSave: (e: Entry[]) => void;
}) {
  const [chosen, setChosen] = useState(
    entries
      .filter(
        (e) => copy || !existing.some((x) => x.templateKey === e.templateKey),
      )
      .map((e) => e.id),
  );
  return (
    <div className="modal-body">
      <h2>{copy ? "复制昨天的饮食" : "这餐实际吃了什么？"}</h2>
      <p className="quiet">
        {copy
          ? `将追加到当天，现有 ${existing.length} 项保留`
          : "只勾选吃过的。加入后可点击食物修改份量或替换。"}
      </p>
      <div className="template-checks">
        {(Object.keys(MEALS) as Entry["meal"][])
          .filter((m) => entries.some((e) => e.meal === m))
          .map((m) => (
            <div key={m}>
              <h3>{MEALS[m]}</h3>
              {entries
                .filter((e) => e.meal === m)
                .map((e) => {
                  const added =
                    !copy &&
                    existing.some((x) => x.templateKey === e.templateKey);
                  return (
                    <label className="checkbox" key={e.id}>
                      <input
                        type="checkbox"
                        checked={chosen.includes(e.id)}
                        disabled={added}
                        onChange={(ev) =>
                          setChosen(
                            ev.target.checked
                              ? [...chosen, e.id]
                              : chosen.filter((id) => id !== e.id),
                          )
                        }
                      />
                      <span>
                        {e.name}
                        <small>
                          {e.quantity} {e.unit} · {round(e.kcal)} kcal{" "}
                          {added ? "· 已记录" : ""}
                        </small>
                      </span>
                    </label>
                  );
                })}
            </div>
          ))}
      </div>
      <Button
        primary
        disabled={!chosen.length}
        onClick={() => onSave(entries.filter((e) => chosen.includes(e.id)))}
      >
        {copy ? "追加所选" : "确认记录"} {chosen.length} 项
      </Button>
    </div>
  );
}
