import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../app/chatgpt-auth";
import { HttpError } from "./storage";
export async function serviceIdentity() {
  const user = await getChatGPTUser();
  if (user) return user.userId;
  // Only enable on a verified owner-private Sites deployment. Dispatch validates
  // OAI-Sites-Authorization before forwarding service requests; never expose this Worker publicly.
  if (
    (env as unknown as Record<string, string>).WEEKLY_SERVICE_ENABLED ===
    "owner-private"
  )
    return null;
  throw new HttpError(401, "请先使用 ChatGPT 登录");
}
