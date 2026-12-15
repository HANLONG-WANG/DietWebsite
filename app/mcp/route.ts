import { Buffer } from "node:buffer";
import { z } from "zod";
import { completeFood, completeLibrary, describe, describeWithEntries, findJob, pendingFood } from "../../lib/food-recognition";
import { libraryForAgent } from "../../lib/library-context";
import { load } from "../../lib/storage";
import { EXTRA_KEYS } from "../../lib/nutrients";
import { taskProtocol } from "../../lib/task-protocol";
import { dailyReports, weeklyReports, saveDailyReport, saveWeeklyReport } from "../../lib/review-service";
import { listRides, getRide, describe as describeRide, rideImage, completeRide } from "../../lib/ride-recognition";
import { dailyReviewRequest, date, libraryResult, photoResult, rideResult } from "../../lib/validation";
import { readImage } from "../../lib/uploaded-images";
import { CallbackError, changeSubscription, eventDefinition } from "../../lib/recognition-events";
import { HttpError, sameOrigin } from "../../lib/storage";

const uuid = { type: "string", format: "uuid" };
const number = { type: "number", minimum: 0, maximum: 100000 };
const nutrient = { anyOf: [number, { type: "null" }] };
const macro = { ...nutrient, description: "标签列出的照填，标签没列出的填 0，本身不含的（如维生素片的脂肪、鱼油的碳水）填 0；照片估算时只有很可能含有却无从推断才填 null。" };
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
const extraSchema = { type: "object", properties: Object.fromEntries(EXTRA_KEYS.map((k) => [k, number])), additionalProperties: false,
  description: "标签或资料中读到的其他营养素，单位见食品库说明：糖质、糖类、膳食纤维、饱和、反式和不饱和脂肪酸、食盐相当量为 g；EPA、DHA、钠、钾、钙、铁、镁、锌、铜、维生素 B1/B2/B6/C/E、烟酸、泛酸、胆固醇、咖啡因为 mg；硒、铬、维生素 A/B12/D/K、叶酸、生物素为 µg。未读到的项省略，不要填 0。" };
