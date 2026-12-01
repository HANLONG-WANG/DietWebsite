import { env } from "cloudflare:workers";
import { defaultState } from "./data";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import type { Envelope, State } from "./types";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function load(ownerId: string | null): Promise<Envelope> {
  const db = env.DB!;
  const [journal, chunks] = await db.batch([
    db.prepare("SELECT owner_id, payload, revision FROM journal WHERE id='personal'"),
    db.prepare("SELECT id, body FROM ride_text_chunks ORDER BY id"),
  ]);
  const row = journal.results[0] as { owner_id: string; payload: string; revision: number } | undefined;
  if (!row) return { state: defaultState(), revision: 0 };
  if (ownerId && row.owner_id !== ownerId)
    throw new HttpError(403, "此网站仅限所有者访问");
  const { _write, ...state } = JSON.parse(row.payload) as State & { _write?: string };
  for (const chunk of chunks.results as { id: string; body: string }[]) {
    const [day, id] = chunk.id.split("/");
    const ride = state.days[day]?.rides?.find(r => r.id === id);
    if (!ride) throw Error("骑行长文缺少关联记录");
    ride.text += chunk.body;
  }
  return { state, revision: row.revision };
}

// A new marker only reaches the journal when the caller's revision check succeeds.
// All dependent text and upload changes share that same D1 transaction.
export async function writeJournal(state: State,
  statements: (payload: string) => D1PreparedStatement[], batchIds: string[] = []) {
  const db = env.DB!, marker = crypto.randomUUID();
  const chunks = new Map<string, string>();
  const days = Object.fromEntries(Object.entries(state.days).map(([date, day]) => [
    date, !day.rides ? day : { ...day, rides: day.rides.map(ride => {
      let index = 0;
      for (const [body] of ride.text.matchAll(/[\s\S]{1,16000}/gu)) {
        chunks.set(`${date}/${ride.id}/${String(index++).padStart(8, "0")}`, body);
      }
      return { ...ride, text: "" };
    }) },
  ]));
  const queries = statements(JSON.stringify({ ...state, days, _write: marker }));
  const applied = "EXISTS(SELECT 1 FROM journal WHERE id='personal' AND json_extract(payload,'$._write')=?)";
  const previous = await db.prepare("SELECT id,body FROM ride_text_chunks").all<{id: string; body: string}>();
  for (const { id, body } of previous.results) {
    if (chunks.get(id) === body) chunks.delete(id);
    else if (!chunks.has(id)) queries.push(db.prepare(`DELETE FROM ride_text_chunks WHERE id=? AND ${applied}`).bind(id, marker));
  }
  for (const [id, body] of chunks) queries.push(db.prepare(
    `INSERT OR REPLACE INTO ride_text_chunks(id,body) SELECT ?,? WHERE ${applied}`).bind(id, body, marker));
  if (batchIds.length) queries.push(db.prepare(
    `DELETE FROM photo_batches WHERE id IN (SELECT value FROM json_each(?)) AND ${applied}`).bind(JSON.stringify(batchIds), marker));
  return db.batch(queries);
}
export async function save(
  ownerId: string | null,
  state: State,
  revision: number,
  reportDay?: string,
  batchIds: string[] = [],
) {
  const now = new Date().toISOString();
  const ready = reportDay ? " AND NOT EXISTS(SELECT 1 FROM food_photos WHERE day=? AND completed_at IS NULL AND deleting=0)" : "";
  const check = reportDay ? [reportDay] : [];
  let query: (payload: string) => D1PreparedStatement;
  if (revision === 0) {
    if (!ownerId) throw new HttpError(409, "请先在网站保存个人设置");
    query = payload => env
      .DB!.prepare(
        "INSERT OR IGNORE INTO journal (id,owner_id,payload,revision,updated_at) SELECT ?,?,?,?,? WHERE 1" + ready,
      )
      .bind("personal", ownerId, payload, 1, now, ...check);
  } else {
    query = payload => env.DB!.prepare(
      "UPDATE journal SET payload=?, revision=revision+1, updated_at=? WHERE id=? AND revision=? AND (? IS NULL OR owner_id=?)" + ready,
    ).bind(payload, now, "personal", revision, ownerId, ownerId, ...check);
  }
  const [result] = await writeJournal(state, payload => [query(payload)], batchIds);
  if (result.meta.changes !== 1)
    throw new HttpError(
      409,
      reportDay ? "当天资料已更新或有食品待识别，请重新读取" : "另一设备已更新记录。请导出本地草稿，再载入最新记录后重试。",
    );
  return { state, revision: revision + 1 };
}
export function errorResponse(e: unknown) {
  if (e instanceof HttpError)
    return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json(
    { error: "保存服务暂时不可用，你的草稿仍保留在此设备。" },
    { status: 500 },
  );
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    throw new HttpError(403, "请求来源不允许");
}
