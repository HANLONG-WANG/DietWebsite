import { z } from "zod";
import { owner, body, queryDay } from "@/lib/web-journal";
import { stateSchema } from "@/lib/validation";
import { errorResponse, HttpError, changeWeight } from "@/lib/storage";
const weight = stateSchema.shape.weights.innerType().element;
async function write(request: Request) {
  try {
    const id = await owner(request),
      date = queryDay(request);
    const before = weight.nullable();
    const { previous, after } =
      request.method === "PUT"
        ? await body(
            request,
            weight.omit({ date: true }).extend({ before }),
          ).then(({ before, ...w }) => ({
            previous: before,
            after: { ...w, date },
          }))
        : await body(request, z.object({ before })).then(({ before }) => ({
            previous: before,
            after: null,
          }));
    if (previous && previous.date !== date)
      throw new HttpError(400, "称重日期不一致");
    if (previous && after && previous.id !== after.id)
      throw new HttpError(400, "称重编号不可更改");
    return Response.json({
      weight: await changeWeight(id, date, previous, after),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export { write as PUT, write as DELETE };
