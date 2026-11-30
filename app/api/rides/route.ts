import { env } from "cloudflare:workers";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";
import { serviceIdentity } from "../../../lib/service-identity";
import { errorResponse, HttpError, load, sameOrigin, save } from "../../../lib/storage";
import { makeDay } from "../../../lib/model";
import type { Ride } from "../../../lib/types";
import { date, rideResult } from "../../../lib/validation";
import { jpegBuffers, readImage, storeImages } from "../../../lib/uploaded-images";

export const dynamic = "force-dynamic";
const json = (value: unknown) => Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
const identity = z.object({ day: date, id: z.string().uuid() });
function describe(day: string, ride: Ride) {
  return { day, id: ride.id, text: ride.text, result: ride.result, status: ride.result ? "done" : "pending",
    images: Array.from({ length: ride.imageCount }, (_, i) => `/api/rides?day=${day}&id=${ride.id}&image=${i}`) };
}

export async function GET(request: Request) {
  try {
    const { state } = await load(await serviceIdentity());
    const params = new URL(request.url).searchParams;
    const day = params.get("day"), id = params.get("id");
    if (day !== null && !date.safeParse(day).success) throw new HttpError(400, "日期无效");
    if (id) {
      const ride = day && state.days[day]?.rides?.find(r => r.id === id);
      if (!ride || ride.deleting || !day) throw new HttpError(404, "未找到骑行记录");
      const index = params.get("image");
      if (index === null) return json(describe(day, ride));
      if (!/^\d+$/.test(index) || Number(index) >= ride.imageCount) throw new HttpError(404, "未找到截图");
      return await readImage(`rides/${ride.imageSet}/${Number(index)}.jpg`);
    }
    const days = day ? [state.days[day]].filter(Boolean) : Object.values(state.days);
    return json({ jobs: days.flatMap(d => (d.rides ?? []).filter(r => !r.deleting && (day || !r.result)).map(r => describe(d.date, r))) });
  } catch (e) { return errorResponse(e); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再上传");
    const form = await request.formData();
    const input = identity.extend({ text: z.string().trim().max(3000) }).safeParse(Object.fromEntries(form));
    if (!input.success) throw new HttpError(400, "骑行资料格式不正确");
    const { day, id, text } = input.data;
    const { state, revision } = await load(user.userId);
    const d = state.days[day] ?? makeDay(state, day);
    const existing = d.rides?.find(r => r.id === id);
    if (existing) return json(describe(day, existing));
    const buffers = await jpegBuffers(form.getAll("photos"));
    if (!buffers.length && !text) throw new HttpError(400, "请添加截图或文字");
    const ride = { id, text, imageSet: crypto.randomUUID(), imageCount: buffers.length, result: null };
    const keys = await storeImages(`rides/${ride.imageSet}`, buffers);
    (d.rides ??= []).push(ride);
    d.updatedAt = new Date().toISOString();
    state.days[day] = d;
    try { await save(user.userId, state, revision); }
    catch (e) {
      if (e instanceof HttpError && e.status === 409 && keys.length) await env.BUCKET!.delete(keys);
      throw e;
    }
    return json(describe(day, ride));
  } catch (e) { return errorResponse(e); }
}
export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const body = identity.extend({ result: rideResult }).safeParse(await request.json());
    if (!body.success) throw new HttpError(400, "请按协议填写骑行指标和摘要");
    const { state, revision } = await load(owner);
    const { day, id, result } = body.data;
    const ride = state.days[day]?.rides?.find(r => r.id === id);
    if (!ride || ride.deleting) throw new HttpError(404, "未找到骑行记录");
    if (!ride.result) {
      ride.result = result;
      state.days[day].updatedAt = new Date().toISOString();
      await save(owner, state, revision);
    }
    return json(describe(day, ride));
  } catch (e) { return errorResponse(e); }
}

export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再删除骑行");
    const input = identity.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) throw new HttpError(400, "骑行编号或日期无效");
    const { day, id } = input.data;
    const current = await load(user.userId);
    const record = current.state.days[day];
    const ride = record?.rides?.find(r => r.id === id);
    if (!ride) return new Response(null, { status: 204 });

    // Keep image references until removal succeeds so a failed delete can resume.
    if (ride.imageCount) {
      if (!ride.deleting) {
        ride.deleting = true;
        await save(user.userId, current.state, current.revision);
      }
      await env.BUCKET!.delete(Array.from({ length: ride.imageCount }, (_, i) => `rides/${ride.imageSet}/${i}.jpg`));
    }
    const latest = ride.imageCount ? await load(user.userId) : current;
    const target = latest.state.days[day];
    if (target?.rides?.some(r => r.id === id && r.imageSet === ride.imageSet)) {
      target.rides = target.rides.filter(r => r.id !== id);
      target.updatedAt = new Date().toISOString();
      await save(user.userId, latest.state, latest.revision);
    }
    return new Response(null, { status: 204 });
  } catch (e) { return errorResponse(e); }
}
