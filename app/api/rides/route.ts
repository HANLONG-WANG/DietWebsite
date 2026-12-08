import {
  describe,
  getRide,
  listRides,
  completeRide,
  rideImage,
} from "../../../lib/ride-recognition";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";
import { serviceIdentity } from "../../../lib/service-identity";
import {
  errorResponse,
  HttpError,
  readDay,
  sameOrigin,
  mutateDay,
} from "../../../lib/storage";
import { env } from "cloudflare:workers";
import type { Ride } from "../../../lib/types";
import { date, rideResult } from "../../../lib/validation";
import { imageKeys, uploadedBatches } from "../../../lib/photo-batches";
import {
  deleteImages,
  jpegBuffers,
  storeImages,
} from "../../../lib/uploaded-images";

export const dynamic = "force-dynamic";
const json = (value: unknown) =>
  Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
const identity = z.object({ day: date, id: z.string().uuid() });
function rideKeys(ride: Ride) {
  return imageKeys(
    "rides",
    ride.imageBatches ?? [{ set: ride.imageSet, count: ride.imageCount }],
  );
}
export async function GET(request: Request) {
  try {
    const owner = await serviceIdentity();
    const params = new URL(request.url).searchParams;
    const day = params.get("day"),
      id = params.get("id");
    if (day !== null && !date.safeParse(day).success)
      throw new HttpError(400, "日期无效");
    if (!id) return json(await listRides(owner, day));
    const ride = await getRide(owner, day, id);
    const index = params.get("image");
    if (index === null) return json(describe(day!, ride));
    if (!/^\d+$/.test(index)) throw new HttpError(404, "未找到截图");
    return await rideImage(ride, Number(index));
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const isJson =
      request.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() === "application/json";
    if (!isJson && !owner)
      throw new HttpError(401, "服务调用请使用 JSON 提交骑行原文");
    const form = isJson ? null : await request.formData();
    const fields = identity.extend({ text: z.string() });
    const input = form
      ? fields.safeParse(Object.fromEntries(form))
      : fields.strict().safeParse(await request.json().catch(() => null));
    if (!input.success) throw new HttpError(400, "骑行资料格式不正确");
    const { day, id, text } = input.data;
    if (isJson && !text.trim()) throw new HttpError(400, "请提供骑行原文");
    const existing = (await readDay(owner, day)).day?.rides?.find(
      (r) => r.id === id,
    );
    if (existing) {
      if (isJson && (existing.deleting || existing.text !== text))
        throw new HttpError(409, "该编号已用于其他原文或记录正在删除");
      return json(describe(day, existing));
    }
    const batches =
      form && owner ? await uploadedBatches(form, owner, id, "rides") : [];
    const buffers = form ? await jpegBuffers(form.getAll("photos")) : [];
    if (!batches.length && !buffers.length && !text.trim())
      throw new HttpError(400, "请添加截图或文字");
    const ride: Ride = {
      id,
      text,
      imageSet: crypto.randomUUID(),
      imageCount: batches.reduce((sum, b) => sum + b.count, buffers.length),
      ...(batches.length ? { imageBatches: batches } : {}),
      result: null,
    };
    const keys = await storeImages(`rides/${ride.imageSet}`, buffers);
    let stored: Ride;
    try {
      const record = await mutateDay(owner, day, (d) => {
        const prior = d.rides?.find((r) => r.id === id);
        if (prior) {
          if (isJson && (prior.deleting || prior.text !== text))
            throw new HttpError(409, "该编号已用于其他原文或记录正在删除");
          return;
        }
        (d.rides ??= []).push(ride);
        return {
          statements: (guard, date) => [
            env
              .DB!.prepare(
                `DELETE FROM photo_batches WHERE id IN (SELECT value FROM json_each(?)) AND ${guard}`,
              )
              .bind(JSON.stringify(batches.map((b) => b.set)), date),
          ],
        };
      });
      stored = record.rides!.find((r) => r.id === id)!;
    } catch (e) {
      if (e instanceof HttpError && keys.length) await deleteImages(keys);
      throw e;
    }
    if (stored.imageSet !== ride.imageSet && keys.length)
      await deleteImages(keys);
    return json(describe(day, stored));
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const body = identity
      .extend({ result: rideResult })
      .safeParse(await request.json());
    if (!body.success) throw new HttpError(400, "请按协议填写骑行指标和摘要");
    const { day, id, result } = body.data;
    return json(await completeRide(owner, day, id, result));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再删除骑行");
    const input = identity.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!input.success) throw new HttpError(400, "骑行编号或日期无效");
    const { day, id } = input.data;
    if (!(await readDay(user.userId, day)).day?.rides?.some((r) => r.id === id))
      return new Response(null, { status: 204 });
    const marked = await mutateDay(user.userId, day, (d) => {
      const target = d.rides?.find((r) => r.id === id);
      if (target) target.deleting = true;
    });
    const ride = marked.rides?.find((r) => r.id === id);
    if (ride) {
      await deleteImages(rideKeys(ride));
      await mutateDay(user.userId, day, (d) => {
        d.rides = d.rides?.filter(
          (r) => r.id !== id || r.imageSet !== ride.imageSet,
        );
      });
    }
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
