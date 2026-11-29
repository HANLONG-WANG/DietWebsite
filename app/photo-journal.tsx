"use client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, Check, Clock3, ImagePlus, X } from "lucide-react";
import { MEALS } from "../lib/data";
import type { Meal } from "../lib/types";

type Job = { id: string; meal: Meal; images: string[]; status: "pending" | "done" };
async function preparePhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw Error("无法打开这张照片，请选择可预览的图片或截图。"); });
    const scale = Math.min(1, 2400 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.72, 0.55]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= 3 * 1024 * 1024) return blob;
    }
    throw Error("照片过大，请裁切后重试。");
  } finally { URL.revokeObjectURL(url); }
}
export function useDayPhotos(day: string | null, onRecorded: () => Promise<void>) {
  const [result, setResult] = useState<{ day: string; jobs: Job[] }>();
  const [listError, setListError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const onDone = useRef(onRecorded);
  const lastDone = useRef("");
  onDone.current = onRecorded;
  useEffect(() => {
    if (!day) return;
    let active = true;
    const sync = async () => {
      try {
        const res = await fetch("/api/food-photos?day=" + day, { cache: "no-store" });
        if (!res.ok) throw Error("照片状态读取失败");
        const { jobs }: { jobs: Job[] } = await res.json();
        if (!active) return;
        setResult({ day, jobs });
        const done = jobs.filter(j => j.status === "done").map(j => j.id).join(",");
        if (done && done !== lastDone.current) await onDone.current();
        if (active) { lastDone.current = done; setListError(false); }
      } catch { if (active) setListError(true); }
    };
    void sync();
    const timer = window.setInterval(() => { if (!document.hidden) void sync(); }, 60000);
    window.addEventListener("focus", sync);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", sync); };
  }, [day, refresh]);
  return { jobs: result?.day === day ? result.jobs : [], listError, reload: () => setRefresh(n => n + 1) };
}

export function MealPhotos({ jobs }: { jobs: Job[] }) {
  return jobs.map(job => <div className="meal-photos" key={job.id}>
    <div className="meal-photo-links">{job.images.map((src, i) =>
      <a key={src} href={src} target="_blank" rel="noreferrer">
        <img src={src} loading="lazy" alt={`查看${MEALS[job.meal]}照片 ${i + 1}`} />
      </a>)}</div>
    <span>{job.status === "done" ? <Check size={14} /> : <Clock3 size={14} />}
      {job.status === "done" ? "已入账" : "待识别"}</span>
  </div>);
}

function SelectedPhoto({ file, index, busy, remove }: { file: File; index: number; busy: boolean; remove: () => void }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <div className="selected-photo">
    {src && <img src={src} alt={`待上传照片 ${index + 1}`} />}
    <button type="button" className="photo-remove" disabled={busy} aria-label={`移除照片 ${index + 1}`} onClick={remove}><X size={15} /></button>
  </div>;
}

export function PhotoEditor({ day, meal, onSaved }: { day: string; meal: Meal; onSaved: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const cameraInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  const submissionId = useRef("");
  function select(next: File[]) {
    if (next.length > 4) { setNotice("每组最多 4 张照片，请减少选择数量。"); return; }
    setNotice("");
    submissionId.current = crypto.randomUUID();
    setFiles(next);
  }
  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length) select([...files, ...selected]);
    event.target.value = "";
  }
  async function upload() {
    setBusy(true);
    setNotice("");
    try {
      const form = new FormData();
      form.set("id", submissionId.current);
      form.set("day", day);
      form.set("meal", meal);
      for (const file of files) form.append("photos", await preparePhoto(file), "photo.jpg");
      const res = await fetch("/api/food-photos", { method: "POST", body: form });
      const result = await res.json() as { error?: string };
      if (!res.ok) throw Error(result.error || "照片未能上传，请重试");
      onSaved();
    } catch (err) { setNotice(err instanceof Error ? err.message : "上传失败，请重试"); }
    finally { setBusy(false); }
  }
  return <div className="modal-body photo-editor">
    <p className="eyebrow">{day} · {MEALS[meal]}</p>
    <h2>拍照记录</h2>
    <p className="quiet">食物、包装和营养表可一起记录，每组最多 4 张。识别后会自动记入{MEALS[meal]}。</p>
    <input type="file" hidden accept="image/*" capture="environment" ref={cameraInput} onChange={addPhotos} />
    <input type="file" hidden multiple accept="image/*" ref={libraryInput} onChange={addPhotos} />
    {files.length > 0 && <>
      <div className="photo-selection-head"><strong>已选照片</strong><span>{files.length} / 4</span></div>
      <div className="photo-selection">{files.map((file, i) =>
        <SelectedPhoto key={i} index={i} file={file} busy={busy} remove={() => select(files.filter((_, n) => n !== i))} />)}
      </div>
    </>}
    {files.length < 4 && <div className="photo-sources">
      <button type="button" className="photo-picker" disabled={busy} onClick={() => cameraInput.current?.click()}>
        <Camera size={22} /><strong>{files.length ? "再拍一张" : "拍照"}</strong>
      </button>
      <button type="button" className="photo-picker" disabled={busy} onClick={() => libraryInput.current?.click()}>
        <ImagePlus size={22} /><strong>从相册选择</strong>
      </button>
    </div>}
    {notice && <p className="notice" role="alert">{notice}</p>}
    <button className="primary" disabled={busy || !files.length} onClick={upload}>
      {busy ? "正在上传…" : "上传到" + MEALS[meal]}
    </button>
  </div>;
}
