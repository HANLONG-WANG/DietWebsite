"use client";
import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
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
export function PhotoJournal({ day, onRecorded }: { day: string; onRecorded: () => Promise<void> }) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", timeZone: "Asia/Tokyo" }).format(new Date()));
  const [meal, setMeal] = useState<Meal>(hour < 10 ? "breakfast" : hour < 15 ? "lunch" : hour < 21 ? "dinner" : "snack");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [listError, setListError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const submissionId = useRef("");
  const onDone = useRef(onRecorded);
  onDone.current = onRecorded;
  const [refresh, setRefresh] = useState(0);
  const lastDone = useRef("");
  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const res = await fetch("/api/food-photos?day=" + day, { cache: "no-store" });
        if (!res.ok) throw Error("照片状态读取失败");
        const data: { jobs: Job[] } = await res.json();
        if (!active) return;
        setJobs(data.jobs);
        const done = data.jobs.filter(j => j.status === "done").map(j => j.id).join(",");
        if (done && done !== lastDone.current) await onDone.current();
        if (active) { lastDone.current = done; setListError(""); }
      } catch { if (active) setListError("暂时无法刷新照片记录"); }
    };
    void sync();
    const timer = window.setInterval(() => { if (!document.hidden) void sync(); }, 60000);
    window.addEventListener("focus", sync);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", sync); };
  }, [day, refresh]);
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
      setFiles([]);
      if (input.current) input.current.value = "";
      setNotice("照片已保存，等待识别。结果会自动记入这餐。");
      setRefresh(n => n + 1);
    } catch (err) { setNotice(err instanceof Error ? err.message : "上传失败，请重试"); }
    finally { setBusy(false); }
  }
  return <section className="meal-card photo-journal">
    <h3><Camera size={19} /> 拍照记饮食</h3>
    <p className="quiet">拍下餐食、包装或营养表。同一餐的不同角度可以一起上传，每组最多 4 张。</p>
    <div className="photo-controls">
      <select aria-label="照片所属餐次" disabled={busy} value={meal} onChange={e => { setMeal(e.target.value as Meal); submissionId.current = crypto.randomUUID(); }}>
        {Object.entries(MEALS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <input type="file" aria-label="选择餐食照片" multiple accept="image/*" disabled={busy} ref={input} onChange={e => {
        const selection = Array.from(e.target.files ?? []);
        setFiles(selection);
        setNotice(selection.length > 4 ? "每组最多 4 张，请重新选择。" : "");
        submissionId.current = crypto.randomUUID();
      }} />
      <button className="primary" disabled={busy || !files.length || files.length > 4} onClick={upload}>{busy ? "正在上传…" : "上传记录"}</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {listError && <button className="text-button" onClick={() => setRefresh(n => n + 1)}>{listError} · 重试</button>}
    {jobs.map(job => <div className="photo-row" key={job.id}>
      <div>{job.images.map((src, i) => <a key={src} href={src} target="_blank" rel="noreferrer"><img src={src} loading="lazy" alt={`${MEALS[job.meal]}照片 ${i + 1}`} /></a>)}</div>
      <span>{MEALS[job.meal]} · {job.status === "done" ? "已入账" : "待识别"}</span>
    </div>)}
  </section>;
}
