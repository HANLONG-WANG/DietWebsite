import { getChatGPTUser } from "../../chatgpt-auth";
import {
  load,
  save,
  errorResponse,
  HttpError,
  sameOrigin,
} from "../../../lib/storage";
import { changedLockedDay, lockedDayMessage } from "../../../lib/day-lock";
import { makeDay } from "../../../lib/model";
import { z } from "zod";
import { date, envelopeSchema } from "../../../lib/validation";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先使用 ChatGPT 登录");
    return Response.json(await load(user.userId), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先使用 ChatGPT 登录");
    const parsed = envelopeSchema.safeParse(await request.json());
    if (!parsed.success)
      throw new HttpError(
        400,
        "记录格式不正确：" + parsed.error.issues[0].message,
      );
    const current = await load(user.userId);
    if (current.revision !== parsed.data.revision)
      throw new HttpError(409, "记录已更新，请载入最新记录后重试。");
    const locked = changedLockedDay(current.state, parsed.data.state);
    if (locked) throw new HttpError(409, lockedDayMessage(locked));
    return Response.json(
      await save(user.userId, parsed.data.state, parsed.data.revision),
    );
  } catch (e) {
    return errorResponse(e);
  }
}

// Apply completion to the latest journal, including results received since the page loaded.
export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先使用 ChatGPT 登录");
    const parsed = z.object({ day: date, complete: z.boolean() }).safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "日期或记全状态无效");
    const current = await load(user.userId);
    const { day: dateKey, complete } = parsed.data;
    const day = current.state.days[dateKey] ?? makeDay(current.state, dateKey);
    if (day.complete === complete) return Response.json(current);
    current.state.days[dateKey] = day;
    day.complete = complete;
    day.updatedAt = new Date().toISOString();
    return Response.json(await save(user.userId, current.state, current.revision));
  } catch (e) {
    return errorResponse(e);
  }
}
