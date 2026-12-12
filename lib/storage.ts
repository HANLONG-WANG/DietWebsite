import { env } from "cloudflare:workers";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { defaultState } from "./data";
import { hydrateDay, storeDay } from "./day-storage";
import { changedLockedDay, lockedDayMessage } from "./day-lock";
import {
  makeDay,
  sourceJson,
  currentWeight,
  today,
  calibration,
} from "./model";
import type { AnalysisPhoto, Day, State, Weight } from "./types";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail?: object,
  ) {
    super(message);
  }
}
const sql = (query: string, ...args: (string | number | null)[]) =>
  env.DB!.prepare(query).bind(...args);
const singleton = "id='personal'";
const revision = "(SELECT revision FROM journal WHERE " + singleton + ")";
type Settings = Pick<State, "profile" | "foods" | "meals" | "plans">;
const settingsOf = ({ profile, foods, meals, plans }: State): Settings => ({
  profile,
  plans,
  foods,
  meals,
});
type Header = { owner_id: string; payload: string; revision: number };
function checkOwner(header: Header | undefined, owner: string | null) {
  if (owner && header && header.owner_id !== owner)
    throw new HttpError(403, "此网站仅限所有者访问");
}
const headerQuery = () =>
  sql("SELECT owner_id,payload,revision FROM journal WHERE " + singleton);
const chunkRange = "id>=? AND id<?";
const range = (date: string) => [date + "/", date + "0"];
const retryError = () => new HttpError(503, "记录正在同步，请稍后重试");
export function initializeJournal(owner: string | null) {
  if (!owner) throw new HttpError(409, "请先在网站保存个人设置");
  return sql(
    "INSERT OR IGNORE INTO journal(id,owner_id,payload,revision,updated_at) VALUES('personal',?,?,0,?)",
    owner,
    JSON.stringify(settingsOf(defaultState())),
    new Date().toISOString(),
  );
}
function bump(where: string, ...args: (string | number)[]) {
  return sql(
    `UPDATE journal SET revision=revision+1, updated_at=? WHERE ${singleton} AND ${where}`,
    new Date().toISOString(),
    ...args,
  );
}

// Staged uploads, job cleanup and subscription changes also advance the journal clock.
export async function writeAuxiliary(
  statement: D1PreparedStatement,
  owner?: string,
) {
  const result = await env.DB!.batch([
    ...(owner ? [initializeJournal(owner)] : []),
    statement,
    bump("changes()=1"),
  ]);
  return result.at(-2)!;
}

