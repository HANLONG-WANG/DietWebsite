import { append, type Op, type Pending } from "./journal-queue";

type Record = Pending & { order: number; members?: string[] };
// The summary is convenient to inspect and recover. Individual records keep concurrent
// synchronous localStorage writes from two tabs from overwriting one another.
export class Outbox {
  readonly key: string;
  private prefix: string;
  private lastOrder = 0;
  constructor(user: string) {
    this.key = "daily-balance-queue:" + user;
    this.prefix = this.key + "/";
  }
  read(): Record[] {
    const records: Record[] = [];
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(this.prefix)) {
        const raw = localStorage.getItem(key);
        if (raw) records.push(JSON.parse(raw));
      }
    }
    records.sort((a, b) => a.order - b.order || a.opId.localeCompare(b.opId));
    const grouped: Record[] = [];
    for (const record of records) {
      const previous = grouped.at(-1),
        length = grouped.length;
      append(grouped, record);
      if (grouped.length === length && previous) {
        const group = grouped.at(-1)!;
        group.members = [
          ...(previous.members ?? [previous.opId]),
          ...(record.members ?? [record.opId]),
        ];
      }
    }
    return grouped;
  }
  private summary() {
    const queue = this.read();
    localStorage.setItem(this.key, JSON.stringify(queue));
    return queue;
  }
  add(op: Op) {
    // The clock is coarse: operations added back to back would tie and be sent in random order, e.g. a pantry take
    // before the batch it draws from.
    this.lastOrder = Math.max(performance.timeOrigin + performance.now(), this.lastOrder + 0.001);
    const record = { ...op, opId: crypto.randomUUID(), order: this.lastOrder };
    localStorage.setItem(this.prefix + record.opId, JSON.stringify(record));
    return this.summary().some(
      (item) => item.members && item.members.length > 1,
    );
  }
  // Only the Web Lock holder claims records. New arrivals keep independent keys
  // and are rebased after acknowledgement of this request.
  compact(item: Record, sent: boolean) {
    const ids = item.members ?? [item.opId];
    const compact = { ...item, sent, members: undefined };
    localStorage.setItem(this.prefix + item.opId, JSON.stringify(compact));
    for (const id of ids)
      if (id !== item.opId) localStorage.removeItem(this.prefix + id);
    this.summary();
  }
  compactUnsent() {
    for (const item of this.read())
      if (item.members?.length && !item.sent) this.compact(item, false);
  }
  acknowledge(item: Record) {
    localStorage.removeItem(this.prefix + item.opId);
    this.summary();
  }
}
