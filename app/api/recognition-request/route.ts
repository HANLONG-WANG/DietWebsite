import { getChatGPTUser } from "../../chatgpt-auth";
import { errorResponse, HttpError, sameOrigin } from "../../../lib/storage";
import { requestRecognition } from "../../../lib/recognition-events";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录");
    return Response.json(await requestRecognition(user.userId));
  } catch (error) { return errorResponse(error); }
}
