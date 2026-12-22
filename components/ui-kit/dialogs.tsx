"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { AlertDialog } from "radix-ui";
import { toast } from "sonner";
type Confirm = {
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Only tells something: no cancel button. */
  notice?: boolean;
};
type Prompt = { title: string; label: string; defaultValue: string };
type Dialogs = {
  confirm: (options: Confirm) => Promise<boolean>;
  prompt: (options: Prompt) => Promise<string | null>;
};
const Context = createContext<Dialogs | null>(null);
export function useDialogs() {
  return useContext(Context)!;
}
export function undoToast(message: string, undo: () => void) {
  toast(message, { action: { label: "撤销", onClick: undo } });
}
export function DialogProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<
    ((Confirm | Prompt) & { resolve: (value: string | null) => void }) | null
  >(null);
  const [value, setValue] = useState("");
  function finish(result: string | null) {
    active?.resolve(result);
    setActive(null);
  }
  return (
    <Context.Provider
      value={{
        confirm: (opts) =>
          new Promise((resolve) =>
            setActive({ ...opts, resolve: (v) => resolve(v !== null) }),
          ),
        prompt: (opts) =>
          new Promise((resolve) => {
            setValue(opts.defaultValue);
            setActive({ ...opts, resolve });
          }),
      }}
    >
      {children}
      {active && (
        <AlertDialog.Root
          open
          onOpenChange={(open) => {
            if (!open) finish(null);
          }}
        >
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="overlay" />
            <AlertDialog.Content className="modal decision">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  finish("label" in active ? value.trim() : "yes");
                }}
              >
                <AlertDialog.Title>{active.title}</AlertDialog.Title>
                <AlertDialog.Description>
                  {"body" in active ? active.body : active.label}
                </AlertDialog.Description>
                {"label" in active && (
                  <input
                    autoFocus
                    aria-label={active.label}
                    maxLength={120}
                    required
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                )}
                <div className="chips">
                  {!("notice" in active && active.notice) && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => finish(null)}
                    >
                      取消
                    </button>
                  )}
                  <button
                    className={
                      "primary" +
                      ("danger" in active && active.danger ? " danger" : "")
                    }
                  >
                    {"confirmLabel" in active ? active.confirmLabel : "确定"}
                  </button>
                </div>
              </form>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      )}
    </Context.Provider>
  );
}

export function LegacyDraftDialog({
  finish,
}: {
  finish: (save: boolean) => void;
}) {
  return (
    <AlertDialog.Root open>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay" />
        <AlertDialog.Content className="modal decision">
          <AlertDialog.Title>发现旧版本未提交草稿</AlertDialog.Title>
          <AlertDialog.Description>
            可以将旧草稿下载到设备保存，或丢弃这份草稿。
          </AlertDialog.Description>
          <div className="chips">
            <button className="button" onClick={() => finish(false)}>
              丢弃
            </button>
            <button className="primary" onClick={() => finish(true)}>
              导出 JSON
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
