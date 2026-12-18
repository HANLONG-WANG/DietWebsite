"use client";
import { toast } from "sonner";
import { ImageGroup } from "@/components/ui-kit/lightbox";
import { useDialogs } from "@/components/ui-kit/dialogs";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, Check, Clock3, ImagePlus, X } from "lucide-react";
import { MEALS } from "@/lib/data";
import { MealClock } from "./meal-clock";
import { localClock } from "@/lib/meal-time";
import { preparePhoto, selectPhotoFiles, photoClocks } from "@/lib/prepare-photo";
import type { Job as FoodPhotoJob } from "@/lib/food-recognition";
import type { Entry, Meal } from "@/lib/types";

type Job = {
  note: string | null;
  grouping: FoodPhotoJob["grouping"];
  id: string;
  meal: Meal;
  images: string[];
  status: "pending" | "done" | "deleting";
  /** Sent back with new evidence; its entries stay until the new result replaces them. */
  reprocess?: boolean;
};
export function useDayPhotos(
  day: string | null,
  onRecorded: (day: string, pending: boolean) => Promise<void>,
) {
  const [result, setResult] = useState<{ day: string; jobs: Job[] }>();
  const [listError, setListError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const onDone = useRef(onRecorded);
  useEffect(() => {
    onDone.current = onRecorded;
  }, [onRecorded]);
  useEffect(() => {
    if (!day) return;
    let active = true;
    const sync = async () => {
      try {
        const res = await fetch("/api/food-photos?day=" + day, {
          cache: "no-store",
        });
        if (!res.ok) throw Error("照片状态读取失败");
        const { jobs }: { jobs: Job[] } = await res.json();
        if (!active) return;
        setResult({ day, jobs });
        await onDone.current(
          day,
          jobs.some((j) => j.status === "pending"),
        );
        if (active) setListError(false);
      } catch {
        if (active) setListError(true);
      }
    };
    void sync();
    const timer = window.setInterval(() => {
      if (!document.hidden) void sync();
    }, 60000);
    window.addEventListener("focus", sync);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", sync);
    };
  }, [day, refresh]);
  return {
    jobs: result?.day === day ? result.jobs : [],
    loaded: result?.day === day,
    listError,
    reload: () => setRefresh((n) => n + 1),
  };
}

export function MealPhotos({
  jobs, entries,
  disabled,
  onDelete,
}: {
  jobs: Job[];
  entries: Entry[];
  disabled: boolean;
  onDelete: (id: string) => void;
}) {
  const { confirm } = useDialogs();
  return jobs.map((job, index) => {
    const names = entries.filter(e => e.id.startsWith(`photo-${job.id}-`)).map(e => e.name);
    // Once recognized, the photos show beside the entries they produced; deleting the last entry removes the job.
    if (job.status === "done" && names.length) return null;
    const label = names.join("、") || (job.grouping === "legacy" ? "整餐照片" : `食品 ${index + 1}`);
    return (
      <div className="meal-photos" key={job.id}>
        <div className="photo-caption">
          <strong>{label}</strong>
          {job.status === "pending" && !job.reprocess && job.note && <p>{job.note}</p>}
        </div>
        <ImageGroup images={job.images} label={MEALS[job.meal] + "照片"} />
        <span>
          {job.status === "done" ? <Check size={14} /> : <Clock3 size={14} />}
          {job.status === "done"
            ? "已入账"
            : job.status === "pending"
              ? job.reprocess ? "重新识别中" : "待识别"
              : "照片待清理"}
        </span>
        <button
          className="text-button"
          disabled={disabled}
          onClick={async () => {
            const target =
              job.grouping === "food"
                ? `「${label}」及其照片`
                : `「${label}」的照片及其关联的全部饮食记录`;
            if (
              !(await confirm({
                title: "删除食品照片？",
                body: `将删除${target}。`,
                danger: true,
                confirmLabel: "删除",
              }))
            )
              return;
            onDelete(job.id);
          }}
          aria-label={`删除${label}`}
        >
          {job.status === "deleting" ? "重试删除" : "删除"}
        </button>
      </div>
    );
  });
}

