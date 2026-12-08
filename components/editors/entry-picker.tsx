"use client";
import { useState } from "react";
import { type Entry } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { round } from "@/lib/model";
import { Button } from "@/components/ui-kit/primitives";
export function EntryPicker({
  entries,
  existing,
  onSave,
}: {
  entries: Entry[];
  existing: Entry[];
  onSave: (e: Entry[]) => void;
}) {
  const [chosen, setChosen] = useState(
    entries.map(e => e.id),
  );
  return (
    <div className="modal-body">
      <h2>复制昨天的饮食</h2>
      <p className="quiet">
        将追加到当天，保留已有 {existing.length} 项。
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
                  return (
                    <label className="checkbox" key={e.id}>
                      <input
                        type="checkbox"
                        checked={chosen.includes(e.id)}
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
        追加所选 {chosen.length} 项
      </Button>
    </div>
  );
}
