// Sites installs the schema before switching Workers. Snapshot and split the last
// legacy write together, after the new Worker starts serving requests.
import { addDays, today } from "./dates";
import { refreshRideEstimates, rideModelVersion } from "./ride-energy";
import { mutateDay } from "./storage";

let ready = false;

export async function ensureJournalUpgrade(db: D1Database) {
  if (ready) return;
  const legacy = await db.prepare(
    "SELECT 1 FROM journal WHERE id='personal' AND json_type(payload,'$.days')='object'",
  ).first();


  const statements = [
    `INSERT INTO journal_split_backup(id,owner_id,payload,revision,updated_at)
     SELECT id,owner_id,payload,revision,updated_at FROM journal
     WHERE id='personal' AND json_type(payload,'$.days')='object'`,
    `INSERT INTO days(date,data,version,updated_at)
     SELECT d.key,d.value,j.revision,json_extract(d.value,'$.updatedAt')
     FROM journal j,json_each(j.payload,'$.days') d WHERE j.id='personal'`,
    `INSERT INTO weights(date,id,kg,note)
     SELECT w.value->>'$.date',w.value->>'$.id',w.value->>'$.kg',w.value->>'$.note'
     FROM journal j,json_each(j.payload,'$.weights') w WHERE j.id='personal' ORDER BY w.key`,
    `INSERT INTO daily_reviews(id,day,data)
     SELECT r.value->>'$.id',r.value->>'$.day',r.value
     FROM journal j,json_each(j.payload,'$.dailyReviews') r WHERE j.id='personal' ORDER BY r.key`,
    `INSERT INTO weekly_reviews(id,week,data)
     SELECT r.value->>'$.id',r.value->>'$.week',r.value
     FROM journal j,json_each(j.payload,'$.reviews') r WHERE j.id='personal' ORDER BY r.key`,
    `UPDATE journal SET payload=json_remove(payload,'$.days','$.weights','$.dailyReviews','$.reviews','$._write') WHERE id='personal' AND json_type(payload,'$.days')='object'`,
  ];
  if (legacy) await db.batch(statements.map((query) => db.prepare(query)));
  const dates = await db.prepare(`SELECT date FROM days WHERE date BETWEEN ? AND ?
    AND EXISTS(SELECT 1 FROM json_each(data,'$.rides') r WHERE json_type(r.value,'$.result')='object'
    AND COALESCE(r.value->>'$.estimate.version','')<>?) ORDER BY date`)
    .bind(addDays(today(), -28), today(), rideModelVersion).all<{ date: string }>();
  for (const { date } of dates.results) await mutateDay(null, date, refreshRideEstimates);
  ready = true;
}
