"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
export function ImageGroup({
  images,
  label,
}: {
  images: string[];
  label: string;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement | null>(null),
    touch = useRef<number | null>(null);
  const open = index !== null;
  useEffect(() => {
    if (!open) return;
    const y = window.scrollY,
      overflow = document.body.style.overflow;
    dialog.current!.showModal();
    document.body.style.overflow = "hidden";
    const pop = () => setIndex(null);
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      document.body.style.overflow = overflow;
      trigger.current?.focus({ preventScroll: true });
      window.scrollTo(0, y);
    };
  }, [open]);
  const close = () => history.back();
  return (
    <>
      <div className="meal-photo-links">
        {images.map((src, i) => (
          <button
            type="button"
            key={src}
            onClick={(e) => {
              trigger.current = e.currentTarget;
              history.pushState({ ...history.state, lightbox: true }, "");
              setIndex(i);
            }}
          >
            <img src={src} loading="lazy" alt={label + " " + (i + 1)} />
          </button>
        ))}
      </div>
      {index !== null && (
        <dialog
          ref={dialog}
          className="lightbox"
          aria-label={label}
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <button
            className="lightbox-close"
            aria-label="关闭图片"
            onClick={close}
          >
            <X />
          </button>
          <img
            src={images[index]}
            alt={label + " " + (index + 1)}
            onTouchStart={(e) => {
              touch.current =
                e.touches.length === 1 ? e.touches[0].clientX : null;
            }}
            onTouchMove={(e) => {
              if (e.touches.length > 1) touch.current = null;
            }}
            onTouchEnd={(e) => {
              if (touch.current !== null) {
                const dx = e.changedTouches[0].clientX - touch.current;
                if (Math.abs(dx) > 50)
                  setIndex(
                    Math.max(
                      0,
                      Math.min(images.length - 1, index + (dx < 0 ? 1 : -1)),
                    ),
                  );
              }
              touch.current = null;
            }}
          />
          {images.length > 1 && (
            <div className="lightbox-nav">
              <button
                disabled={!index}
                aria-label="上一张"
                onClick={() => setIndex(index - 1)}
              >
                <ChevronLeft />
              </button>
              <span>
                {index + 1} / {images.length}
              </span>
              <button
                disabled={index === images.length - 1}
                aria-label="下一张"
                onClick={() => setIndex(index + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </dialog>
      )}
    </>
  );
}
