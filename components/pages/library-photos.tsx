"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, ScanLine, Trash2 } from "lucide-react";
import { ImageGroup } from "@/components/ui-kit/lightbox";
import { PhotoPicker, uploadFiles } from "@/components/journal/photo-journal";
import { coverFile, uploadCovers } from "@/lib/client/covers";

type LibraryJob = { id: string; note: string | null; images: string[]; status: string };

/** Library photo jobs waiting for recognition. Refreshes while any are pending. */
export function useLibraryJobs(onDone: () => void) {
  const [jobs, setJobs] = useState<LibraryJob[]>([]);
  const known = useRef<LibraryJob[]>([]);
  const reload = useCallback(async () => {
    const res = await fetch("/api/food-photos?purpose=library", { cache: "no-store" });
    if (!res.ok) return;
    const next = ((await res.json()) as { jobs: LibraryJob[] }).jobs;
    // A job that left the queue became a library entry (or was cancelled): reload to show it.
    if (known.current.some((j) => !next.some((n) => n.id === j.id))) onDone();
    known.current = next;
    setJobs(next);
  }, [onDone]);
  useEffect(() => {
    // Initial load runs after the first paint, like the periodic refresh.
    const timer = setTimeout(() => void reload(), 0);
    return () => clearTimeout(timer);
  }, [reload]);
  useEffect(() => {
    if (!jobs.length) return;
    const timer = setInterval(() => void reload(), 20000);
    return () => clearInterval(timer);
  }, [jobs.length, reload]);
  return { jobs, reload };
}

export function PendingLibraryJobs({ jobs, reload }: { jobs: LibraryJob[]; reload: () => void }) {
  const [sending, setSending] = useState(false);
  if (!jobs.length) return null;
  return (
    <div className="k-lib-pending">
      <div className="k-line">
        <h3>建档中 · {jobs.length}</h3>
        <button
          type="button"
          className="button"
          disabled={sending}
          onClick={async () => {
            setSending(true);
            try {
              const res = await fetch("/api/recognition-request", { method: "POST" });
              const result = (await res.json()) as { message: string; error?: string };
              if (!res.ok) throw Error(result.error || "识别请求发送失败");
              toast(result.message);
            } catch (e) {
              toast(e instanceof Error ? e.message : "识别请求发送失败");
            } finally {
              setSending(false);
            }
          }}
        >
          <ScanLine size={15} /> {sending ? "发送中…" : "立刻识别"}
        </button>
      </div>
      <p className="k-note">AI 识别后会自动加入食品库。建档不会记入饮食，也不影响日报。</p>
      {jobs.map((job) => (
        <div className="k-lib-job" key={job.id}>
          <ImageGroup images={job.images} label="建档照片" />
          <span>
            {job.images.length} 张照片 · 等待识别
            {job.note && <small>{job.note}</small>}
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label="取消这次建档"
            onClick={async () => {
              const res = await fetch(`/api/food-photos?id=${job.id}`, { method: "DELETE" });
              if (!res.ok) toast.error("删除失败，请重试");
              reload();
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Upload package or dish photos for the AI to turn into a library entry. */
export function LibraryPhotoEditor({ onSaved }: { onSaved: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [id] = useState(() => crypto.randomUUID());
  async function submit() {
    setBusy(true);
    try {
      // Thumbnails go first, so recognition can already pick one as the cover.
      setNotice("正在准备封面…");
      await uploadCovers(await Promise.all(files.map(coverFile)), id);
      await uploadFiles("/api/food-photos", { id, purpose: "library", grouping: "food", note }, files, setNotice);
      toast.success("已提交，AI 识别后会加入食品库");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "上传失败，请重试");
    } finally {
      setBusy(false);
      setNotice("");
    }
  }
  return (
    <div className="photo-editor k-lib-photo">
      <p className="quiet">
        拍商品的正面、背面、营养成分表和配料表，AI 会读取名称、品牌、营养基准、其他营养素、规格换算和配料表建档，并挑一张照片作封面。食堂料理、便当等成品还会拆出食材明细，没有标签的会估算并注明。
      </p>
      <PhotoPicker files={files} disabled={busy} preparing={preparing} onPreparing={setPreparing} onChange={setFiles} />
      <label className="field">
        <span>说明（选填）</span>
        <textarea
          rows={2}
          maxLength={1000}
          placeholder="例如：这是常用的酱油，按每 15 ml 建档"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {notice && (
        <p className="quiet" role="status">
          {notice}
        </p>
      )}
      <button className="primary" disabled={busy || preparing || !files.length} onClick={submit}>
        <Camera size={16} /> {busy ? "正在上传…" : "提交建档"}
      </button>
    </div>
  );
}

/** Photos and notes a library entry was built from. */
export function LibraryEvidence({ jobId, evidence }: { jobId?: string; evidence?: string }) {
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => {
    if (!jobId) return;
    void fetch(`/api/food-photos?id=${jobId}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<LibraryJob>) : null))
      .then((job) => job && setImages(job.images));
  }, [jobId]);
  if (!jobId && !evidence) return null;
  return (
    <div className="k-lib-evidence">
      <h3 className="k-form-h">建档依据</h3>
      {images.length > 0 && <ImageGroup images={images} label="建档照片" />}
      {evidence && <p className="k-note">{evidence}</p>}
    </div>
  );
}
