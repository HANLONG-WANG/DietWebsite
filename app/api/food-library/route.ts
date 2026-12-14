import { serviceIdentity } from "../../../lib/service-identity";
import { errorResponse, HttpError, load, sameOrigin } from "../../../lib/storage";
import { completeLibrary } from "../../../lib/food-recognition";
import { libraryResult } from "../../../lib/validation";
import { libraryForAgent } from "../../../lib/library-context";

const headers = { "Cache-Control": "private, no-store" };

/** The food library as recognition reads it: ids to link, bases and nutrition to compare. */
export async function GET() {
  try {
    const owner = await serviceIdentity();
    const { state } = await load(owner);
    return Response.json({ foods: libraryForAgent(state.foods) }, { headers });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Saves the library entry for a library photo job. */
export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const body = libraryResult.safeParse(await request.json());
    if (!body.success) throw new HttpError(400, "请提供有效的任务编号和食品资料：" + body.error.issues[0].message);
    return Response.json(await completeLibrary(owner, body.data), { headers });
  } catch (e) {
    return errorResponse(e);
  }
}