function SelectedPhoto({
  file,
  index,
  busy,
  remove,
}: {
  file: File;
  index: number;
  busy: boolean;
  remove: () => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    image.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="selected-photo">
      <img ref={image} alt={`待上传照片 ${index + 1}`} />
      <button
        type="button"
        className="photo-remove"
        disabled={busy}
        aria-label={`移除照片 ${index + 1}`}
        onClick={remove}
      >
        <X size={15} />
      </button>
    </div>
  );
}

export function PhotoPicker({
  readMealTime = false,
  files,
  disabled,
  preparing,
  onPreparing,
  onChange,
}: {
  files: File[];
  disabled: boolean;
  preparing: boolean;
  onPreparing: (value: boolean) => void;
  onChange: (files: File[]) => void;
  readMealTime?: boolean;
}) {
  const busy = disabled || preparing;
  const cameraInput = useRef<HTMLInputElement>(null),
    libraryInput = useRef<HTMLInputElement>(null);
  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = selectPhotoFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
    if (!selected.length) return;
    onPreparing(true);
    const ready = [...files],
      errors: string[] = [];
    try {
      for (const file of selected) {
        try {
          ready.push(await preparePhoto(file, readMealTime));
        } catch (error) {
          errors.push(
            `${file.name}：${error instanceof Error ? error.message : "图片解码失败"}`,
          );
        }
      }
      onChange(ready);
      if (errors.length) toast.error(errors.join(" · "));
    } finally {
      onPreparing(false);
    }
  }
  return (
    <>
      <input
        type="file"
        hidden
        disabled={busy}
        accept="image/*"
        capture="environment"
        ref={cameraInput}
        onChange={addPhotos}
      />
      <input
        type="file"
        hidden
        disabled={busy}
        multiple
        accept="image/*,.heic,.heif,.mov,.mp4"
        ref={libraryInput}
        onChange={addPhotos}
      />
      {preparing && (
        <p className="quiet" role="status">
          正在处理照片…
        </p>
      )}
      {files.length > 0 && (
        <>
          <div className="photo-selection-head">
            <strong>已选照片</strong>
            <span>{files.length} 张</span>
          </div>
          <div className="photo-selection">
            {files.map((file, i) => (
              <SelectedPhoto
                key={i}
                index={i}
                file={file}
                busy={busy}
                remove={() => onChange(files.filter((_, n) => n !== i))}
              />
            ))}
          </div>
        </>
      )}
      <div className="photo-sources">
        <button
          type="button"
          className="photo-picker"
          disabled={busy}
          onClick={() => cameraInput.current?.click()}
        >
          <Camera size={22} />
          <strong>{files.length ? "再拍一张" : "拍照"}</strong>
        </button>
        <button
          type="button"
          className="photo-picker"
          disabled={busy}
          onClick={() => libraryInput.current?.click()}
        >
          <ImagePlus size={22} />
          <strong>从相册选择</strong>
        </button>
      </div>
    </>
  );
}

async function postForm(path: string, form: FormData) {
  const res = await fetch(path, { method: "POST", body: form });
  if (!res.ok) {
    const result = (await res.json().catch(() => ({}))) as { error?: string };
    throw Error(result.error || `上传失败（${res.status}），请重试`);
  }
  return res;
}

// Retain an acknowledged batch across retries while its files are still selected.
const staged = new WeakMap<
  File,
  { id: string; files: File[]; set: string; time: number }
