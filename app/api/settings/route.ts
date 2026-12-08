import { owner, body } from "@/lib/web-journal";
import { errorResponse, mutateSettings } from "@/lib/storage";
import { applySettings, settingsSchema } from "@/lib/journal-ops";
export async function PATCH(request: Request) {
  try {
    const id = await owner(request),
      op = await body(request, settingsSchema);
    let conflicts: ReturnType<typeof applySettings> = [];
    const settings = await mutateSettings(id, (value) => {
      conflicts = applySettings(value, op);
    });
    return Response.json({ settings, conflicts });
  } catch (e) {
    return errorResponse(e);
  }
}
