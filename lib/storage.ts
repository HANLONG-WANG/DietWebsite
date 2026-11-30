import { env } from "cloudflare:workers";
import { defaultState } from "./data";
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
  const row = await env
    .DB!.prepare("SELECT owner_id, payload, revision FROM journal WHERE id = ?")
    .bind("personal")
    .first<{ owner_id: string; payload: string; revision: number }>();
  if (!row) return { state: defaultState(), revision: 0 };
  if (ownerId && row.owner_id !== ownerId)
    throw new HttpError(403, "此网站仅限所有者访问");
  return { state: JSON.parse(row.payload), revision: row.revision };
}
export async function save(
  ownerId: string | null,
  state: State,
  revision: number,
  reportDay?: string,
) {
  const now = new Date().toISOString();
  const ready = reportDay ? " AND NOT EXISTS(SELECT 1 FROM food_photos WHERE day=? AND completed_at IS NULL AND deleting=0)" : "";
  const check = reportDay ? [reportDay] : [];
  let result;
  if (revision === 0) {
    if (!ownerId) throw new HttpError(409, "请先在网站保存个人设置");
    result = await env
      .DB!.prepare(
        "INSERT OR IGNORE INTO journal (id,owner_id,payload,revision,updated_at) SELECT ?,?,?,?,? WHERE 1" + ready,
      )
      .bind("personal", ownerId, JSON.stringify(state), 1, now, ...check)
      .run();
  } else {
    result = await env.DB!.prepare(
      "UPDATE journal SET payload=?, revision=revision+1, updated_at=? WHERE id=? AND revision=? AND (? IS NULL OR owner_id=?)" + ready,
    ).bind(JSON.stringify(state), now, "personal", revision, ownerId, ownerId, ...check).run();
  }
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
