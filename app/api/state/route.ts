import { getChatGPTUser } from "../../chatgpt-auth";
import {
  load,
  save,
  errorResponse,
  HttpError,
  sameOrigin,
} from "../../../lib/storage";
import { envelopeSchema } from "../../../lib/validation";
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
    return Response.json(
      await save(user.userId, parsed.data.state, parsed.data.revision),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
