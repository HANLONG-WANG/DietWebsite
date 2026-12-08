import { z } from "zod";
import { owner, body } from "@/lib/web-journal";
import { stateSchema } from "@/lib/validation";
import { replaceAll, errorResponse } from "@/lib/storage";
export async function POST(request: Request) {
  try {
    const id = await owner(request),
      { state } = await body(request, z.object({ state: stateSchema }));
    await replaceAll(id, state);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
