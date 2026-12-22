"use client";
import { useRef, useState, type ReactNode } from "react";
import { ImagePlus, Images } from "lucide-react";
import { toast } from "sonner";
import { FoodThumb, coverUrl } from "@/components/ui-kit/food-thumb";
import { coverFile, uploadCover, uploadCovers } from "@/lib/client/covers";

/**
 * The picture shown in lists and the journal: upload one, or take one of the photos a library entry was built from.
 * `fallback` is the cover shown while none is chosen, such as the recipe's own. With `side`, that content sits
 * beside the picture instead of the label and upload button: tapping the placeholder uploads, and only changing
 * or removing a chosen picture, or picking a source photo, stays as links below. `store` keeps a picked photo and
 * returns its cover id; by default it is uploaded.
 */
export function CoverPicker({
  name,
  value,
  label = "封面",
  fallback,
  fallbackNote,
  jobId,
  editing = true,
  side,
  store = uploadCover,
  onChange,
}: {
  name: string;
  value: string;
  label?: string;
  fallback?: string;
  fallbackNote?: string;
  jobId?: string;
  editing?: boolean;
  side?: ReactNode;
  store?: (file: File) => Promise<string>;
  onChange: (cover: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<string[] | null>(null);
  const shown = value || fallback;
  const picture = shown ? { src: coverUrl(shown), images: [coverUrl(shown)] } : null;
  async function use(upload: () => Promise<string>) {
    setBusy(true);
    try {
      onChange(await upload());
      setPhotos(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "照片上传失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  async function showPhotos() {
    if (photos) return setPhotos(null);
    const res = await fetch(`/api/food-photos?id=${jobId}`, { cache: "no-store" });
    if (!res.ok) return toast.error("建档照片读取失败");
    setPhotos(((await res.json()) as { images: string[] }).images);
  }
  const actions = (
    <div className="k-cover-actions">
      {(!side || value) && (
        <button type="button" className="k-link green" disabled={busy} onClick={() => input.current?.click()}>
          <ImagePlus size={14} /> {busy ? "处理中…" : value ? "换一张" : "上传照片"}
        </button>
      )}
      {jobId && (
        <button type="button" className="k-link green" disabled={busy} onClick={() => void showPhotos()}>
          <Images size={14} /> 从建档照片选
        </button>
      )}
      {value && (
        <button type="button" className="k-link" disabled={busy} onClick={() => onChange("")}>
          移除
        </button>
      )}
    </div>
  );
  return (
    <div className={side ? "k-cover k-cover-named" : "k-cover"}>
      <FoodThumb name={name} picture={picture} onUpload={editing ? onChange : undefined} store={store} />
      <div className="k-cover-side">
        {side ?? <b>{label}</b>}
        {side ? null : editing ? (
          <>
            {actions}
            {!value && fallback && fallbackNote && <small className="quiet">{fallbackNote}</small>}
          </>
        ) : (
          <small className="quiet">{value ? "点图片可放大查看" : "还没有封面，点「编辑」后可以添加"}</small>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void use(() => store(file));
          }}
        />
      </div>
      {side && editing && (value || jobId) && actions}
      {editing && photos && (
        <div className="k-cover-photos">
          {photos.map((src, i) => (
            <button
              type="button"
              key={src}
              disabled={busy}
              aria-label={`用第 ${i + 1} 张作封面`}
              onClick={() =>
                void use(async () => {
                  const r = await fetch(src);
                  if (!r.ok) throw Error("照片读取失败");
                  const [id] = await uploadCovers([await coverFile(await r.blob())]);
                  return id;
                })
              }
            >
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
