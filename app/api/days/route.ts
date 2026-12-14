import { env } from "cloudflare:workers";
import { owner, body, queryDay } from "@/lib/web-journal";
import {
  checkStock,
  errorResponse,
  HttpError,
  load,
  mutateDay,
  readDay,
  stockGuard,
  touchedBatches,
} from "@/lib/storage";
import { applyDay, dayOpSchema, type Conflict } from "@/lib/journal-ops";
import { lockedDayMessage } from "@/lib/day-lock";

export async function GET(request: Request) {
  try {
    const { day, dailyReviews } = await readDay(
      await owner(),
      queryDay(request),
    );
    return Response.json(
      { day, dailyReviews },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PATCH(request: Request) {
  try {
    const id = await owner(request),
      date = queryDay(request),
      op = await body(request, dayOpSchema);
    if (
      ("add" in op && op.add.some((e) => e.id.startsWith("photo-"))) ||
      ("remove" in op && op.remove.some((id) => id.startsWith("photo-")))
    )
      throw new HttpError(400, "照片关联食品请使用照片接口");
    let conflicts: Conflict[] = [];
    const day = await mutateDay(id, date, async (current) => {
      if (current.complete && !("complete" in op))
        throw new HttpError(409, lockedDayMessage(date), {
          locked: true,
          day: current,
        });
      if ("update" in op && op.update.some((e) => e.before.id !== e.after.id))
        throw new HttpError(400, "食品编号不可修改");
      const result = applyDay(current, op);
      if (result.day.entries.length > 200)
        throw new HttpError(400, "每日最多记录 200 项食品");
      const touched = touchedBatches(current.entries, result.day.entries);
      let stock: ReturnType<typeof stockGuard> | undefined;
      if (touched.length) {
        const full = await load(id);
        full.state.days[date] = result.day;
        checkStock(full.state, touched);
        stock = stockGuard(touched, full.batchVersions);
      }
      Object.assign(current, result.day);
      conflicts = result.conflicts;
      const favorite = "addFavorite" in op && op.addFavorite;
      if (stock || (favorite && !conflicts.length))
        return {
          ...(stock ? { condition: stock.condition, args: stock.args } : {}),
          statements: (guard, date) => [
            ...(stock?.statements(guard, date) ?? []),
            ...(!favorite || conflicts.length ? [] : [
            env
              .DB!.prepare(
                `UPDATE journal SET payload=json_insert(payload,'$.foods[#]',json(?))
        WHERE id='personal' AND NOT EXISTS(SELECT 1 FROM json_each(payload,'$.foods') WHERE value->>'$.id'=?) AND ${guard}`,
              )
              .bind(JSON.stringify(favorite), favorite.id, date),
            ]),
          ],
        };
    });
    return Response.json({ day, conflicts });
  } catch (e) {
    return errorResponse(e);
  }
}