>();
export async function uploadFiles(
  path: string,
  fields: Record<string, string>,
  files: File[],
  progress: (s: string) => void,
) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  if (files.length <= 3) {
    for (const file of files) form.append("photos", file, "photo.jpg");
  } else {
    for (let i = 0; i < files.length; i += 3) {
      const batch = files.slice(i, i + 3);
      progress(
        `正在上传第 ${i + 1}–${i + batch.length} 张，共 ${files.length} 张…`,
      );
      let cached = staged.get(batch[0]);
      if (
        !cached ||
        cached.id !== fields.id ||
        Date.now() - cached.time >= 23 * 3600000 ||
        cached.files.length !== batch.length ||
        !batch.every((f, j) => cached!.files[j] === f)
      ) {
        const part = new FormData();
        part.set("id", fields.id);
        part.set("kind", path.split("/").at(-1)!);
        for (const file of batch) part.append("photos", file, "photo.jpg");
        const { set } = (await (
          await postForm("/api/photo-batches", part)
        ).json()) as { set: string };
        cached = { id: fields.id, files: batch, set, time: Date.now() };
        staged.set(batch[0], cached);
      }
      form.append("batch", cached.set);
    }
  }
  progress("正在保存记录…");
  await postForm(path, form);
}
const newFood = () => ({
  id: crypto.randomUUID(),
  files: [] as File[],
  note: "",
  chosenTime: undefined as string | undefined,
  split: false,
  saved: false,
  preparing: false,
});
export function PhotoEditor({
  day,
  meal,
  onSaved,
}: {
  day: string;
  meal: Meal;
  onSaved: () => void;
}) {
  const { confirm } = useDialogs();
  const [foods, setFoods] = useState(() => [newFood()]);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  function edit(id: string, changes: Partial<ReturnType<typeof newFood>>) {
    setFoods((items) =>
      items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }
  const firstUpload = useRef<string | null>(null);
  const [groupId] = useState(() => crypto.randomUUID());
  async function upload() {
    setBusy(true);
    setNotice("");
    try {
      firstUpload.current ??= localClock(new Date());
      for (const item of foods.filter((f) => !f.saved)) {
        const cameraTime = item.files.map(file => photoClocks.get(file)).find(Boolean);
        const time = item.chosenTime || cameraTime || firstUpload.current;
        const source = item.chosenTime ? "manual" : cameraTime ? "exif" : "upload";
        await uploadFiles(
          "/api/food-photos",
          { id: item.id, day, meal, note: item.note, grouping: item.split ? "split" : "food", time, timeSource: source, mealGroup: groupId + "-" + time },
          item.files,
          setNotice,
        );
        edit(item.id, { saved: true });
      }
      onSaved();
    } catch (e) {
      setNotice("");
      toast.error(e instanceof Error ? e.message : "上传失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-body photo-editor">
      <p className="eyebrow">
        {day} · {MEALS[meal]}
      </p>
      <h2>拍照记录</h2>
      <p className="quiet">
        每项可上传一张或多张照片，AI 会结合这一项的所有照片和备注识别。
      </p>
      {foods.map((item, i) => {
        const cameraTime = item.files.map(file => photoClocks.get(file)).find(Boolean);
        return (
          <fieldset
            key={item.id}
            className="food-group"
            disabled={busy || item.saved}
          >
            <legend>
              食品 {i + 1}
              <MealClock name={`食品 ${i + 1}`} readOnly={busy || item.saved}
                value={item.chosenTime ? { time: item.chosenTime, source: "manual" } :
                  cameraTime ? { time: cameraTime, source: "exif" } : undefined}
                fallback="无拍摄时间，保存时取上传时刻" onSave={value => edit(item.id, { chosenTime: value?.time })} />
              {item.saved && " · 已上传"}
            </legend>
            <PhotoPicker
              readMealTime
              files={item.files}
              disabled={busy || item.saved}
              preparing={item.preparing}
              onPreparing={(preparing) => edit(item.id, { preparing })}
              onChange={(files) => edit(item.id, { files })}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={item.split}
                onChange={(e) => edit(item.id, { split: e.target.checked })}
              />
              按食物分别记录
            </label>
            <label className="field">
              <span>备注（选填）</span>
              <textarea
                rows={2}
                maxLength={1000}
                placeholder="例如：只吃了半包"
                value={item.note}
                onChange={(e) => edit(item.id, { note: e.target.value })}
              />
            </label>
            {foods.length > 1 && !item.saved && (
              <button
                className="text-button"
                onClick={async () => {
                  if (
                    await confirm({
                      title: "移除尚未提交的食品？",
                      body: `食品 ${i + 1} 及所选照片将从本次上传中移除。`,
                      confirmLabel: "移除",
                      danger: true,
                    })
                  )
                    setFoods((items) => items.filter((f) => f.id !== item.id));
                }}
              >
                移除本项
              </button>
            )}
          </fieldset>
        );
      })}
      <button
        className="button"
        disabled={busy}
        onClick={() => setFoods((items) => [...items, newFood()])}
      >
        ＋ 添加食品
      </button>
      {notice && (
        <p className="quiet" role="status">
          {notice}
        </p>
      )}
      <button
        className="primary"
        disabled={busy || foods.some((f) => f.preparing || !f.files.length)}
        onClick={upload}
      >
        {busy ? "正在上传…" : `提交到${MEALS[meal]} · ${foods.length} 组照片`}
      </button>
    </div>
  );
}

export function RideEditor({
  day,
  onSaved,
}: {
  day: string;
  onSaved: () => void;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [preparing, setPreparing] = useState(false);
  const [files, setFiles] = useState<File[]>([]),
    [text, setText] = useState("");
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  async function upload() {
    setBusy(true);
    setNotice("");
    try {
      await uploadFiles("/api/rides", { day, id, text }, files, setNotice);
      onSaved();
    } catch (e) {
      setNotice("");
      toast.error(e instanceof Error ? e.message : "上传失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-body photo-editor">
      <p className="eyebrow">{day}</p>
      <h2>记录一次骑行</h2>
      <p className="quiet">
        上传这趟骑行的截图，或用文字记下距离、时长和感受。
      </p>
      <PhotoPicker
        files={files}
        disabled={busy}
        preparing={preparing}
        onPreparing={setPreparing}
        onChange={setFiles}
      />
      <label className="field">
        <span>骑行记录</span>
        <textarea
          rows={5}
          disabled={busy}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="例如：下班骑了 18 公里，用时 55 分钟"
        />
      </label>
      {notice && (
        <p className="quiet" role="status">
          {notice}
        </p>
      )}
      <button
        className="primary"
        disabled={busy || preparing || (!text.trim() && !files.length)}
        onClick={upload}
      >
        {busy ? "正在上传…" : "保存骑行记录"}
      </button>
    </div>
  );
}

/** Adds photos, links or text to a recognized food and sends it back for recognition. */
export function SupplementEditor({
  jobId,
  name,
  onSaved,
}: {
  jobId: string;
  name: string;
  onSaved: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit() {
    setBusy(true);
    try {
      await uploadFiles("/api/food-photos", { id: jobId, supplement: jobId, note }, files, setNotice);
      toast.success("已提交补充资料，识别后会更新原来的记录");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "提交失败，请重试");
    } finally {
      setBusy(false);
      setNotice("");
    }
  }
  return (
    <div className="modal-body photo-editor">
      <p className="eyebrow">重新识别</p>
      <h2>为「{name}」补充资料</h2>
      <p className="quiet">
        可以追加包装、配料表、营养成分表的照片，或写下链接和说明。AI 会合看原有和新增的全部资料，原地更新这条记录，不会重复入账；你修正过的食材会保留。
      </p>
      <PhotoPicker files={files} disabled={busy} preparing={preparing} onPreparing={setPreparing} onChange={setFiles} />
      <label className="field">
        <span>补充说明或链接（选填）</span>
        <textarea
          rows={3}
          maxLength={1000}
          placeholder="例如：官网营养信息 https://… ／ 酱汁只用了一半"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {notice && (
        <p className="quiet" role="status">
          {notice}
        </p>
      )}
      <button className="primary" disabled={busy || preparing || (!files.length && !note.trim())} onClick={submit}>
        {busy ? "正在提交…" : "提交并重新识别"}
      </button>
    </div>
  );
}
