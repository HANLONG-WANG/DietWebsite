"use client";
import { useDialogs, undoToast } from "@/components/ui-kit/dialogs";
import { toast } from "sonner";
import type { SettingsOp } from "@/lib/journal-ops";
import { useRef, useState } from "react";
import { X, Trash2, Download, Upload, ShieldCheck, LogOut } from "lucide-react";
import { type State, type Food, type Mode } from "@/lib/types";
import { MODES } from "@/lib/data";
import { today, round } from "@/lib/model";
import { PlanSettings } from "@/components/editors/deficit-plan";
import { backupSchema } from "@/lib/validation";
import { Button, Field } from "@/components/ui-kit/primitives";
export function SettingsPanel({
  state: s,
  onExport,
  onSetting,
  onImport,
  onEditFood,
}: {
  state: State;
  onExport: () => Promise<void>;
  onSetting: (op: SettingsOp) => void;
  onImport: (s: State) => Promise<void>;
  onEditFood: (f: Food) => void;
}) {
  const { confirm } = useDialogs();
  type ProfileField = Exclude<keyof State["profile"], "schedule">;
  const [draft, setDraft] = useState<
    Partial<
      Record<
        ProfileField,
        { before: string | number | boolean; value: string | boolean }
      >
    >
  >({});
  function input(key: ProfileField) {
    return {
      name: key,
      value: String(draft[key]?.value ?? s.profile[key]),
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
      ) => {
        const value = e.target.value;
        setDraft((prev) => ({
          ...prev,
          [key]: { before: prev[key]?.before ?? s.profile[key], value },
        }));
      },
    };
  }
  const file = useRef<HTMLInputElement>(null);
  async function importFile(f: File) {
    try {
      const parsed = backupSchema.parse(JSON.parse(await f.text()));
      if (
        await confirm({
          title: "导入备份？",
          body: "导入会用备份替换当前所有记录。建议先导出当前备份。",
          danger: true,
          confirmLabel: "导入",
        })
      ) {
        await onImport(parsed.state);
        toast("导入成功。");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "导入失败");
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">MAKE IT YOURS</p>
          <h1>适合你的，才容易坚持。</h1>
          <p>个人资料、每周安排与常用食物。</p>
        </div>
      </div>
      <PlanSettings state={s} save={onSetting} />
      <div className="two-columns settings-grid">
        <section className="card">
          <h2>身体与目标</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields: Extract<SettingsOp, { type: "profile" }>["fields"] =
                {};
              for (const [key, { before, value }] of Object.entries(draft)) {
                const after =
                  typeof before === "number" ? Number(value) : value;
                if (before !== after)
                  Reflect.set(fields, key, { before, after });
              }
              if (Object.keys(fields).length)
                onSetting({ type: "profile", fields });
              setDraft({});
              toast("个人设置已更新。历史记录的消耗依据保持不变。");
            }}
          >
            <div className="form-grid">
              <Field label="身高（cm）">
                <input
                  {...input("height")}
                  type="number"
                  min="100"
                  max="250"
                  step="0.1"
                  required
                />
              </Field>
              <Field label="年龄">
                <input
                  {...input("age")}
                  type="number"
                  min="18"
                  max="120"
                  required
                />
              </Field>
              <Field label="公式使用的性别">
                <select {...input("sex")}>
                  <option value="male">男性</option>
                  <option value="female">女性</option>
                </select>
              </Field>
              <Field label="起始体重（kg）">
                <input
                  {...input("initialWeight")}
                  type="number"
                  min="30"
                  max="400"
                  step="0.1"
                  required
                />
              </Field>
              <Field label="起始日期">
                <input
                  {...input("startDate")}
                  type="date"
                  max={today()}
                  required
                />
              </Field>
              <Field label="目标低于（kg）">
                <input
                  {...input("target")}
                  type="number"
                  min="30"
                  max="300"
                  step="0.1"
                  required
                />
              </Field>
            </div>
            <label className="checkbox">
              <input
                name="calibration"
                type="checkbox"
                checked={Boolean(
                  draft.calibration?.value ?? s.profile.calibration,
                )}
                onChange={(e) => {
                  const value = e.target.checked;
                  setDraft((prev) => ({
                    ...prev,
                    calibration: {
                      before: prev.calibration?.before ?? s.profile.calibration,
                      value,
                    },
                  }));
                }}
              />
              记录充足后保守校准消耗估计
            </label>
            <Button primary>保存个人设置</Button>
          </form>
        </section>
        <section className="card">
          <h2>默认一周安排</h2>
          <p className="quiet">
            用于新日记的活动消耗估算。每天可按实际活动调整。
          </p>
          <div className="schedule">
            {s.profile.schedule.map((mode, i) => (
              <Field
                key={i}
                label={`周${["一", "二", "三", "四", "五", "六", "日"][i]}`}
              >
                <select
                  value={mode}
                  onChange={(e) =>
                    onSetting({
                      type: "schedule",
                      index: i,
                      before: mode,
                      after: e.target.value as Mode,
                    })
                  }
                >
                  {Object.entries(MODES).map(([id, m]) => (
                    <option key={id} value={id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
        </section>
      </div>
      <section className="card">
        <div className="section-heading">
          <h2>我的常用食品</h2>
          <span className="quiet">更新食品不会改变过去的饮食记录</span>
        </div>
        {!s.foods.length ? (
          <p className="quiet">
            添加食物时勾选「另存为常用食品」，下次可以直接选择。
          </p>
        ) : (
          <div className="settings-foods">
            {s.foods.map((f) => (
              <div key={f.id}>
                <button className="text-button" onClick={() => onEditFood(f)}>
                  {f.name}{" "}
                  <small>
                    {f.quantity} {f.unit} · {round(f.kcal)} kcal
                  </small>
                </button>
                <button
                  className="icon-button"
                  aria-label={`删除常用食品 ${f.name}`}
                  onClick={() => {
                    onSetting({ type: "food.delete", before: f });
                    undoToast("已移除常用食品", () =>
                      onSetting({ type: "food.put", before: null, after: f }),
                    );
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
        {s.meals.length > 0 && (
          <>
            <h3 className="saved-meals-heading">常用餐组合</h3>
            <div className="chips">
              {s.meals.map((m) => (
                <Button
                  key={m.id}
                  onClick={() => {
                    onSetting({ type: "meal.delete", before: m });
                    undoToast("已移除常用餐", () =>
                      onSetting({ type: "meal.put", before: null, after: m }),
                    );
                  }}
                >
                  {m.name}
                  <X size={14} />
                </Button>
              ))}
            </div>
          </>
        )}
      </section>
      <div className="two-columns">
        <section className="card">
          <h2>带走你的记录</h2>
          <p>
            备份包含已入账的饮食、体重、骑行文字与识别结果、个人设置和日／周报。照片原件与食品识别队列保存在本站。
          </p>
          <div className="chips">
            <Button onClick={onExport}>
              <Download size={16} />
              导出备份
            </Button>
            <Button onClick={() => file.current?.click()}>
              <Upload size={16} />
              导入备份
            </Button>
          </div>
          <input
            ref={file}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => {
              if (e.target.files?.[0]) importFile(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </section>
        <section className="card">
          <div className="section-heading">
            <h2>只属于你的空间</h2>
            <ShieldCheck size={21} />
          </div>
          <p>
            由 ChatGPT
            登录和仅所有者访问策略保护。饮食、骑行、体重与报告保存在服务端，使用同一账号可跨设备查看。
          </p>
          <p className="quiet">
            日期、记录和周报均按日本时间。AI
            周报回顾上周一至周日，保留历史版本；补录后可重新生成统计小结。
          </p>
          <a
            className="text-button"
            href="/signout-with-chatgpt?return_to=/"
            target="_top"
          >
            <LogOut size={16} />
            退出登录
          </a>
        </section>
      </div>
    </>
  );
}
