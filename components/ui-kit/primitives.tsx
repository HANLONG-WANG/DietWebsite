"use client";
import { type ReactNode } from "react";
import { Star, X } from "lucide-react";
import { Dialog } from "radix-ui";
export function Button({
  children,
  onClick,
  primary = false,
  disabled = false,
  ...rest
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  [key: string]: unknown;
}) {
  return (
    <button
      className={primary ? "primary" : "button"}
      onClick={onClick}
      disabled={disabled}
      {...rest}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal" aria-describedby={undefined}>
          <div className="modal-head">
            <Dialog.Title className="sr-only">
              {title || "记录与设置"}
            </Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="关闭">
              <X size={20} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Metric({
  label,
  value,
  unit,
  detail,
}: {
  label: string;
  value: ReactNode;
  unit: string;
  detail?: string;
}) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>
        {value}
        <small>{unit}</small>
      </strong>
      {detail && <p>{detail}</p>}
    </div>
  );
}
export function download(value: unknown, name: string) {
  const url = URL.createObjectURL(
    value instanceof Blob ? value : new Blob(
      [typeof value === "string" ? value : JSON.stringify(value, null, 2)],
      { type: "application/json" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
/** Items separated by middle dots. Each item wraps as a unit, and a dot that would start a line is hidden, so no line begins or ends with one. */
export function Dots({ items, className }: { items: ReactNode[]; className?: string }) {
  return (
    <span className={className ? "dots " + className : "dots"}>
      <span>
        {items.filter((x) => x !== null && x !== undefined && x !== false && x !== "").map((x, i) => (
          <span key={i} className="dot">{x}</span>
        ))}
      </span>
    </span>
  );
}

/** Toggles whether a food is starred, i.e. listed first when picking a food. */
export function StarButton({ name, on, onToggle }: { name: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={"icon-button star-button" + (on ? " on" : "")}
      aria-label={on ? `取消收藏 ${name}` : `收藏 ${name}`}
      aria-pressed={on}
      title={on ? "取消收藏" : "收藏"}
      onClick={onToggle}
    >
      <Star size={16} fill={on ? "currentColor" : "none"} />
    </button>
  );
}
