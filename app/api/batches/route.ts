import { owner, body } from "@/lib/web-journal";
import { errorResponse, mutateBatch } from "@/lib/storage";
import { batchOpSchema } from "@/lib/journal-ops";

export async function PATCH(request: Request) {
  try {
    const id = await owner(request),
      op = await body(request, batchOpSchema);
    return Response.json(await mutateBatch(id, op));
  } catch (e) {
    return errorResponse(e);
  }
}
