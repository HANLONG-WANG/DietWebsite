"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { TrialItem } from "../trial";

/**
 * Trial foods of one user, in this browser's IndexedDB. They hold photos, which are too large for localStorage.
 * Every change is a read-modify-write in one transaction, so tabs do not overwrite each other.
 */
class TrialStore {
  private items: TrialItem[] = [];
  private listeners = new Set<() => void>();
  private channel?: BroadcastChannel;
  constructor(private user: string) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get = () => this.items;
  private set(items: TrialItem[]) {
    this.items = items;
    this.listeners.forEach((fn) => fn());
  }
  private access(change?: (items: TrialItem[]) => TrialItem[]): Promise<TrialItem[]> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("daily-balance-trials", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("users");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result,
          tx = db.transaction("users", change ? "readwrite" : "readonly"),
          users = tx.objectStore("users"),
          read = users.get(this.user);
        let items: TrialItem[] = [];
        read.onsuccess = () => {
          items = read.result ?? [];
          if (!change) return;
          items = change(items);
          if (items.length) users.put(items, this.user);
          else users.delete(this.user);
        };
        tx.oncomplete = () => {
          db.close();
          resolve(items);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
  }
  private async run(change?: (items: TrialItem[]) => TrialItem[]) {
    try {
      this.set(await this.access(change));
      if (change) this.channel?.postMessage(null);
    } catch (e) {
      toast.error(change ? "试算没有保存" : "试算读取失败", { description: e instanceof Error ? e.message : String(e) });
    }
  }
  change = (fn: (items: TrialItem[]) => TrialItem[]) => this.run(fn);
  start = () => {
    this.channel = new BroadcastChannel("daily-balance-trials:" + this.user);
    this.channel.onmessage = () => void this.run();
    void this.run();
    return () => this.channel?.close();
  };
}

const none: TrialItem[] = [];
export function useTrialStore(user: string) {
  const store = useMemo(() => new TrialStore(user), [user]);
  const items = useSyncExternalStore(store.subscribe, store.get, () => none);
  useEffect(() => store.start(), [store]);
  return { items, change: store.change };
}
