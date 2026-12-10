"use client";
import { ImageGroup } from "@/components/ui-kit/lightbox";
import { useState } from "react";
import { Plus, ChevronDown, Bike, MoreHorizontal } from "lucide-react";
import { type Day } from "@/lib/types";
export function RideRecords({
  day,
  canAdd,
  canDelete,
  onAdd,
  onDelete,
}: {
  day: Day;
  canAdd: boolean;
  canDelete: boolean;
  onAdd: (expand: () => void) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rides = day.rides ?? [];
  const pending = rides.filter(ride => !ride.result && !ride.deleting).length;
  return (
    <section className="ride-block">
      <div className="ride-heading">
        <h3>
          <button
            className="disclosure-heading"
            aria-expanded={open}
            aria-controls="ride-records"
            onClick={() => setOpen(!open)}
          >
            <Bike size={18} /> 骑行记录 · {rides.length} 趟{pending > 0 && `（${pending} 待识别）`}
            <ChevronDown size={15} className="disclosure-chevron" />
          </button>
        </h3>
        <button
          className="text-button"
          disabled={!canAdd}
          onClick={() => onAdd(() => setOpen(true))}
        >
          <Plus size={15} /> 记录骑行
        </button>
      </div>
      <div id="ride-records" hidden={!open}>
        {rides.length === 0 && <p className="quiet">当天还没有骑行记录。</p>}
        {rides.map((ride, i) => (
          <div className="ride-row" key={ride.id}>
            <div className="ride-heading">
              <strong>第 {i + 1} 次骑行</strong>
              <span className="tag">
                {ride.deleting ? "待删除" : ride.result ? "已识别" : "待识别"}
              </span>
              <details className="ride-actions">
                <summary aria-label={`第 ${i + 1} 趟骑行更多操作`}><MoreHorizontal size={18} /></summary>
                <button type="button" disabled={!canDelete} onClick={event => {
                  event.currentTarget.closest("details")?.removeAttribute("open");
                  void onDelete(ride.id);
                }}>{ride.deleting ? "重试删除骑行" : "删除这次骑行"}</button>
              </details>
            </div>
            {ride.text.length > 500 ? (
              <details>
                <summary>
                  查看骑行原文（{ride.text.length.toLocaleString()} 字符）
                </summary>
                <p>{ride.text}</p>
              </details>
            ) : (
              ride.text && <p>{ride.text}</p>
            )}
            {!ride.deleting && ride.imageCount > 0 && (
              <ImageGroup
                label={`第 ${i + 1} 次骑行截图`}
                images={Array.from(
                  { length: ride.imageCount },
                  (_, j) =>
                    `/api/rides?day=${day.date}&id=${ride.id}&image=${j}`,
                )}
              />
            )}
            {ride.result && (
              <>
                <p>{ride.result.description}</p>
                <p className="quiet">
                  {[
                    [ride.result.training?.departure, "出发"],
                    [ride.result.distanceKm, "km"],
                    [ride.result.minutes, "分钟"],
                    [ride.result.ascentM, "m 爬升"],
                    [ride.result.training?.averageHr, "bpm 平均心率"],
                    [ride.result.training?.temperatureC, "°C"],
                    [ride.result.deviceSource ? ride.result.activeKcal : null, "kcal 设备净消耗（参考）"],
                  ]
                    .filter(([value]) => value != null)
                    .map((pair) => pair.join(" "))
                    .join(" · ")}
                </p>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
