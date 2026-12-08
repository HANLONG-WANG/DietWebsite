import { getChatGPTUser } from "../app/chatgpt-auth";
import { HttpError, sameOrigin } from "./storage";
import { date } from "./validation";
import type { z } from "zod";

export async function owner(request?: Request) {
  if (request) sameOrigin(request);
  const user = await getChatGPTUser();
  if (!user) throw new HttpError(401, "请先使用 ChatGPT 登录");
  return user.userId;
}
export function queryDay(request: Request) {
  const parsed = date.safeParse(new URL(request.url).searchParams.get("day"));
  if (!parsed.success) throw new HttpError(400, "日期无效");
  return parsed.data;
}
export async function body<T>(
  request: Request,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    throw new HttpError(
      400,
      "记录格式不正确：" + parsed.error.issues[0].message,
    );
  return parsed.data;
}