const originSchema = { enum: ["自制", "食堂", "餐厅", "便利店", "超市熟食", "其他"] };
const baseSchema = object({ quantity: { type: "number", exclusiveMinimum: 0 }, unit: string, kcal: number, protein: macro, fat: macro, carbs: macro, extra: extraSchema }, ["quantity", "unit", "kcal", "protein", "fat", "carbs"]);
const componentSchema = object({
  name: { ...string, description: "真实食材或有依据的复合食品名，如照烧酱。不得使用未明确组成、未知食材、热量补差等占位名。" },
  quantity: { type: "number", exclusiveMinimum: 0 }, unit: string,
  base: { ...baseSchema, description: "这项食材采用的单位营养：每 base.quantity base.unit 的值。用量与 base 单位需可换算（同单位最稳妥）。" },
  foodId: { ...string, description: "来自 list_food_library 的匹配条目 id。营养与库内不同仍可关联，站点会标为临时。" },
  amountSource: { enum: ["weighed", "entered", "package", "official", "ai"], description: "用量来源，默认 ai（AI 估算）。" },
  nutritionSource: { enum: ["label", "library", "official", "database", "ai"], description: "单位营养来源，默认 ai。" },
  inferred: { type: "boolean", description: "照片中看不到、按配料表或烹饪方式推测的成分（油、糖、淀粉等）。" },
  rawMaterials: { ...string, description: "复合食品的包装配料表原文。" },
  note: { ...string, maxLength: 500, description: "这一项的判断依据，如实物照片、配料表顺序、同类配方。" },
}, ["name", "quantity", "unit", "base"]);
const tools = [
  { name: "get_task_protocol", description: "读取本次定时任务的完整执行协议。daily 为食品、骑行和日报，weekly 为每周复盘。", inputSchema: object({ task: { type: "string", enum: ["daily", "weekly"] } }) },
  { name: "list_rides", description: "省略 day 列出所有待识别骑行。指定 day 列出该日全部骑行。", inputSchema: object({ day: dayField }, []) },
  { name: "get_ride", description: "按原日期、编号读取完整骑行原文、识别状态、指标和截图数量。", inputSchema: object({ day: dayField, id: uuid }) },
  { name: "read_ride_image", description: "读取骑行的一张原始截图，index 从 0 开始。", inputSchema: object({ day: dayField, id: uuid, index: { type: "integer", minimum: 0 } }) },
  { name: "complete_ride_recognition", description: "按原日期和编号保存骑行指标及摘要，未知指标填 null。", inputSchema: object({
    day: dayField, id: uuid, result: object({ distanceKm: nutrient, minutes: nutrient, ascentM: nutrient, activeKcal: nutrient,
      descentM: number, startElevationM: {type:"number"}, endElevationM: {type:"number"},
      route: {enum:["home-school","school-home"]}, deviceSource: {enum:["power-meter","verified-device"]}, training: trainingSchema, description: { type: "string", minLength: 1, maxLength: 1000 } }, ["distanceKm","minutes","ascentM","activeKcal","description"]),
  }) },
  { name: "list_daily_review_jobs", description: "列出需要生成或更新日报的日期，以及是否仍需等待识别。", inputSchema: object({}) },
  { name: "get_daily_review", description: "读取当日分析资料、可比骑行、来源指纹和该日历史报告。", inputSchema: object({ day: dayField }) },
  { name: "save_daily_review", description: "按已读来源指纹保存中文日报。重试沿用原 id。", inputSchema: object({ day: dayField, ...reviewFields }) },
  { name: "get_weekly_review", description: "读取该周和前一周的对照资料、体重趋势、来源指纹及该周历史报告。week 使用周一日期。", inputSchema: object({ week: dayField }) },
  { name: "save_weekly_review", description: "保存指定周一开始的一周 AI 周报，重试沿用原 id。", inputSchema: object({ week: dayField, ...reviewFields }) },
  { name: "list_pending_food", description: "分页读取本人所有日期的待识别食品，用 next 作为 after 继续，直到 next 为空。purpose=library 为食品库建档任务；reprocess=true 为补充资料后的重新识别。", inputSchema: object({ after: uuid }, []) },
  { name: "get_food_photo_job", description: "读取任务状态、原日期、餐次、备注、分组、用途、补充资料及照片数量。重新识别任务还返回 existing（原有记录及用户已修正的食材）。", inputSchema: object({ id: uuid }) },
  { name: "list_food_library", description: "读取本人食品库：条目 id、营养基准、营养值、其他营养素、换算单位和配料表。识别前读一次，用于关联食材和比对营养。", inputSchema: object({}) },
  { name: "complete_library_recognition", description: "按建档任务编号把包装或料理资料存入食品库，不产生摄入、不占日期餐次。按包装标注的基准填写营养（如每 15 毫升、每 1 袋）。成品和料理附上每个基准量的食材明细，并选一张照片作封面。", inputSchema: object({
    id: uuid, food: object({
      kind: { enum: ["ingredient", "dish"], description: "ingredient 为可作配料的食材或调味品，dish 为成品或料理。" },
      name: { ...string, description: "照抄包装或菜单上的原文名称，保持原语言，不翻译、不附加中文译名；没有文字时再自行命名。" },
      brand: { ...string, description: "品牌原文，保持原语言。" }, quantity: { type: "number", exclusiveMinimum: 0 }, unit: string, kcal: number,
      protein: macro, fat: macro, carbs: macro, extra: extraSchema,
      units: { type: "array", maxItems: 20, items: object({ unit: string, amount: { type: "number", exclusiveMinimum: 0 }, of: string }), description: "有依据的换算，如 1 袋 = 30 克、1 个 = 58 克。质量与体积之间仅在有该食品依据时填写。" },
      rawMaterials: { ...string, description: "配料表原文。" }, rawState: { enum: ["生", "熟"] }, processing: { enum: ["未加工", "轻加工", "加工食品", "超加工食品"] },
      origin: originSchema, source: { ...string, description: "数据来源，如包装背面营养成分表、厂商官网。" },
      basis: { ...string, description: "只写基准量本身的限定，几个字，如可食部、沥干后、冲调前；不需要就省略。换算过程和原包装标注值写 evidence。" },
      evidence: { ...string, maxLength: 2000, description: "依据与不确定之处，资料链接写在这里。" },
      method: { enum: ["label", "lookup", "estimate"], description: "营养值的取得方式：标签换算 label，匹配资料 lookup，依赖估计 estimate。提交 components 时必填。" },
      components: { type: "array", maxItems: 60, items: componentSchema, description: "仅 dish：一个营养基准量（quantity unit）的食材明细，规则同 complete_food_recognition。ingredient 不拆，用 rawMaterials。" },
      cover: { type: "integer", minimum: 0, description: "最能认出这个食品的照片编号（包装正面或成品照，不选营养成分表），用作食品库封面。" },
    }, ["kind", "name", "quantity", "unit", "kcal", "protein", "fat", "carbs", "source"]),
  }) },
  { name: "read_food_image", description: "读取一张原始食品照片，index 从 0 开始。识别前查看同组所有照片。", inputSchema: object({ id: uuid, index: { type: "integer", minimum: 0 } }) },
  { name: "complete_food_recognition", description: "按原编号入账。food 组只提交一项；split 和 legacy 组合看所有照片，按实际食物分别提交，同一食物的不同角度只计一次。按实际食用量合计热量与营养，优先采用标签并注明来源。三大营养素的 0 与 null 见各字段说明。", inputSchema: object({
    id: uuid, items: { type: "array", minItems: 1, maxItems: 50, items: object({
      name: { ...string, description: "有包装或菜单文字时照抄原文名称，保持原语言，不翻译、不附加中文译名；没有文字时再自行命名。" }, quantity: { type: "number", exclusiveMinimum: 0 }, unit: string, kcal: number,
      protein: macro, fat: macro, carbs: macro, method: { enum: ["label", "lookup", "estimate"] },
      basis: { type: "string", maxLength: 200, description: "仅写备注以外影响热量的假设；常规标准份可省略。" }, source: { type: "string", maxLength: 200 }, note: { type: "string", maxLength: 1000, description: "单项自动保留上传备注；拆成多项时，将用户原话分配给对应食品，每句话只保留一次。" },
      extra: extraSchema, origin: originSchema,
      evidence: { type: "string", maxLength: 2000, description: "整份营养与食材推算的依据、参考资料链接、明显偏差的可能原因和不确定之处。" },
      components: { type: "array", maxItems: 60, items: componentSchema, description: "这份食品实际吃下的食材明细，用量对应本次食用量。" },
      replaces: { type: "string", description: "重新识别时填写 existing 中对应记录的 id，原地更新。" },
    }, ["name","quantity","unit","kcal","protein","fat","carbs","method","source"]) },
  }) },
];

function metadata(job: ReturnType<typeof describe> & { existing?: unknown }) {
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
  if (name === "complete_library_recognition") return textResult(metadata(await completeLibrary(owner, libraryResult.parse(args))));
  if (name === "list_food_library") return textResult({ foods: libraryForAgent((await load(owner)).state.foods) });
  if (name !== "get_food_photo_job" && name !== "read_food_image") throw new HttpError(400, "未知工具");
  const job = await findJob(z.string().uuid().parse(args.id), owner);
  if (name === "get_food_photo_job") return textResult(metadata(await describeWithEntries(job)));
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
