import { Buffer } from "node:buffer";
import { z } from "zod";
import { completeFood, describe, findJob, pendingFood } from "../../lib/food-recognition";
import { taskProtocol } from "../../lib/task-protocol";
import { dailyReports, weeklyReports, saveDailyReport, saveWeeklyReport } from "../../lib/review-service";
import { listRides, getRide, describe as describeRide, rideImage, completeRide } from "../../lib/ride-recognition";
import { dailyReviewRequest, date, photoResult, rideResult } from "../../lib/validation";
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
const dayField = { type: "string", format: "date" };
const trainingSchema = object({
  departure: {type:"string", pattern:"^([01][0-9]|2[0-3]):[0-5][0-9]$"},
  temperatureC: {type:"number"}, averageHr: number, enteredZ4: {type:"boolean"}, relativeEffort: number,
  intent: {type:"string",enum:["easy","pushed"]}, segment: object({
    name: {type:"string",enum:["バーミヤンから関大前"]}, movingSeconds:number, distanceM:number,
    ascentM:number, averageHr:number, cadence:number, modelWatts:number, ef:number,
  }, ["name"]),
}, []);
const reviewFields = {
  id: uuid, sourceHash: string, title: { type: "string", minLength: 1, maxLength: 200 },
  sections: { type: "array", minItems: 1, maxItems: 10, items: object({
    title: { type: "string", minLength: 1, maxLength: 100 },
    text: { type: "string", minLength: 1, maxLength: 10000 },
  }) },
};
const weeklyInput = dailyReviewRequest.omit({ day: true }).extend({ week: date });
const tools = [
  { name: "get_task_protocol", description: "读取本次定时任务的完整执行协议。daily 为食品、骑行和日报，weekly 为每周复盘。", inputSchema: object({ task: { type: "string", enum: ["daily", "weekly"] } }) },
  { name: "list_rides", description: "省略 day 列出所有待识别骑行。指定 day 列出该日全部骑行。", inputSchema: object({ day: dayField }, []) },
  { name: "get_ride", description: "按原日期、编号读取完整骑行原文、识别状态、指标和截图数量。", inputSchema: object({ day: dayField, id: uuid }) },
  { name: "read_ride_image", description: "读取骑行的一张原始截图，index 从 0 开始。", inputSchema: object({ day: dayField, id: uuid, index: { type: "integer", minimum: 0 } }) },
  { name: "complete_ride_recognition", description: "按原日期和编号保存骑行指标及摘要，未知指标填 null。", inputSchema: object({
    day: dayField, id: uuid, result: object({ distanceKm: nutrient, minutes: nutrient, ascentM: nutrient, activeKcal: nutrient,
      legs: {type:"array", minItems:2, maxItems:50, items:object({distanceKm:number, minutes:number, ascentM:number, descentM:number, downhillKm:number}, ["distanceKm","minutes","ascentM","descentM"])},
      downhillKm: number, descentM: number, startElevationM: {type:"number"}, endElevationM: {type:"number"},
      route: {enum:["home-school","school-home"]}, deviceSource: {enum:["power-meter","verified-device"]}, training: trainingSchema, description: { type: "string", minLength: 1, maxLength: 1000 } }, ["distanceKm","minutes","ascentM","activeKcal","description"]),
  }) },
  { name: "list_daily_review_jobs", description: "列出需要生成或更新日报的日期，以及是否仍需等待识别。", inputSchema: object({}) },
  { name: "get_daily_review", description: "读取当日分析资料、可比骑行、来源指纹和该日历史报告。", inputSchema: object({ day: dayField }) },
  { name: "save_daily_review", description: "按已读来源指纹保存中文日报。重试沿用原 id。", inputSchema: object({ day: dayField, ...reviewFields }) },
  { name: "get_weekly_review", description: "读取该周和前一周的对照资料、体重趋势、来源指纹及该周历史报告。week 使用周一日期。", inputSchema: object({ week: dayField }) },
  { name: "save_weekly_review", description: "保存指定周一开始的一周 AI 周报，重试沿用原 id。", inputSchema: object({ week: dayField, ...reviewFields }) },
  { name: "list_pending_food", description: "分页读取本人所有日期的待识别食品，用 next 作为 after 继续，直到 next 为空。", inputSchema: object({ after: uuid }, []) },
  { name: "get_food_photo_job", description: "读取任务状态、原日期、餐次、备注、分组及照片数量。", inputSchema: object({ id: uuid }) },
  { name: "read_food_image", description: "读取一张原始食品照片，index 从 0 开始。识别前查看同组所有照片。", inputSchema: object({ id: uuid, index: { type: "integer", minimum: 0 } }) },
  { name: "complete_food_recognition", description: "按原编号入账。food 组只提交一项；split 和 legacy 组合看所有照片，按实际食物分别提交，同一食物的不同角度只计一次。按实际食用量合计热量与营养，优先采用标签并注明来源，未知营养素填 null。", inputSchema: object({
    id: uuid, items: { type: "array", minItems: 1, maxItems: 50, items: object({
      name: string, quantity: { type: "number", exclusiveMinimum: 0 }, unit: string, kcal: number,
      protein: nutrient, fat: nutrient, carbs: nutrient, method: { enum: ["label", "lookup", "estimate"] },
      basis: { type: "string", maxLength: 200, description: "仅写备注以外影响热量的假设；常规标准份可省略。" }, source: { type: "string", maxLength: 200 }, note: { type: "string", maxLength: 1000, description: "单项自动保留上传备注；拆成多项时，将用户原话分配给对应食品，每句话只保留一次。" },
    }, ["name","quantity","unit","kcal","protein","fat","carbs","method","source"]) },
  }) },
];

