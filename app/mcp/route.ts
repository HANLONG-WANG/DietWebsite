import { Buffer } from "node:buffer";
import { z } from "zod";
import { completeFood, describe, findJob, pendingFood } from "../../lib/food-recognition";
import { photoResult } from "../../lib/validation";
import { readImage } from "../../lib/uploaded-images";
import { CallbackError, changeSubscription, eventDefinition } from "../../lib/recognition-events";
import { HttpError, sameOrigin } from "../../lib/storage";

const uuid = { type: "string", format: "uuid" };
const number = { type: "number", minimum: 0, maximum: 100000 };
const nutrient = { anyOf: [number, { type: "null" }] };
const string = { type: "string" };
function object(properties: Record<string, unknown>, required = Object.keys(properties)) {
  return { type: "object", properties, required, additionalProperties: false };
}
const tools = [
  { name: "list_pending_food", description: "分页读取本人所有日期的待识别食品，用 next 作为 after 继续，直到 next 为空。", inputSchema: object({ after: uuid }, []) },
  { name: "get_food_photo_job", description: "读取任务状态、原日期、餐次、备注、分组及照片数量。", inputSchema: object({ id: uuid }) },
  { name: "read_food_image", description: "读取一张原始食品照片，index 从 0 开始。识别前查看同组所有照片。", inputSchema: object({ id: uuid, index: { type: "integer", minimum: 0 } }) },
  { name: "complete_food_recognition", description: "按原编号入账。food 组只提交一种食品，legacy 整餐可拆项。按实际食用量合计热量与营养，注明依据与来源，优先采用标签，未知营养素填 null。", inputSchema: object({
    id: uuid, items: { type: "array", minItems: 1, maxItems: 50, items: object({
      name: string, quantity: { type: "number", exclusiveMinimum: 0 }, unit: string, kcal: number,
      protein: nutrient, fat: nutrient, carbs: nutrient, method: { enum: ["label", "lookup", "estimate"] },
      basis: { type: "string", maxLength: 200 }, source: { type: "string", maxLength: 200 }, note: { type: "string", maxLength: 1000 },
    }, ["name","quantity","unit","kcal","protein","fat","carbs","method","basis","source"]) },
  }) },
];

function metadata(job: ReturnType<typeof describe>) {
  const { images, ...info } = job;
  return { ...info, imageCount: images.length };
}
function textResult(value: unknown) { return { content: [{ type: "text", text: JSON.stringify(value) }] }; }

async function callTool(owner: string, name: string, args: Record<string, unknown>) {
  if (name === "list_pending_food") {
    const after = z.string().uuid().optional().parse(args.after);
    const { jobs, next } = await pendingFood(owner, after);
    return textResult({ jobs: jobs.map(metadata), next });
  }
  if (name === "complete_food_recognition") return textResult(metadata(await completeFood(owner, photoResult.parse(args))));
  if (name !== "get_food_photo_job" && name !== "read_food_image") throw new HttpError(400, "未知工具");
  const job = await findJob(z.string().uuid().parse(args.id), owner);
  if (name === "get_food_photo_job") return textResult(metadata(describe(job)));
  const index = z.number().int().nonnegative().parse(args.index);
  const image = await readImage(JSON.parse(job.images)[index]);
  return { content: [{ type: "image", mimeType: "image/jpeg", data: Buffer.from(await image.arrayBuffer()).toString("base64") }] };
}

export async function POST(request: Request) {
  let id: string | number | null = null;
  const reply = (body: object) => Response.json({ jsonrpc: "2.0", id, ...body }, { headers: { "Cache-Control": "private, no-store" } });
  const error = (code: number, message: string, data?: object) => reply({ error: { code, message, data } });
  try {
    sameOrigin(request);
    let raw: unknown;
    try { raw = await request.json(); } catch { return error(-32700, "无法解析 JSON"); }
    const rpc = z.object({ jsonrpc: z.literal("2.0"), id: z.union([z.string(), z.number()]), method: z.string(), params: z.record(z.unknown()).optional() }).safeParse(raw);
    if (!rpc.success) return error(-32600, "无效的 MCP 请求");
    const { method, params = {} } = rpc.data;
    id = rpc.data.id;
    const ok = (result: object) => reply({ result: { resultType: "complete", ...result } });
    if (method === "server/discover") return ok({ supportedVersions: ["2026-07-28"], capabilities: { tools: {}, events: {} }, serverInfo: { name: "daily-balance", version: "1" } });
    if (method === "tools/list") return ok({ tools });
    if (method === "events/list") return ok({ events: [eventDefinition] });
    const owner = request.headers.get("oai-authenticated-user-id");
    if (!owner) return Response.json({ error: "需要站点用户身份" }, { status: 401 });
    if (method === "events/subscribe" || method === "events/unsubscribe") return ok(await changeSubscription(owner, params, method === "events/unsubscribe"));
    if (method !== "tools/call") return error(-32601, "未知方法");
    const call = z.object({ name: z.string(), arguments: z.record(z.unknown()).default({}) }).parse(params);
    try { return ok(await callTool(owner, call.name, call.arguments)); }
    catch (e) {
      return ok({ isError: true, content: [{ type: "text", text: e instanceof HttpError || e instanceof z.ZodError ? e.message : "食品队列操作失败" }] });
    }
  } catch (e) {
    if (e instanceof CallbackError) return error(-32015, e.message, { reason: e.reason });
    if (e instanceof z.ZodError) return error(-32602, "订阅或工具参数无效");
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    return error(-32603, "MCP 请求处理失败");
  }
}
