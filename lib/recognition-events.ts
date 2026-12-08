import { env } from "cloudflare:workers";
import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { HttpError,writeAuxiliary } from "./storage";

export const eventName = "food.recognition_requested";
export const emptyObject = { type: "object", properties: {}, additionalProperties: false };
export const eventDefinition = {
  name: eventName, description: "用户点击「立刻识别」，请求处理食品照片队列。",
  delivery: ["webhook"], inputSchema: emptyObject, payloadSchema: emptyObject,
};

export class CallbackError extends Error {
  constructor(public reason: string) { super("事件回调验证失败"); }
}

const destination = z.string().url().refine(value => {
  const url = new URL(value);
  // This Site delivers only to ChatGPT's HTTPS service, never arbitrary subscriber hosts.
  return url.protocol === "https:" && !url.port && !url.username && !url.password && !url.hash &&
    /(^|\.)(chatgpt\.com|openai\.com)$/.test(url.hostname);
}, "需要 ChatGPT 的 HTTPS 回调地址");
const subscription = z.object({
  name: z.literal(eventName), arguments: z.object({}).strict().default({}),
  delivery: z.object({ mode: z.literal("webhook"), url: destination }),
});
const signingSecret = z.string().regex(/^whsec_[A-Za-z0-9+/]+={0,2}$/).refine(value => {
  const bytes = Buffer.from(value.slice(6), "base64");
  return bytes.length >= 24 && bytes.length <= 64 && bytes.toString("base64").replace(/=+$/, "") === value.slice(6).replace(/=+$/, "");
});
const subscribe = subscription.extend({
  delivery: subscription.shape.delivery.extend({ secret: signingSecret }),
  ttlMs: z.number().int().positive().nullish(),
});
type Row = { id: string; url: string; secret: string; previous_secret: string | null; rotation_until: number | null; verified_at: number; expires_at: number };

async function signedPost(row: Pick<Row, "id" | "url" | "secret">, id: string, body: string, previous?: string | null) {
  const time = String(Math.floor(Date.now() / 1000));
  const signatures = await Promise.all([row.secret, ...(previous ? [previous] : [])].map(async secret => {
    const key = await crypto.subtle.importKey("raw", Buffer.from(secret.slice(6), "base64"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode([id, time, body].join(".")));
    return "v1," + Buffer.from(signature).toString("base64");
  }));
  return fetch(destination.parse(row.url), {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json", "webhook-id": id, "webhook-timestamp": time,
      "webhook-signature": signatures.join(" "), "X-MCP-Subscription-Id": row.id }, body,
  });
}

export async function changeSubscription(owner: string, params: unknown, remove: boolean) {
  const { delivery } = subscription.parse(params);
  const identity = JSON.stringify([owner, eventName, {}, delivery.url]);
  const id = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity))).toString("hex");
  const db = env.DB!;
  if (remove) {
    await writeAuxiliary(db.prepare("DELETE FROM recognition_subscriptions WHERE id=? AND owner_id=?").bind(id, owner));
    return {};
  }
  const { delivery: { secret }, ttlMs } = subscribe.parse(params);
  const now = Date.now();
  const old = await db.prepare("SELECT * FROM recognition_subscriptions WHERE id=?").bind(id).first<Row>();
  let verified = old?.verified_at ?? 0;
  if (verified < now - 300000 || old?.secret !== secret) {
    const challenge = crypto.randomUUID();
    try {
      const response = await signedPost({ id, url: delivery.url, secret }, crypto.randomUUID(), JSON.stringify({ type: "verification", challenge }));
      const echo = response.ok && (await response.json() as { challenge?: string }).challenge;
      if (typeof echo !== "string" || Buffer.byteLength(echo) !== challenge.length || !timingSafeEqual(Buffer.from(echo), Buffer.from(challenge)))
        throw new CallbackError("challenge_failed");
    } catch (e) {
      if (e instanceof CallbackError) throw e;
      throw new CallbackError(e instanceof Error && e.name === "TimeoutError" ? "timeout" : "challenge_failed");
    }
    verified = now;
  }
  const week = 7 * 86400000;
  const expires = now + Math.min(ttlMs ?? week, week);
  const rotating = old && old.secret !== secret;
  const inserted=await writeAuxiliary(db.prepare(`INSERT INTO recognition_subscriptions (id,owner_id,url,secret,previous_secret,rotation_until,verified_at,expires_at)
    SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM journal WHERE id='personal' AND owner_id=?) ON CONFLICT(id) DO UPDATE SET secret=excluded.secret,previous_secret=excluded.previous_secret,
    rotation_until=excluded.rotation_until,verified_at=excluded.verified_at,expires_at=excluded.expires_at`)
    .bind(id, owner, delivery.url, secret, rotating ? old.secret : (old?.rotation_until ?? 0) > now ? old?.previous_secret : null,
      rotating ? now + 300000 : old?.rotation_until ?? null, verified, expires, owner),owner);
  if(!inserted.meta.changes) throw new HttpError(403,"此网站仅限所有者访问");
  return { id, refreshBefore: new Date(expires).toISOString(), cursor: null, truncated: false };
}

async function deliver(row: Row, id: string, body: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 250 * 2 ** (attempt - 1)));
    if (row.expires_at <= Date.now()) return false;
    const response = await signedPost(row, id, body, (row.rotation_until ?? 0) > Date.now() ? row.previous_secret : null).catch(() => null);
    if (response?.ok) return true;
    if (response?.status === 410) {
      await writeAuxiliary(env.DB!.prepare("DELETE FROM recognition_subscriptions WHERE id=? AND expires_at=?").bind(row.id, row.expires_at));
    }
    if (response && response.status < 500 && ![408, 429].includes(response.status)) return false;
  }
  return false;
}

export async function requestRecognition(owner: string) {
  const { results } = await env.DB!.prepare("SELECT * FROM recognition_subscriptions WHERE owner_id=? AND expires_at>?")
    .bind(owner, Date.now()).all<Row>();
  if (!results.length) throw new HttpError(409, "尚无有效的食品识别订阅，请先在 ChatGPT 创建监控任务。");
  const id = crypto.randomUUID();
  const body = JSON.stringify({ eventId: id, name: eventName, timestamp: new Date().toISOString(), data: {}, cursor: null });
  const outcomes = await Promise.all(results.map(row => deliver(row, id, body)));
  const delivered = outcomes.filter(Boolean).length;
  if (!delivered) throw new HttpError(502, "识别请求投递失败，请检查监控任务后重试。");
  return { message: delivered === results.length ? "识别请求已送达。" : `识别请求已送达 ${delivered}/${results.length} 个订阅。` };
}