function metadata(job: ReturnType<typeof describe>) {
  const { images, ...info } = job;
  return { ...info, imageCount: images.length };
}
function textResult(value: unknown) { return { content: [{ type: "text", text: JSON.stringify(value) }] }; }

async function imageResult(image: Response) {
  return { content: [{ type: "image", mimeType: "image/jpeg", data: Buffer.from(await image.arrayBuffer()).toString("base64") }] };
}
function rideMetadata({ images, ...record }: ReturnType<typeof describeRide>) {
  return { ...record, imageCount: images.length };
}

async function callTool(owner: string, name: string, args: Record<string, unknown>) {
  switch (name) {
    case "get_task_protocol":
      return { content: [{ type: "text", text: taskProtocol(z.enum(["daily", "weekly"]).parse(args.task)) }] };
    case "list_rides": {
      const { jobs } = await listRides(owner, date.optional().parse(args.day) ?? null);
      return textResult({ jobs: jobs.map(rideMetadata) });
    }
    case "get_ride":
    case "read_ride_image": {
      const day = date.parse(args.day);
      const ride = await getRide(owner, day, z.string().uuid().parse(args.id));
      if (name === "get_ride") return textResult(rideMetadata(describeRide(day, ride)));
      return imageResult(await rideImage(ride, z.number().int().nonnegative().parse(args.index)));
    }
    case "complete_ride_recognition":
      return textResult(rideMetadata(await completeRide(owner, date.parse(args.day), z.string().uuid().parse(args.id), rideResult.parse(args.result))));
    case "list_daily_review_jobs": return textResult(await dailyReports(owner, null));
    case "get_daily_review": return textResult(await dailyReports(owner, date.parse(args.day)));
    case "save_daily_review": return textResult(await saveDailyReport(owner, dailyReviewRequest.parse(args)));
    case "get_weekly_review": return textResult(await weeklyReports(owner, date.parse(args.week)));
    case "save_weekly_review": return textResult(await saveWeeklyReport(owner, weeklyInput.parse(args)));
  }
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
  return imageResult(image);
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
      return ok({ isError: true, content: [{ type: "text", text: e instanceof HttpError ? `${e.status} · ${e.message}` : e instanceof z.ZodError ? e.message : "站点工具执行失败" }] });
    }
  } catch (e) {
    if (e instanceof CallbackError) return error(-32015, e.message, { reason: e.reason });
    if (e instanceof z.ZodError) return error(-32602, "订阅或工具参数无效");
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    return error(-32603, "MCP 请求处理失败");
  }
}