export async function load(owner: string | null, includePhotos = false) {
  const [header, days, chunks, weights, daily, weekly, pending, photos] =
    await env.DB!.batch<Record<string, unknown>>([
      headerQuery(),
      sql("SELECT date,data FROM days"),
      sql("SELECT id,body FROM ride_text_chunks ORDER BY id"),
      sql("SELECT date,id,kg,note FROM weights ORDER BY rowid"),
      sql("SELECT data FROM daily_reviews ORDER BY rowid"),
      sql("SELECT data FROM weekly_reviews ORDER BY rowid"),
      sql(
        "SELECT DISTINCT day FROM food_photos WHERE completed_at IS NULL AND deleting=0",
      ),
      // Read recognition metadata in the same snapshot as the journal entries.
      ...(includePhotos ? [sql(
        `SELECT id, day AS date, meal, meal_group AS mealGroup,
          meal_time AS time, time_source AS timeSource, note, grouping,
          json_array_length(images) AS imageCount, created_at AS createdAt,
          completed_at AS completedAt
         FROM food_photos WHERE owner_id=? AND deleting=0 ORDER BY day, created_at`,
        owner,
      )] : []),
    ]);
  const row = header.results[0] as Header | undefined;
  checkOwner(row, owner);
  if (!row) return { state: defaultState(), revision: 0, photos: [] };
  const byDate = new Map<string, { id: string; body: string }[]>();
  for (const chunk of chunks.results as { id: string; body: string }[]) {
    const date = chunk.id.split("/")[0];
    const list = byDate.get(date) ?? [];
    list.push(chunk);
    byDate.set(date, list);
  }
  const state: State = {
    ...JSON.parse(row.payload),
    pendingFoodDays: pending.results.map((r) => String(r.day)),
    days: Object.fromEntries(
      days.results.map((r) => [
        r.date,
        hydrateDay(String(r.data), byDate.get(String(r.date)) ?? []),
      ]),
    ),
    weights: weights.results as Weight[],
    reviews: weekly.results.map((r) => JSON.parse(String(r.data))),
    ...(daily.results.length
      ? { dailyReviews: daily.results.map((r) => JSON.parse(String(r.data))) }
      : {}),
  };
  return { state, revision: row.revision, photos: (photos?.results ?? []) as AnalysisPhoto[] };
}
export async function readDay(owner: string | null, date: string) {
  const [header, days, chunks, reviews] = await env.DB!.batch<
    Record<string, unknown>
  >([
    headerQuery(),
    sql("SELECT data,version FROM days WHERE date=?", date),
    sql(
      `SELECT id,body FROM ride_text_chunks WHERE ${chunkRange} ORDER BY id`,
      ...range(date),
    ),
    sql("SELECT data FROM daily_reviews WHERE day=? ORDER BY rowid", date),
  ]);
  const row = header.results[0] as Header | undefined;
  checkOwner(row, owner);
  const record = days.results[0];
  return {
    day: record
      ? hydrateDay(
          String(record.data),
          chunks.results as { id: string; body: string }[],
        )
      : null,
    version: record ? Number(record.version) : null,
    header: row,
    dailyReviews: reviews.results.map((r) => JSON.parse(String(r.data))),
  };
}

type DayExtras = {
  condition?: string;
  args?: string[];
  statements?: (guard: string, date: string) => D1PreparedStatement[];
};
// A successful day CAS receives the next global revision. Until the final bump, only
// this batch can see a version ahead of the journal. Failed CAS writes therefore have no side effects.
export async function mutateDay(
  owner: string | null,
  date: string,
  edit: (day: Day) => DayExtras | void,
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await readDay(owner, date);
    const initial = current.day ? null : await load(owner);
    const day = current.day ?? makeDay(initial!.state, date);
    const original = current.day && sourceJson(day);
    const extras = edit(day) ?? {};
    if (
      original &&
      !extras.condition &&
      !extras.statements &&
      sourceJson(day) === original
    )
      return day;
    day.updatedAt = new Date().toISOString();
    const { data, chunks } = storeDay(day);
    const extraCondition = extras.condition ?? "1";
    const queries: D1PreparedStatement[] = current.header
      ? []
      : [initializeJournal(owner)];
    const ownerCheck =
      "(? IS NULL OR (SELECT owner_id FROM journal WHERE id='personal')=?)";
    const put = sql(
      `INSERT INTO days(date,data,version,updated_at)
      SELECT ?,?,${revision}+1,? WHERE ${ownerCheck} AND ${extraCondition}
      AND ((? IS NULL AND ${revision}=?) OR EXISTS(SELECT 1 FROM days WHERE date=? AND version=?))
      ON CONFLICT(date) DO UPDATE SET data=excluded.data,version=excluded.version,updated_at=excluded.updated_at WHERE days.version=?`,
      date,
      data,
      day.updatedAt,
      owner,
      owner,
      ...(extras.args ?? []),
      current.version,
      initial?.revision ?? -1,
      date,
      current.version,
      current.version,
    );
    queries.push(put);
    const guard = `EXISTS(SELECT 1 FROM days WHERE date=? AND version=${revision}+1)`;
    queries.push(
      sql(
        `DELETE FROM ride_text_chunks WHERE ${chunkRange} AND ${guard}`,
        ...range(date),
        date,
      ),
    );
    for (const chunk of chunks)
      queries.push(
        sql(
          `INSERT INTO ride_text_chunks(id,body) SELECT ?,? WHERE ${guard}`,
          chunk.id,
          chunk.body,
          date,
        ),
      );
    queries.push(
      ...(extras.statements?.(guard, date) ?? []),
      bump(guard, date),
    );
    const result = await env.DB!.batch(queries);
    if (result.at(-1)!.meta.changes) return day;
  }
  throw retryError();
}

export async function mutateSettings(
  owner: string,
  edit: (value: Settings) => void,
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await headerQuery().first<Header>();
    checkOwner(row ?? undefined, owner);
    const settings: Settings = row
      ? JSON.parse(row.payload)
      : settingsOf(defaultState());
    edit(settings);
    const result = await env.DB!.batch<Record<string, unknown>>([
      ...(row ? [] : [initializeJournal(owner)]),
      sql(
        "UPDATE journal SET payload=?,revision=revision+1,updated_at=? WHERE id='personal' AND revision=? AND owner_id=?",
        JSON.stringify(settings),
        new Date().toISOString(),
        row?.revision ?? 0,
        owner,
      ),
    ]);
    if (result.at(-1)!.meta.changes) return settings;
  }
  throw retryError();
}

export async function changeWeight(
  owner: string,
  date: string,
  before: Weight | null,
  after: Weight | null,
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const basis = await load(owner);
    basis.state.weights = basis.state.weights.filter((w) => w.date !== date);
    if (after) basis.state.weights.push(after);
    const condition = `${revision}=? AND EXISTS(SELECT 1 FROM journal WHERE id='personal' AND owner_id=?) AND
      NOT EXISTS(SELECT 1 FROM days WHERE date=? AND json_extract(data,'$.complete')=1) AND
      (EXISTS(SELECT 1 FROM weights WHERE date=? AND id=? AND kg=? AND note=?) OR (? IS NULL AND NOT EXISTS(SELECT 1 FROM weights WHERE date=?)))`;
    const args = [
      basis.revision,
      owner,
      date,
      date,
      before?.id ?? null,
      before?.kg ?? null,
      before?.note ?? null,
      before?.id ?? null,
      date,
    ];
    const query = after
      ? sql(
          `INSERT INTO weights(date,id,kg,note) SELECT ?,?,?,? WHERE ${condition}
      ON CONFLICT(date) DO UPDATE SET id=excluded.id,kg=excluded.kg,note=excluded.note`,
          date,
          after.id,
          after.kg,
          after.note,
          ...args,
        )
      : sql(`DELETE FROM weights WHERE date=? AND ${condition}`, date, ...args);
    const sameDay = basis.state.days[date];
    if (sameDay && date === today() && !sameDay.complete) {
      sameDay.snapshot.weight = currentWeight(basis.state, date);
      sameDay.snapshot.correction = calibration(basis.state, date).value;
    }
    const [, result, , , head, day, weight] = await env.DB!.batch<
      Record<string, unknown>
    >([
      initializeJournal(owner),
      query,
      bump("changes()=1"),
      sql(
        `UPDATE days SET data=?,
        version=${revision} WHERE changes()=1 AND date=? AND date=? AND json_extract(data,'$.complete')=0`,
        sameDay ? storeDay(sameDay).data : null,
        date,
        today(),
      ),
      headerQuery(),
      sql(
        "SELECT json_extract(data,'$.complete') AS locked FROM days WHERE date=?",
        date,
      ),
      sql("SELECT date,id,kg,note FROM weights WHERE date=?", date),
    ]);
    checkOwner(head.results[0] as Header, owner);
    const current = weight.results[0] as Weight | undefined;
    if (!result.meta.changes) {
      if (Number(head.results[0]?.revision) !== basis.revision) continue;
      if (day.results[0]?.locked)
        throw new HttpError(409, lockedDayMessage(date), {
          locked: true,
          weight: current ?? null,
        });
      if (
        (after || current) &&
        !(
          current &&
          after &&
          current.id === after.id &&
          current.kg === after.kg &&
          current.note === after.note
        )
      )
        throw new HttpError(409, "称重记录已在其他设备修改", {
          weight: current ?? null,
        });
    }
    return current ?? null;
  }
  throw retryError();
}
export async function insertReview(
  owner: string | null,
  expected: number,
  review: State["reviews"][number] | NonNullable<State["dailyReviews"]>[number],
) {
  const daily = "day" in review;
  const ready = daily
    ? " AND NOT EXISTS(SELECT 1 FROM food_photos WHERE day=? AND completed_at IS NULL AND deleting=0)"
    : "";
  const result = await env.DB!.batch<Record<string, unknown>>([
    ...(expected === 0 ? [initializeJournal(owner)] : []),
    sql(
      `INSERT OR IGNORE INTO ${daily ? "daily_reviews(id,day,data)" : "weekly_reviews(id,week,data)"} SELECT ?,?,? WHERE ${revision}=?${ready}
      AND (? IS NULL OR (SELECT owner_id FROM journal WHERE id='personal')=?)`,
      review.id,
      daily ? review.day : review.week,
      JSON.stringify(review),
      expected,
      ...(daily ? [review.day] : []),
      owner,
      owner,
    ),
    bump("changes()=1"),
  ]);
  return !!result.at(-1)!.meta.changes;
}
export async function replaceAll(owner: string, state: State) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await load(owner);
    const locked = changedLockedDay(current.state, state);
    if (locked) throw new HttpError(409, lockedDayMessage(locked));
    const guard = `EXISTS(SELECT 1 FROM journal WHERE id='personal' AND revision=? AND owner_id=?)`;
    const args = [current.revision, owner];
    const queries = [initializeJournal(owner)];
    for (const table of [
      "days",
      "weights",
      "daily_reviews",
      "weekly_reviews",
      "ride_text_chunks",
    ])
      queries.push(sql(`DELETE FROM ${table} WHERE ${guard}`, ...args));
    for (const day of Object.values(state.days)) {
      const { data, chunks } = storeDay(day);
      queries.push(
        sql(
          `INSERT INTO days SELECT ?,?,?,? WHERE ${guard}`,
          day.date,
          data,
          current.revision + 1,
          day.updatedAt,
          ...args,
        ),
      );
      for (const c of chunks)
        queries.push(
          sql(
            `INSERT INTO ride_text_chunks SELECT ?,? WHERE ${guard}`,
            c.id,
            c.body,
            ...args,
          ),
        );
    }
    for (const w of state.weights)
      queries.push(
        sql(
          `INSERT INTO weights(date,id,kg,note) SELECT ?,?,?,? WHERE ${guard}`,
          w.date,
          w.id,
          w.kg,
          w.note,
          ...args,
        ),
      );
    for (const r of state.dailyReviews ?? [])
      queries.push(
        sql(
          `INSERT INTO daily_reviews SELECT ?,?,? WHERE ${guard}`,
          r.id,
          r.day,
          JSON.stringify(r),
          ...args,
        ),
      );
    for (const r of state.reviews)
      queries.push(
        sql(
          `INSERT INTO weekly_reviews SELECT ?,?,? WHERE ${guard}`,
          r.id,
          r.week,
          JSON.stringify(r),
          ...args,
        ),
      );
    queries.push(
      sql(
        `UPDATE journal SET payload=?,updated_at=?,revision=revision+1 WHERE id='personal' AND ${guard}`,
        JSON.stringify(settingsOf(state)),
        new Date().toISOString(),
        ...args,
      ),
    );
    if ((await env.DB!.batch(queries)).at(-1)!.meta.changes) return;
  }
  throw retryError();
}
export function errorResponse(e: unknown) {
  if (e instanceof HttpError)
    return Response.json(
      { error: e.message, ...e.detail },
      { status: e.status },
    );
  console.error(e);
  return Response.json({ error: "保存服务暂时不可用" }, { status: 500 });
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    throw new HttpError(403, "请求来源不允许");
}
